// live-map — the system map of the agent you are looking at, live, as a side panel.
//
// The pi extension `live-map` (this repo's extensions/live-map) serves the agent's plan, the components it touches and the
// repo's .agents/system-map.md on 127.0.0.1:4777-4806. This mod finds the session whose folder holds the
// focused terminal's cwd, so it follows you when you change agent in Herdr. Read-only: it never writes.
// In the graph: drag a box to move it, drag the background to pan, scroll or pinch to zoom around the
// pointer, ⤢ fits the view, ↺ resets moved boxes. Look: the same card as Herdr's Files/Changes panels.
// Layout and the top-bar button: herdr/install.mjs.

import { View, div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, focused, theme, props, window as appWindow, settings, run, layout as appLayout } from "herdr";
import { parseMap, parseCards, pickIds, layout } from "./graph.js";

const PORTS = Array.from({ length: 30 }, (_, i) => 4777 + i);
const URLS = PORTS.map((p) => `http://127.0.0.1:${p}/state`);
const EDIT = "#f59e0b";
const READ = "#38bdf8";
const ICON = { pending: "○", doing: "▶", done: "✔", blocked: "✖" };
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];


// Group colours: from the map's `style`, else by what the name suggests.
function withAlpha(c, a) {
  return /^#[0-9a-f]{6}$/i.test(c) ? c + a.toString(16).padStart(2, "0") : c;
}
function defaultFill(label) {
  const l = String(label).toLowerCase();
  if (/aws|amazon/.test(l)) return "#fdba74";
  if (/gcp|google/.test(l)) return "#93c5fd";
  if (/azure/.test(l)) return "#7dd3fc";
  if (/cloudflare/.test(l)) return "#fcd34d";
  if (/vercel|netlify|render|fly/.test(l)) return "#d4d4d8";
  if (/srv|server|vps|dokploy|docker|k8s|kubernetes|cluster|home/.test(l)) return "#c4b5fd";
  if (/mac|laptop|local|dev/.test(l)) return "#86efac";
  if (/third|external|saas/.test(l)) return "#d4d4d8";
  return "#a1a1aa";
}

export default class LiveMap extends View {
  init(_props, cx) {
    this.states = [];
    this.sig = "";
    this.mode = props()?.mode === "all" ? "all" : "focus"; // props only come from tab.new (tests)
    this.selected = props()?.select ?? null; // props only come from tab.new (tests)
    try { this.tabs = JSON.parse(localStorage.getItem("tabs") ?? "{}") || {}; } catch { this.tabs = {}; }
    this.lastViews = {};
    this.views = {};
    this.parsed = new Map();
    this.busyPoll = false;
    this.gsize = { width: 360, height: 400 };
    try { this.panelStore = JSON.parse(localStorage.getItem("panel-state") ?? "{}") || {}; } catch { this.panelStore = {}; }
    cx.timer.every(1000, (cx) => { this.syncPanel(); this.poll(cx); });
    this.poll(cx);
  }

