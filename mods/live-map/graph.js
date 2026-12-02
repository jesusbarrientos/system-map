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
// Layered top-to-bottom layout (Sugiyama): layers, dummy nodes for long edges, crossing reduction, and
// coordinate assignment that straightens edges. Boxes are { id, w, h }, edges { from, to } by id.
// Long edges get waypoints (their dummy nodes) so they run in the gaps between boxes instead of through them.
const HGAP = 18, DUMMY_W = 10, DUMMY_GAP = 8;

function crossings(upper, lower, pairs) {
  // pairs: [upperId, lowerId] between two adjacent layers; positions come from the arrays
  const pu = new Map(upper.map((id, i) => [id, i])), pl = new Map(lower.map((id, i) => [id, i]));
  const es = pairs.map(([a, b]) => [pu.get(a), pl.get(b)]).filter(([a, b]) => a !== undefined && b !== undefined);
  let c = 0;
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) c++;
  }
  return c;
}

function layered(items, edges) {
  const real = new Map(items.map((i) => [i.id, i]));
  const ids = items.map((i) => i.id);
  const es = [];
  const seen = new Set();
  for (const e of edges) {
    const k = e.from + ">" + e.to;
    if (!real.has(e.from) || !real.has(e.to) || e.from === e.to || seen.has(k)) continue;
    seen.add(k); es.push(e);
  }
  // 1) break cycles (DFS back edges are reversed for layering)
  const out = new Map(ids.map((id) => [id, []]));
  for (const e of es) out.get(e.from).push(e);
  const state = new Map(), back = new Set();
  const dfs = (u) => {
    state.set(u, 1);
    for (const e of out.get(u)) { const st = state.get(e.to); if (st === 1) back.add(e); else if (!st) dfs(e.to); }
    state.set(u, 2);
  };
  const hasIn = new Set(es.map((e) => e.to));
  for (const id of ids.filter((i) => !hasIn.has(i)).concat(ids)) if (!state.get(id)) dfs(id);
  const dag = es.map((e) => (back.has(e) ? { from: e.to, to: e.from, orig: e, rev: true } : { from: e.from, to: e.to, orig: e, rev: false }));
  // 2) layers: longest path, then pull sources next to their closest successor (shorter edges)
  const layer = new Map(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const e of dag) if (layer.get(e.to) < layer.get(e.from) + 1) { layer.set(e.to, layer.get(e.from) + 1); changed = true; }
    if (!changed) break;
  }
  const dagIn = new Map(ids.map((id) => [id, 0])), dagOut = new Map(ids.map((id) => [id, []]));
  for (const e of dag) { dagIn.set(e.to, dagIn.get(e.to) + 1); dagOut.get(e.from).push(e.to); }
  for (let pass = 0; pass < 3; pass++) {
    for (const id of ids) {
      if (dagIn.get(id) === 0 && dagOut.get(id).length) {
        const d = Math.min(...dagOut.get(id).map((v) => layer.get(v))) - 1;
        if (d > layer.get(id)) layer.set(id, d);
      }
    }
  }
  // 3) dummy nodes for edges that span several layers
  const node = new Map(items.map((i) => [i.id, { id: i.id, layer: layer.get(i.id), w: i.w, h: i.h, dummy: false }]));
  const links = []; // between adjacent layers: [upperId, lowerId]
  const chains = []; // { orig, rev, dummies[] }
  let n = 0;
  for (const e of dag) {
    let prev = e.from;
    const dummies = [];
    for (let l = layer.get(e.from) + 1; l < layer.get(e.to); l++) {
      const id = "·" + n++;
      node.set(id, { id, layer: l, w: DUMMY_W, h: 0, dummy: true });
      dummies.push(id);
      links.push([prev, id]);
      prev = id;
    }
    links.push([prev, e.to]);
    chains.push({ orig: e.orig, rev: e.rev, dummies, span: layer.get(e.to) - layer.get(e.from) });
  }
  const depth = Math.max(0, ...[...node.values()].map((x) => x.layer)) + 1;
  const layers = Array.from({ length: depth }, () => []);
  for (const nd of node.values()) layers[nd.layer].push(nd.id);
  const up = new Map(), down = new Map();
  for (const id of node.keys()) { up.set(id, []); down.set(id, []); }
  for (const [a, b] of links) { down.get(a).push(b); up.get(b).push(a); }
  // 4) order inside layers: barycentre sweeps, then adjacent swaps that remove crossings
  const pos = new Map();
  const reindex = () => layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
  reindex();
  const bary = (id, nb) => { const ps = nb.map((x) => pos.get(x)); return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : pos.get(id); };
  for (let sweep = 0; sweep < 8; sweep++) {
    if (sweep % 2 === 0) for (let li = 1; li < layers.length; li++) { layers[li].sort((a, b) => bary(a, up.get(a)) - bary(b, up.get(b))); reindex(); }
    else for (let li = layers.length - 2; li >= 0; li--) { layers[li].sort((a, b) => bary(a, down.get(a)) - bary(b, down.get(b))); reindex(); }
  }
  const pairsBetween = (li) => links.filter(([a]) => node.get(a).layer === li);
  const local = (li) => (li > 0 ? crossings(layers[li - 1], layers[li], pairsBetween(li - 1)) : 0) + (li < layers.length - 1 ? crossings(layers[li], layers[li + 1], pairsBetween(li)) : 0);
  for (let pass = 0; pass < 6; pass++) {
    let improved = false;
    for (let li = 0; li < layers.length; li++) {
      for (let i = 0; i + 1 < layers[li].length; i++) {
        const before = local(li);
        [layers[li][i], layers[li][i + 1]] = [layers[li][i + 1], layers[li][i]];
        if (local(li) < before) improved = true;
        else [layers[li][i], layers[li][i + 1]] = [layers[li][i + 1], layers[li][i]];
      }
    }
    reindex();
    if (!improved) break;
  }
  // 5) x coordinates: start packed, then pull every box toward the average of its neighbours (pool-adjacent-violators
  //    keeps the order and the minimum gaps), which straightens edges and centres parents over children.
  const sep = (a, b) => (node.get(a).w + node.get(b).w) / 2 + (node.get(a).dummy || node.get(b).dummy ? DUMMY_GAP : HGAP);
  const cx = new Map();
  for (const l of layers) { let x = 0; l.forEach((id, i) => { if (i) x += sep(l[i - 1], id); cx.set(id, x); }); }
  const settle = (l, want) => {
    if (!l.length) return;
    const off = [0];
    for (let i = 1; i < l.length; i++) off.push(off[i - 1] + sep(l[i - 1], l[i]));
    const blocks = []; // pool adjacent violators on want - off
    l.forEach((id, i) => {
      blocks.push({ sum: want.get(id) - off[i], n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].n > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n) {
        const b = blocks.pop(), a = blocks.pop();
        blocks.push({ sum: a.sum + b.sum, n: a.n + b.n });
      }
    });
    let i = 0;
    for (const b of blocks) for (let k = 0; k < b.n; k++, i++) cx.set(l[i], b.sum / b.n + off[i]);
  };
  const avg = (id, nb) => (nb.length ? nb.reduce((s, x) => s + cx.get(x), 0) / nb.length : cx.get(id));
  for (let it = 0; it < 10; it++) {
    for (let li = 1; li < layers.length; li++) settle(layers[li], new Map(layers[li].map((id) => [id, avg(id, up.get(id))])));
    for (let li = layers.length - 2; li >= 0; li--) settle(layers[li], new Map(layers[li].map((id) => [id, avg(id, down.get(id))])));
  }
  let minX = Infinity, maxX = -Infinity;
  for (const nd of node.values()) { minX = Math.min(minX, cx.get(nd.id) - nd.w / 2); maxX = Math.max(maxX, cx.get(nd.id) + nd.w / 2); }
  // 6) y coordinates: the gap under a layer grows with the number of edges that cross it
  const crossingGap = (li) => chains.filter((c) => { const a = layer.get(c.orig.from), b = layer.get(c.orig.to); return Math.min(a, b) <= li && Math.max(a, b) > li; }).length;
  const lh = layers.map((l) => Math.max(0, ...l.map((id) => node.get(id).h)));
  const top = [];
  let y = 0;
  layers.forEach((_, li) => { top.push(y); y += lh[li] + (li < layers.length - 1 ? 34 + 7 * Math.min(10, crossingGap(li)) : 0); });
  const out2 = new Map();
  for (const it of items) {
    const nd = node.get(it.id);
    out2.set(it.id, { x: cx.get(it.id) - it.w / 2 - minX, y: top[nd.layer] + (lh[nd.layer] - it.h) / 2 });
  }
  const waypoints = new Map();
  for (const c of chains) {
    const pts = c.dummies.map((id) => ({ x: cx.get(id) - minX, y: top[node.get(id).layer] + lh[node.get(id).layer] / 2 }));
    waypoints.set(c.orig.from + ">" + c.orig.to, c.rev ? pts.reverse() : pts);
  }
  return { pos: out2, width: Math.max(1, maxX - minX), height: Math.max(1, y), waypoints };
}

