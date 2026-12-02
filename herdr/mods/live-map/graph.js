// Pure helpers: mermaid flowchart → graph (nodes, edges, groups), system-map table → component cards,
// compound layered layout. No Herdr or GPUI imports so it can be tested with plain Node.

const hex = (v) => (/^#[0-9a-f]{3}$/i.test(v) ? "#" + [...v.slice(1)].map((c) => c + c).join("") : v);
function parseStyle(str) {
  const out = {};
  for (const part of String(str || "").split(",")) {
    const [k, ...v] = part.split(":");
    const key = (k || "").trim(), val = v.join(":").trim();
    if (key === "fill" || key === "stroke" || key === "color") out[key] = hex(val);
  }
  return out;
}

export function parseMap(src) {
  const nodes = new Map(); // id → { id, label, kind, group, style? }
  const edges = []; // { from, to, label, dashed }
  const groups = new Map(); // id → { id, label, parent, style? }
  const styles = new Map(), classDefs = new Map(), classOf = new Map();
  const stack = [];
  const kindOf = (open) =>
    open.startsWith("[(") ? "db" : open.startsWith("([") ? "front" : open.startsWith("[[") ? "queue"
      : open.startsWith("{{") ? "orch" : open.startsWith("((") ? "actor" : open.startsWith(">") ? "ext" : "svc";
  const nodeExpr = (raw) => {
    let cls = null;
    raw = raw.replace(/:::([\w-]+)/, (_m, c) => { cls = c; return ""; });
    const m = /^\s*([A-Za-z_][\w-]*)\s*(.*)$/.exec(raw);
    if (!m) return null;
    const [, id, rest] = m;
    const prev = nodes.get(id);
    const group = prev?.group ?? stack[stack.length - 1] ?? null;
    if (rest) {
      const open = /^([\[\(\{>]+)/.exec(rest)?.[1] ?? "[";
      const label = rest.replace(/^[\[\(\{>]+/, "").replace(/[\]\)\}]+\s*$/, "").replace(/^"|"$/g, "").replace(/<br\s*\/?>/g, " ");
      nodes.set(id, { id, label, kind: kindOf(open), group });
    } else if (!prev) nodes.set(id, { id, label: id, kind: "svc", group });
    else if (!prev.group && group) prev.group = group;
    if (cls) classOf.set(id, cls);
    return id;
  };
  for (let line of String(src || "").split("\n")) {
    line = line.replace(/%%.*$/, "").trim();
    if (!line) continue;
    let m;
    if ((m = /^subgraph\s+(.+)$/.exec(line))) {
      const rest = m[1].trim();
      const mm = /^([A-Za-z_][\w-]*)\s*(?:\[\s*"?(.*?)"?\s*\])?$/.exec(rest);
      const id = mm ? mm[1] : rest;
      groups.set(id, { id, label: mm?.[2] || (mm ? mm[1] : rest), parent: stack[stack.length - 1] ?? null });
      stack.push(id);
      continue;
    }
    if (/^end$/.test(line)) { stack.pop(); continue; }
    if ((m = /^style\s+([\w-]+)\s+(.+)$/.exec(line))) { styles.set(m[1], parseStyle(m[2])); continue; }
    if ((m = /^classDef\s+([\w-]+)\s+(.+)$/.exec(line))) { classDefs.set(m[1], parseStyle(m[2])); continue; }
    if ((m = /^class\s+([\w,-]+)\s+([\w-]+)$/.exec(line))) { for (const id of m[1].split(",")) classOf.set(id.trim(), m[2]); continue; }
    if (/^(flowchart|graph|linkStyle|direction)\b/.test(line)) continue;
    // Inline-text arrows: `A -. text .-> B`, `A -- text --> B`, `A == text ==> B` → `A -.->|text| B` …
    line = line
      .replace(/-\.\s+(.+?)\s+\.->/g, "-.->|$1|")
      .replace(/--\s+(.+?)\s+-->/g, "-->|$1|")
      .replace(/==\s+(.+?)\s+==>/g, "==>|$1|");
    const parts = line.split(/\s*(-\.+->|-{2,}>|={2,}>|-{3,})(?:\|([^|]*)\|)?\s*/);
    let prev = nodeExpr(parts[0]);
    for (let i = 1; i + 2 < parts.length + 1; i += 3) {
      const arrow = parts[i], label = parts[i + 1] || "", expr = parts[i + 2];
      if (expr === undefined) break;
      const cur = nodeExpr(expr);
      if (prev && cur) edges.push({ from: prev, to: cur, label: label.trim(), dashed: arrow.startsWith("-.") });
      prev = cur;
    }
  }
  // Styles: `style id …` wins over a class; a group's id is never a node (edges to a group are dropped).
  const styleOf = (id) => styles.get(id) ?? classDefs.get(classOf.get(id)) ?? null;
  for (const g of groups.values()) { g.style = styleOf(g.id); nodes.delete(g.id); }
  for (const n of nodes.values()) n.style = styleOf(n.id);
  const ok = (id) => nodes.has(id);
  return { nodes, edges: edges.filter((e) => ok(e.from) && ok(e.to)), groups };
}

// First markdown table with an "Id" column → Map id → [[header, value], …]
export function parseCards(doc) {
  const cards = new Map();
  const lines = String(doc || "").split("\n");
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!/^\s*\|.*\|\s*$/.test(lines[i]) || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) continue;
    const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/`/g, ""));
    const head = cells(lines[i]);
    const idCol = head.findIndex((h) => /^id$/i.test(h));
    if (idCol < 0) continue;
    for (let j = i + 2; j < lines.length && /^\s*\|/.test(lines[j]); j++) {
      const row = cells(lines[j]);
      cards.set(row[idCol], head.map((h, k) => [h, row[k] ?? ""]).filter(([h, v], k) => k !== idCol && v && v !== "—"));
    }
    break;
  }
  return cards;
}

// Which components to draw: everything, or the active ones plus their neighbours.
export function pickIds(graph, active, mode) {
  const all = [...graph.nodes.keys()];
  const act = [...active].filter((id) => graph.nodes.has(id));
  if (mode === "all" || act.length === 0) return all;
  const keep = new Set(act);
  for (const e of graph.edges) {
    if (act.includes(e.from)) keep.add(e.to);
    if (act.includes(e.to)) keep.add(e.from);
  }
  return all.filter((id) => keep.has(id));
}

// ---------------------------------------------------------------------------------------------
// Layered top-to-bottom layout of a flat list of boxes ({ id, w, h }) and edges ({ from, to } by id).
function layered(items, edges) {
  const ids = items.map((i) => i.id);
  const size = new Map(items.map((i) => [i.id, i]));
  const out = new Map(ids.map((id) => [id, []]));
  const es = edges.filter((e) => out.has(e.from) && out.has(e.to) && e.from !== e.to);
  for (const e of es) out.get(e.from).push(e);
  // 1) drop back edges (DFS) so layering terminates
  const state = new Map();
  const back = new Set();
  const dfs = (u) => {
    state.set(u, 1);
    for (const e of out.get(u)) {
      const s = state.get(e.to);
      if (s === 1) back.add(e);
      else if (!s) dfs(e.to);
    }
    state.set(u, 2);
  };
  const hasIn = new Set(es.map((e) => e.to));
  for (const id of ids.filter((i) => !hasIn.has(i)).concat(ids)) if (!state.get(id)) dfs(id);
  const dag = es.filter((e) => !back.has(e));
  // 2) longest-path layers
  const depth = new Map(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const e of dag) if (depth.get(e.to) < depth.get(e.from) + 1) { depth.set(e.to, depth.get(e.from) + 1); changed = true; }
    if (!changed) break;
  }
  const rows = [];
  for (const id of ids) (rows[depth.get(id)] ||= []).push(id);
  const layers = rows.filter(Boolean);
  // 3) barycentre ordering
  const pos = new Map();
  const reindex = () => layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
  reindex();
  const bary = (id, nbrs) => {
    const ps = nbrs.map((n) => pos.get(n)).filter((p) => p !== undefined);
    return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : pos.get(id);
  };
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let li = 1; li < layers.length; li++) {
      layers[li].sort((a, b) => bary(a, dag.filter((e) => e.to === a).map((e) => e.from)) - bary(b, dag.filter((e) => e.to === b).map((e) => e.from)));
      reindex();
    }
    for (let li = layers.length - 2; li >= 0; li--) {
      layers[li].sort((a, b) => bary(a, dag.filter((e) => e.from === a).map((e) => e.to)) - bary(b, dag.filter((e) => e.from === b).map((e) => e.to)));
      reindex();
    }
  }
  // 4) coordinates
  const VGAP = 44, HGAP = 12;
  const widths = layers.map((l) => l.reduce((s, id) => s + size.get(id).w, 0) + HGAP * (l.length - 1));
  const rawW = Math.max(1, ...widths);
  const out2 = new Map();
  let y = 0;
  layers.forEach((l, li) => {
    const lh = Math.max(...l.map((id) => size.get(id).h));
    let x = (rawW - widths[li]) / 2;
    for (const id of l) {
      const it = size.get(id);
      out2.set(id, { x, y: y + (lh - it.h) / 2 });
      x += it.w + HGAP;
    }
    y += lh + VGAP;
  });
  return { pos: out2, width: rawW, height: Math.max(1, y - VGAP) };
}

const PAD = 14, HEADER = 22;
const boxW = (label) => Math.max(76, Math.min(150, label.length * 6.4 + 22));
const NODE_H = 30;

// Compound layout: each group is laid out inside first, then placed as one box among its siblings.
// Returns world coordinates for nodes, the group tree and the overall size.
export function layout(graph, ids) {
  const set = new Set(ids);
  const visibleGroups = new Set();
  for (const id of ids) {
    let g = graph.nodes.get(id).group;
    while (g && graph.groups.has(g) && !visibleGroups.has(g)) { visibleGroups.add(g); g = graph.groups.get(g).parent; }
  }
  const groupOf = (id) => { const g = graph.nodes.get(id).group; return g && visibleGroups.has(g) ? g : null; };
  const parentOf = (g) => { const p = graph.groups.get(g).parent; return p && visibleGroups.has(p) ? p : null; };
  // chain of group ids from the outermost to the innermost, for a node
  const chain = (id) => { const c = []; for (let g = groupOf(id); g; g = parentOf(g)) c.unshift(g); return c; };
  const chains = new Map(ids.map((id) => [id, chain(id)]));
  const edgesAll = graph.edges.filter((e) => set.has(e.from) && set.has(e.to) && e.from !== e.to);

  const nodeKids = new Map(), groupKids = new Map();
  const add = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
  for (const id of ids) add(nodeKids, groupOf(id), id);
  for (const g of visibleGroups) add(groupKids, parentOf(g), g);

  // Recursive: returns { w, h, rel: Map itemId → {x,y,w,h} } for the content of a level.
  const build = (levelGroup) => {
    const depth = levelGroup ? chainOfGroup(levelGroup).length : 0;
    const items = [];
    const subs = new Map();
    for (const id of nodeKids.get(levelGroup) ?? []) items.push({ id: "n:" + id, w: boxW(graph.nodes.get(id).label), h: NODE_H });
    for (const g of groupKids.get(levelGroup) ?? []) {
      const sub = build(g);
      subs.set(g, sub);
      const w = Math.max(sub.w + 2 * PAD, graph.groups.get(g).label.length * 6.6 + 28);
      items.push({ id: "g:" + g, w, h: sub.h + 2 * PAD + HEADER, inner: sub });
    }
    // lift edges to this level
    const prefix = levelGroup ? chainOfGroup(levelGroup) : [];
    const lifted = new Map();
    for (const e of edgesAll) {
      const cu = chains.get(e.from), cv = chains.get(e.to);
      if (prefix.some((g, i) => cu[i] !== g || cv[i] !== g)) continue;
      const a = cu.length > prefix.length ? "g:" + cu[prefix.length] : "n:" + e.from;
      const b = cv.length > prefix.length ? "g:" + cv[prefix.length] : "n:" + e.to;
      if (a !== b) lifted.set(a + ">" + b, { from: a, to: b });
    }
    const r = layered(items, [...lifted.values()]);
    const rel = new Map();
    for (const it of items) { const p = r.pos.get(it.id); rel.set(it.id, { x: p.x, y: p.y, w: it.w, h: it.h, inner: it.inner }); }
    return { w: r.width, h: r.height, rel };
  };
  const chainOfGroup = (g) => { const c = []; for (let x = g; x; x = parentOf(x)) c.unshift(x); return c; };

  const root = build(null);
  const boxes = new Map();
  const groups = new Map();
  const place = (level, ox, oy) => {
    for (const [id, r] of level.rel) {
      if (id.startsWith("n:")) boxes.set(id.slice(2), { id: id.slice(2), x: ox + r.x, y: oy + r.y, w: r.w, h: r.h });
      else place(r.inner, ox + r.x + PAD, oy + r.y + PAD + HEADER);
    }
  };
  place(root, 0, 0);
  for (const g of visibleGroups) {
    const def = graph.groups.get(g);
    groups.set(g, { id: g, label: def.label, style: def.style, depth: chainOfGroup(g).length, nodeKids: nodeKids.get(g) ?? [], groupKids: groupKids.get(g) ?? [] });
  }
  return { boxes, groups, edges: edgesAll, width: root.w, height: root.h, PAD, HEADER };
}