  // The panel remembers, per focused terminal (an agent session or any other), whether it is open and how wide.
  // Changing space or agent restores that terminal's choice; a terminal with none inherits the current state.
  // Runs on a timer too because a hidden panel is not rendered.
  syncPanel() {
    // Find this mod's own block in the layout and the node that sizes it (the nearest ancestor with a pixel width).
    let node = null;
    try {
      const walk = (n, sized) => {
        const here = n?.size?.px ? n : sized;
        if (n?.content?.mod === "live-map" && !n.floating) return here ?? n;
        for (const c of n?.children || []) { const r = walk(c, here); if (r) return r; }
        return null;
      };
      node = walk(appLayout(), null);
    } catch { /* no layout (check mode) */ }
    const f = focused();
    const key = f?.terminal ?? f?.space ?? null;
    if (!node || !key) return;
    const now = { hidden: Boolean(node.hidden), px: Math.round(node.size?.px ?? 420) };
    const same = (a, b) => a.hidden === b.hidden && Math.abs(a.px - b.px) <= 2;
    if (key !== this.panelKey) {
      this.panelKey = key;
      this.pending = null;
      const saved = this.panelStore[key];
      if (saved && !same(saved, now)) {
        this.pending = { want: saved, until: Date.now() + 1500 };
        if (saved.hidden) run("layout.hide", { id: node.id });
        else { run("layout.show", { id: node.id }); run("layout.resize", { id: node.id, px: saved.px }); }
        return;
      }
    }
    // Until a restore lands (or the user wins), the old state is not a choice.
    if (this.pending) {
      if (!same(this.pending.want, now) && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    const prev = this.panelStore[key];
    if (prev && same(prev, now)) return;
    delete this.panelStore[key];
    this.panelStore[key] = now; // re-insert: the newest last
    const keys = Object.keys(this.panelStore);
    for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete this.panelStore[k];
    try { localStorage.setItem("panel-state", JSON.stringify(this.panelStore)); } catch { /* no storage */ }
  }

  poll(cx) {
    if (this.busyPoll || appWindow()?.visible === false) return;
    this.busyPoll = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("curl", ["-s", "--connect-timeout", "0.3", "-m", "1", "-w", "\n", ...URLS]);
        const states = [];
        for (const line of (r.stdout || "").split("\n")) {
          if (!line.trim().startsWith("{")) continue;
          try { states.push(JSON.parse(line)); } catch { /* partial line */ }
        }
        this.states = states;
        const sig = JSON.stringify(states.map((s) => [s.dir, s.busy, s.note, s.plan, s.focus, Object.entries(s.touched || {}).map(([k, v]) => [k, v.mode, Date.now() - v.ts < 45000]), (s.map || "").length, (s.doc || "").length, s.view, (s.maps || []).map((m) => m.id + ":" + m.source.length + ":" + m.doc.length)]));
        if (sig !== this.sig) { this.sig = sig; cx.notify(); }
      } finally {
        this.busyPoll = false;
      }
    });
  }

  // The session whose folder contains the focused terminal's cwd (longest folder wins; a busy one first).
  session() {
    const dir = props()?.dir ?? focused()?.cwd ?? null;
    if (!dir) return { dir: null, state: null };
    const hits = this.states
      .filter((s) => s.dir && (dir === s.dir || dir.startsWith(s.dir + "/")))
      .sort((a, b) => b.dir.length - a.dir.length || Number(b.busy) - Number(a.busy));
    return { dir, state: hits[0] ?? null };
  }

  // A pill like the ones in Herdr's panels.
  pill(t, id, label, active, onClick, dot = false) {
    return div().id(id).px(9).h(24).gap(5).flex().items_center().rounded(6).text_size(11).cursor_pointer()
      .border_1().border_color(active ? t.border : "#00000000").bg(active ? t.selected : t.background)
      .text_color(active ? t.foreground : t.muted).hover((s) => s.bg(active ? t.selected : t.hover))
      .on_click(onClick).child(div().truncate().child(label))
      .when(dot, (el) => el.child(div().w(6).h(6).rounded_full().bg(EDIT).flex_none()));
  }

  // The maps of a session: the system map and any flow / use-case maps (older extensions only send `map`).
  mapsOf(state) {
    if (state?.maps?.length) return state.maps;
    return state?.map ? [{ id: "system", title: "System", kind: "system", type: "flowchart", source: state.map, doc: state.doc }] : [];
  }
  parse(source) {
    let g = this.parsed.get(source);
    if (!g) { g = parseMap(source); this.parsed.set(source, g); if (this.parsed.size > 40) this.parsed.delete(this.parsed.keys().next().value); }
    return g;
  }
  setTab(dir, id) {
    this.tabs[dir] = id;
    this.selected = null;
    try { localStorage.setItem("tabs", JSON.stringify(this.tabs)); } catch { /* no storage */ }
  }

  render(cx) {
    this.syncPanel();
    const t = theme();
    const { dir, state } = this.session();
    const hot = {};
    if (state) {
      const now = Date.now();
      for (const [id, x] of Object.entries(state.touched || {})) hot[id] = now - x.ts < 45000 ? x.mode : "seen";
      for (const id of state.focus || []) hot[id] = "edit";
    }
    const plan = state?.plan || [];
    const busy = Boolean(state?.busy);
    const maps = this.mapsOf(state);
    if (state?.view && state.view !== this.lastViews[dir] && maps.some((m) => m.id === state.view)) {
      this.lastViews[dir] = state.view; // the agent asked for this map
      this.setTab(dir, state.view);
    }
    const cur = maps.find((m) => m.id === this.tabs[dir]) ?? maps[0] ?? null;
    const flow = !cur || cur.type === "flowchart";
    const g = cur && flow ? this.parse(cur.source) : null;
    const cards = new Map();
    for (const m of maps) for (const [id, rows] of parseCards(m.doc)) if (!cards.has(id)) cards.set(id, rows);
    const sel = this.selected && cards.get(this.selected);

    const card = v_flex().id("lm-root").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background)
      .border_1().border_color(t.border).text_color(t.foreground).text_size(13);

    // Header: same rhythm as Changes (42 px, title, chip, actions on the right).
    card.child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Live map"))
      .when(Boolean(state), (el) => el.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).truncate().child(state.project)))
      .child(div().flex_1())
      .when(Boolean(state), (el) => el.child(div().text_size(11).text_color(busy ? EDIT : t.dim)
        .when(busy, (e) => e.frames(SPIN, 90)).child(busy ? SPIN[0] + " working" : "idle")))
      .when(Boolean(g), (el) => el
        .child(this.pill(t, "m-focus", "Focus", this.mode === "focus", (_e, cx) => { this.mode = "focus"; cx.notify(); }))
        .child(this.pill(t, "m-all", "All", this.mode === "all", (_e, cx) => { this.mode = "all"; cx.notify(); }))));

    if (state && maps.length > 1) {
      const isHot = (m) => m.type === "flowchart" && Object.keys(hot).some((id) => hot[id] !== "seen" && this.parse(m.source).nodes.has(id));
      card.child(h_flex().flex_none().px(10).py(6).gap(4).items_center().border_b(1).border_color(t.border).overflow_hidden()
        .children(maps.map((m) => this.pill(t, `tab-${m.id}`, m.title, m.id === cur?.id, (_e, cx) => { this.setTab(dir, m.id); cx.notify(); }, isHot(m)))));
    }

    if (!state) {
      return card.child(v_flex().p(14).gap(4)
        .child(div().text_color(t.muted).child("No pi session for this folder"))
        .child(div().text_size(11).text_color(t.dim).truncate().child(dir ?? "(no focused terminal)"))
        .child(div().text_size(11).text_color(t.dim).child("Open pi in the repo, or in the project root.")));
    }

    // Note and plan.
    if (state.note || plan.length) {
      card.child(v_flex().flex_none().px(14).py(8).gap(2).border_b(1).border_color(t.border)
        .when(Boolean(state.note), (el) => el.child(div().truncate().child(state.note)))
        .children(plan.slice(0, 5).map((p, i) => h_flex().id(`p-${i}`).h(22).gap(8).items_center().text_size(12)
          .child(div().w(14).flex_none().text_size(11).text_color(p.status === "doing" ? EDIT : p.status === "done" ? t.ansi2 : p.status === "blocked" ? t.ansi1 : t.dim).child(ICON[p.status] || "○"))
          .child(div().truncate().text_color(p.status === "done" ? t.dim : t.foreground).child(p.step))))
        .when(plan.length > 5, (el) => el.child(div().text_size(11).text_color(t.dim).child(`… +${plan.length - 5} steps`))));
    }

    // Graph (fills the rest; measures itself).
    if (!cur) {
      card.child(div().p(14).text_size(12).text_color(t.muted).child("This folder has no .agents/system-map.md. Ask the agent: \"update the system map\"."));
    } else if (!g) {
      card.child(v_flex().p(14).gap(4)
        .child(div().text_size(12).text_color(t.muted).child(`"${cur.title}" is a ${cur.type} diagram.`))
        .child(div().text_size(11).text_color(t.dim).child("This panel draws flowcharts only. Open it with /live in a browser, or write it as a flowchart.")));
    } else {
      const active = new Set([...Object.keys(hot).filter((id) => hot[id] !== "seen"), ...plan.flatMap((p) => (p.status === "doing" ? p.components || [] : []))]);
      const ids = pickIds(g, active, this.mode);
      const az = this.appZoom();
      card.child(div().id("lm-region").flex_1().min_h(0).relative().overflow_hidden()
        .on_size_change((size, cx) => {
          if (Math.abs(size.width - this.gsize.width) > 2 || Math.abs(size.height - this.gsize.height) > 2) { this.gsize = size; cx.notify(); }
        })
        .child(this.graph(t, g, ids, hot, Math.max(120, this.gsize.width / az), Math.max(120, this.gsize.height / az), cur.id)));
    }

    // Card of the selected component (like the commit bar: a bordered footer).
    if (sel) {
      card.child(v_flex().flex_none().px(14).py(10).gap(3).border_t(1).border_color(t.border).text_size(12)
        .child(div().font_semibold().child(g?.nodes.get(this.selected)?.label || this.selected))
        .children(sel.slice(0, 4).map(([k, v], i) => h_flex().id(`c-${i}`).gap(8)
          .child(div().w(96).flex_none().text_color(t.dim).child(k))
          .child(div().truncate().text_color(t.muted).child(v)))));
    }
    return card;
  }

  // ---- view: zoom, pan and moved boxes -------------------------------------------------------
  appZoom() { try { return settings().zoom || 1; } catch { return 1; } }

  // Moved boxes and the zoom/pan are remembered per project folder and per map (the system map keeps the old key).
  loadPos(dir, mapId) {
    const key = mapId === "system" ? dir : `${dir}:${mapId}`;
    if (this.posKey === key) return;
    if (this.posKey !== undefined && this.view) this.views[this.posKey] = this.view;
    this.posKey = key;
    try { this.pos = JSON.parse(localStorage.getItem(`pos:${key}`) ?? "{}") || {}; } catch { this.pos = {}; }
    this.view = this.views[key] ?? { auto: true, z: 1, x: 0, y: 0 };
  }
  savePos() { try { localStorage.setItem(`pos:${this.posKey}`, JSON.stringify(this.pos)); } catch { /* no storage */ } }

  // Leave "auto fit" keeping what is on screen now.
  manual() {
    if (this.view.auto && this.eff) this.view = { auto: false, z: this.eff.z, x: this.eff.x, y: this.eff.y };
  }
  zoomAt(pt, factor, cx) {
    this.manual();
    const v = this.view, az = this.appZoom();
    const z = Math.max(0.2, Math.min(3, v.z * factor));
    const px = (pt?.x ?? 0) / az, py = (pt?.y ?? 0) / az;
    this.view = { auto: false, z, x: px - (px - v.x) * (z / v.z), y: py - (py - v.y) * (z / v.z) };
    cx.notify();
  }
  endDrag() {
    if (this.drag && this.moved) this.savePos();
    this.drag = null; this.panning = null;
  }

  // Which line is the pointer on? (edges are painted, not elements, so test the curves ourselves)
  hoverAt(pt, az, cx) {
    let best = null, bestD = 7;
    if (pt && this.edgeHits) {
      const x = pt.x / az, y = pt.y / az;
      for (const h of this.edgeHits) {
        for (let i = 0; i + 1 < h.pts.length; i++) {
          const [ax, ay] = h.pts[i], [bx, by] = h.pts[i + 1];
          const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
          const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
          if (d < bestD) { bestD = d; best = h.key; }
        }
      }
    }
    if (best !== (this.hoverEdge ?? null)) { this.hoverEdge = best; cx.notify(); }
  }

  startDrag(ids, e) {
    const orig = {};
    for (const id of ids) orig[id] = this.pos[id] || { dx: 0, dy: 0 };
    this.drag = { ids, orig, sx: e.position.x, sy: e.position.y };
    this.moved = false;
    this.manual();
  }

  ctl(t, id, label, onClick) {
    return div().id(id).w(24).h(24).rounded(6).flex().items_center().justify_center().text_size(12).cursor_pointer()
      .bg(t.background).border_1().border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  graph(t, g, ids, hot, availW, availH, mapId) {
    this.loadPos(this.session().dir ?? "", mapId);
    const L = layout(g, ids);
    const az = this.appZoom();
    const fit = Math.max(0.2, Math.min(1.4, availW / L.width, (availH - 16) / L.height));
    const v = this.view.auto ? { z: fit, x: (availW - L.width * fit) / 2, y: 8 } : this.view;
    this.eff = { z: v.z, x: v.x, y: v.y, fit };
    const z = v.z;

    // Screen position of every box (world + manual offset, scaled and panned).
    const boxes = new Map();
    for (const b of L.boxes.values()) {
      const o = this.pos[b.id] || { dx: 0, dy: 0 };
      boxes.set(b.id, { id: b.id, x: (b.x + o.dx) * z + v.x, y: (b.y + o.dy) * z + v.y, w: b.w * z, h: b.h * z });
    }

    const area = div().id("lm-graph").absolute().inset_0().overflow_hidden().cursor_grab()
      .on_mouse_down("left", (e) => { this.manual(); this.panning = { sx: e.position.x, sy: e.position.y, x0: this.view.x, y0: this.view.y }; this.moved = false; })
      .on_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") {
          if (this.drag || this.panning) this.endDrag();
          this.hoverAt(e.local_position, az, cx);
          return;
        }
        if (this.drag) {
          const d = this.drag, zz = this.eff.z;
          const dx = (e.position.x - d.sx) / az, dy = (e.position.y - d.sy) / az;
          if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
          for (const id of d.ids) { const o = d.orig[id]; this.pos[id] = { dx: o.dx + dx / zz, dy: o.dy + dy / zz }; }
          cx.notify();
        } else if (this.panning) {
          const p = this.panning;
          this.view = { auto: false, z: this.view.z, x: p.x0 + (e.position.x - p.sx) / az, y: p.y0 + (e.position.y - p.sy) / az };
          cx.notify();
        }
      })
      .on_window_mouse_up("left", () => this.endDrag())
      // Scroll (two fingers on the trackpad) and pinch only zoom, around the pointer; pan is click + drag.
      .on_scroll_wheel((e, cx) => this.zoomAt(e.local_position, Math.exp(-e.delta.y / 250), cx))
      .on_pinch((e, cx) => this.zoomAt(e.local_position, 1 + e.delta, cx));

    // Edges are transparent until you point at something: hover a box (or select it) to light up its connections,
    // or hover a line to see where it goes. Each end leaves/enters the side of its box that faces the other end;
    // several edges on one side are spread along it; long edges follow the waypoints of the layout (the gaps
    // between boxes). One path per style: a handful of draw calls.
    const NORMAL = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
    const lit = new Set([this.hoverNode, this.selected].filter(Boolean));
    const anyLit = lit.size > 0 || Boolean(this.hoverEdge);
    const ah = Math.max(5, 8 * Math.min(1, z));
    const groups = {
      n: PathBuilder.stroke(1.3), nd: PathBuilder.stroke(1.3).dash_array([4, 3]),
      hot: PathBuilder.stroke(2), hotd: PathBuilder.stroke(2).dash_array([4, 3]),
      hl: PathBuilder.stroke(2.4), hld: PathBuilder.stroke(2.4).dash_array([4, 3]),
    };
    const heads = { n: PathBuilder.fill(), hot: PathBuilder.fill(), hl: PathBuilder.fill() };
    const used = {};
    const labels = [];
    const hits = [];
    // A pair connected both ways (or listed twice) is drawn once, with an arrowhead at each end when it goes both ways.
    const merged = new Map();
    for (const e of L.edges) {
      const k = e.from < e.to ? e.from + "|" + e.to : e.to + "|" + e.from;
      const m = merged.get(k);
      if (!m) merged.set(k, { ...e, key: k, both: false, labels: e.label ? [e.label] : [] });
      else {
        if (m.from !== e.from) m.both = true;
        if (e.label && !m.labels.includes(e.label)) m.labels.push(e.label);
        m.dashed = m.dashed && e.dashed;
      }
    }
    const toScreen = (p) => ({ x: p.x * z + v.x, y: p.y * z + v.y });
    const plans = [];
    for (const e of [...merged.values()].map((m) => ({ ...m, label: m.labels.join(" · ") }))) {
      const a = boxes.get(e.from), b = boxes.get(e.to);
      if (!a || !b) continue;
      // Waypoints belong to the automatic layout: once either end was moved by hand, draw the line directly.
      const moved = Boolean(this.pos[e.from] || this.pos[e.to]);
      const wps = moved ? [] : (e.waypoints || []).map(toScreen);
      const pseudo = (p) => ({ x: p.x, y: p.y, w: 0, h: 0 });
      const towardA = wps.length ? pseudo(wps[0]) : b;
      const towardB = wps.length ? pseudo(wps[wps.length - 1]) : a;
      const side = (from, to) => {
        const dx = (to.x + to.w / 2) - (from.x + from.w / 2), dy = (to.y + to.h / 2) - (from.y + from.h / 2);
        const horizontal = Math.abs(dx) / ((from.w + to.w) / 2 || 1) > Math.abs(dy) / ((from.h + to.h) / 2 || 1);
        return horizontal ? (dx >= 0 ? "right" : "left") : (dy >= 0 ? "bottom" : "top");
      };
      plans.push({ e, a, b, wps, towardA, towardB, sa: side(a, towardA), sb: side(b, towardB) });
    }
    // Spread the ports of each (box, side) along that side, ordered by where the other end is.
    const ports = new Map();
    const reg = (id, side, p, other) => { const k = id + "|" + side; (ports.get(k) ?? ports.set(k, []).get(k)).push({ p, other }); };
    for (const p of plans) { reg(p.e.from, p.sa, p, p.towardA); reg(p.e.to, p.sb, p, p.towardB); }
    const spot = (box, side, plan, which) => {
      const list = ports.get((which === "a" ? plan.e.from : plan.e.to) + "|" + side);
      const vertical = side === "top" || side === "bottom";
      list.sort((u, v2) => (vertical ? (u.other.x + u.other.w / 2) - (v2.other.x + v2.other.w / 2) : (u.other.y + u.other.h / 2) - (v2.other.y + v2.other.h / 2)));
      const i = list.findIndex((q) => q.p === plan), f = (i + 1) / (list.length + 1);
      return side === "top" ? [box.x + box.w * f, box.y] : side === "bottom" ? [box.x + box.w * f, box.y + box.h]
        : side === "left" ? [box.x, box.y + box.h * f] : [box.x + box.w, box.y + box.h * f];
    };
    for (const p of plans) {
      const [x1, y1] = spot(p.a, p.sa, p, "a");
      const [x2, y2] = spot(p.b, p.sb, p, "b");
      const na = NORMAL[p.sa], nb = NORMAL[p.sb];
      const lit1 = lit.has(p.e.from) || lit.has(p.e.to) || this.hoverEdge === p.e.key;
      const isHot = hot[p.e.from] === "edit" || hot[p.e.to] === "edit";
      const cls = lit1 ? "hl" : isHot ? "hot" : "n";
      const key = cls + (p.e.dashed ? "d" : "");
      // The curve ends at the arrow's base; the arrow's tip touches the box. With a head at both ends it starts at a base too.
      const sx = p.e.both ? x1 + na[0] * ah : x1, sy = p.e.both ? y1 + na[1] * ah : y1;
      const bx = x2 + nb[0] * ah, by = y2 + nb[1] * ah;
      const pts = [[sx, sy], ...p.wps.map((w) => [w.x, w.y]), [bx, by]];
      const tan = pts.map((q, i) => {
        if (i === 0) return na;
        if (i === pts.length - 1) return [-nb[0], -nb[1]];
        const dx = pts[i + 1][0] - pts[i - 1][0], dy = pts[i + 1][1] - pts[i - 1][1], l = Math.hypot(dx, dy) || 1;
        return [dx / l, dy / l];
      });
      const g = groups[key];
      const sampled = [[sx, sy]];
      g.move_to(sx, sy);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i], [cx2, cy2] = pts[i + 1];
        const k = Math.max(14 * z, Math.hypot(cx2 - ax, cy2 - ay) * 0.4);
        const c1x = ax + tan[i][0] * k, c1y = ay + tan[i][1] * k, c2x = cx2 - tan[i + 1][0] * k, c2y = cy2 - tan[i + 1][1] * k;
        g.cubic_bezier_to(cx2, cy2, c1x, c1y, c2x, c2y);
        for (let s2 = 1; s2 <= 10; s2++) {
          const t2 = s2 / 10, u = 1 - t2;
          sampled.push([u * u * u * ax + 3 * u * u * t2 * c1x + 3 * u * t2 * t2 * c2x + t2 * t2 * t2 * cx2, u * u * u * ay + 3 * u * u * t2 * c1y + 3 * u * t2 * t2 * c2y + t2 * t2 * t2 * cy2]);
        }
      }
      used[key] = true;
      hits.push({ key: p.e.key, pts: sampled });
      const px = -nb[1], py = nb[0]; // perpendicular to the side's normal
      heads[cls].add_polygon([[x2, y2], [bx + px * ah / 1.7, by + py * ah / 1.7], [bx - px * ah / 1.7, by - py * ah / 1.7]], true);
      if (p.e.both) {
        const qx = -na[1], qy = na[0];
        heads[cls].add_polygon([[x1, y1], [sx + qx * ah / 1.7, sy + qy * ah / 1.7], [sx - qx * ah / 1.7, sy - qy * ah / 1.7]], true);
      }
      used[cls] = true;
      if (p.e.label && z >= 0.8 && (lit1 || ids.length <= 8)) {
        const mid = sampled[Math.floor(sampled.length / 2)];
        labels.push({ x: mid[0] + 4, y: mid[1] - 6, text: p.e.label, lit: lit1 });
      }
    }
    this.edgeHits = hits;
    // Groups (a server, a cloud…): a box around its members, following them when they move. Style comes from
    // the map (`style <group> fill:#fed7aa,stroke:#fb923c,color:#7c2d12`); otherwise a colour by name.
    const grect = new Map();
    const gs = [...L.groups.values()];
    for (const g of [...gs].sort((a, b) => b.depth - a.depth)) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const grow = (r) => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); };
      for (const id of g.nodeKids) grow(boxes.get(id));
      for (const k of g.groupKids) grow(grect.get(k));
      const pad = L.PAD * z, hd = L.HEADER * z;
      grect.set(g.id, { x: x0 - pad, y: y0 - pad - hd, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad + hd });
    }
    const glabels = [];
    const members = (gid) => { const g = L.groups.get(gid); return [...g.nodeKids, ...g.groupKids.flatMap(members)]; };
    for (const g of [...gs].sort((a, b) => a.depth - b.depth)) {
      const r = grect.get(g.id);
      if (r.x > availW || r.y > availH || r.x + r.w < 0 || r.y + r.h < 0) continue;
      const st = g.style || {};
      const fill = st.fill ?? defaultFill(g.label);
      area.child(div().id(`grp-${g.id}`).absolute().left(r.x).top(r.y).w(r.w).h(r.h).rounded(10 * Math.min(1, z + 0.3))
        .bg(withAlpha(fill, 0x55)).border_1().border_color(st.stroke ?? withAlpha(fill, 0xcc)).cursor_move()
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.startDrag(members(g.id), e); }));
      glabels.push({ g, r, st });
    }
    const edgeColor = (k) => {
      const cls = k.startsWith("hl") ? "hl" : k.startsWith("hot") ? "hot" : "n";
      if (cls === "hl") return t.accent;
      if (cls === "hot") return withAlpha(EDIT, anyLit ? 0x44 : 0xaa);
      return withAlpha(t.dim, anyLit ? 0x1c : 0x3c);
    };
    for (const k of Object.keys(groups)) if (used[k]) area.child(window.paint_path(groups[k].build(), edgeColor(k)).absolute().inset_0());
    for (const k of Object.keys(heads)) if (used[k]) area.child(window.paint_path(heads[k].build(), edgeColor(k)).absolute().inset_0());
    // Group names go above the edges so a line never hides them.
    for (const { g, r, st } of glabels) {
      area.child(div().id(`gl-${g.id}`).absolute().left(r.x + 10 * z).top(r.y + 5 * z).text_size(Math.max(9, Math.min(15, 11 * z))).font_semibold()
        .text_color(st.color ?? t.muted).child(g.label));
    }
    for (const [i, l] of labels.entries()) area.child(div().id(`el-${i}`).absolute().left(l.x).top(l.y).text_size(l.lit ? 10 : 9).text_color(l.lit ? t.foreground : t.dim).opacity(l.lit ? 1 : 0.55).child(l.text));

    // Components (draggable).
    for (const b of boxes.values()) {
      if (b.x > availW || b.y > availH || b.x + b.w < 0 || b.y + b.h < 0) continue; // off screen
      const n = g.nodes.get(b.id);
      const m = hot[b.id];
      const ns = n.style || {}; // `style <id> fill:…,stroke:…,color:…` or classDef/class from the map
      const color = m === "edit" ? EDIT : m === "read" ? READ : m === "seen" ? t.foreground : (ns.stroke ?? t.border);
      const sel = this.selected === b.id;
      if (m === "edit") {
        area.child(div().id(`halo-${b.id}`).absolute().left(b.x - 3).top(b.y - 3).w(b.w + 6).h(b.h + 6).rounded(9)
          .border(2).border_color(EDIT).loop("opacity", { from: 0.2, to: 0.9, period: 1100 }));
      }
      area.child(div().id(`n-${b.id}`).absolute().left(b.x).top(b.y).w(b.w).h(b.h).rounded(7)
        .border(sel ? 2 : 1).border_color(sel ? t.accent : color)
        .bg(m === "edit" ? "#f59e0b33" : m === "read" ? "#38bdf822" : (ns.fill ? withAlpha(ns.fill, 0xaa) : t.background))
        .flex().items_center().justify_center().px(4).cursor_move()
        .text_size(Math.max(8, Math.min(16, 11 * z))).text_color(ns.color ?? (m ? t.foreground : t.muted))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.startDrag([b.id], e);
        })
        .on_hover((h, cx) => { if (h && this.hoverNode !== b.id) { this.hoverNode = b.id; cx.notify(); } else if (!h && this.hoverNode === b.id) { this.hoverNode = null; cx.notify(); } })
        .on_click((_e, cx) => { if (this.moved) return; this.selected = this.selected === b.id ? null : b.id; cx.notify(); })
        .child(div().truncate().child(n.label)));
    }

    // Controls (top right): zoom out/in, fit, reset moved boxes.
    area.child(h_flex().absolute().top(10).right(10).gap(4)
      .child(this.ctl(t, "z-out", "−", (cx) => this.zoomAt({ x: availW * az / 2, y: availH * az / 2 }, 0.8, cx)))
      .child(this.ctl(t, "z-in", "+", (cx) => this.zoomAt({ x: availW * az / 2, y: availH * az / 2 }, 1.25, cx)))
      .child(this.ctl(t, "z-fit", "⤢", (cx) => { this.view = { auto: true, z: 1, x: 0, y: 0 }; cx.notify(); }))
      .child(this.ctl(t, "z-reset", "↺", (cx) => { this.pos = {}; this.savePos(); this.view = { auto: true, z: 1, x: 0, y: 0 }; cx.notify(); })));
    return area;
  }
}