const PAD = 14, HEADER = 22;
const boxW = (label) => Math.max(76, Math.min(150, label.length * 6.4 + 22));
const NODE_H = 30;

// Compound layout: each group is laid out inside first, then placed as one box among its siblings.
// Returns world coordinates for nodes, the group tree, edges with their waypoints and the overall size.
export function layout(graph, ids) {
  const set = new Set(ids);
  const visibleGroups = new Set();
  for (const id of ids) {
    let g = graph.nodes.get(id).group;
    while (g && graph.groups.has(g) && !visibleGroups.has(g)) { visibleGroups.add(g); g = graph.groups.get(g).parent; }
  }
  const groupOf = (id) => { const g = graph.nodes.get(id).group; return g && visibleGroups.has(g) ? g : null; };
  const parentOf = (g) => { const p = graph.groups.get(g).parent; return p && visibleGroups.has(p) ? p : null; };
  const chainOfGroup = (g) => { const c = []; for (let x = g; x; x = parentOf(x)) c.unshift(x); return c; };
  const chains = new Map(ids.map((id) => [id, chainOfGroup(groupOf(id))]));
  const edgesAll = graph.edges.filter((e) => set.has(e.from) && set.has(e.to) && e.from !== e.to);

  const nodeKids = new Map(), groupKids = new Map();
  const add = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
  for (const id of ids) add(nodeKids, groupOf(id), id);
  for (const g of visibleGroups) add(groupKids, parentOf(g), g);

  const levels = new Map(); // group id | null → level result
  const build = (levelGroup) => {
    const items = [];
    for (const id of nodeKids.get(levelGroup) ?? []) items.push({ id: "n:" + id, w: boxW(graph.nodes.get(id).label), h: NODE_H });
    for (const g of groupKids.get(levelGroup) ?? []) {
      const sub = build(g);
      const w = Math.max(sub.w + 2 * PAD, graph.groups.get(g).label.length * 6.6 + 28);
      items.push({ id: "g:" + g, w, h: sub.h + 2 * PAD + HEADER, inner: sub });
    }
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
    const level = { w: r.width, h: r.height, rel, waypoints: r.waypoints, origin: { x: 0, y: 0 } };
    levels.set(levelGroup, level);
    return level;
  };

  const root = build(null);
  const boxes = new Map();
  const place = (level, ox, oy) => {
    level.origin = { x: ox, y: oy };
    for (const [id, r] of level.rel) {
      if (id.startsWith("n:")) boxes.set(id.slice(2), { id: id.slice(2), x: ox + r.x, y: oy + r.y, w: r.w, h: r.h });
      else place(r.inner, ox + r.x + PAD, oy + r.y + PAD + HEADER);
    }
  };
  place(root, 0, 0);
  const groups = new Map();
  for (const g of visibleGroups) {
    const def = graph.groups.get(g);
    groups.set(g, { id: g, label: def.label, style: def.style, depth: chainOfGroup(g).length, nodeKids: nodeKids.get(g) ?? [], groupKids: groupKids.get(g) ?? [] });
  }
  // Waypoints of every edge, in world coordinates: those of the level where its two ends become siblings.
  const edges = edgesAll.map((e) => {
    const cu = chains.get(e.from), cv = chains.get(e.to);
    let k = 0;
    while (k < cu.length && k < cv.length && cu[k] === cv[k]) k++;
    const level = levels.get(k > 0 ? cu[k - 1] : null);
    const a = cu.length > k ? "g:" + cu[k] : "n:" + e.from;
    const b = cv.length > k ? "g:" + cv[k] : "n:" + e.to;
    const wp = (level.waypoints.get(a + ">" + b) ?? []).map((p) => ({ x: level.origin.x + p.x, y: level.origin.y + p.y }));
    return { ...e, waypoints: wp };
  });
  return { boxes, groups, edges, width: root.w, height: root.h, PAD, HEADER };
}
