import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseMap, parseCards, pickIds, layout } from "../mods/live-map/graph.js";

const example = fs.readFileSync(new URL("../examples/system-map.md", import.meta.url), "utf8");
const mermaid = /```mermaid\n([\s\S]*?)```/.exec(example)[1];

test("parses nodes, labels, shapes and chained edges", () => {
  const g = parseMap("flowchart LR\n  a([Web]) --> b[API] --> c[(DB)]\n  d{{Orch}}");
  assert.deepEqual([...g.nodes.keys()], ["a", "b", "c", "d"]);
  assert.equal(g.nodes.get("a").kind, "front");
  assert.equal(g.nodes.get("c").kind, "db");
  assert.equal(g.nodes.get("d").kind, "orch");
  assert.equal(g.edges.length, 2);
});

test("understands labels, dashed arrows and inline-text arrows", () => {
  const g = parseMap("a -->|HTTP sync| b\nb -.->|event| c\nc -. replaces locally .-> d\nd -- sync call --> e");
  assert.deepEqual(g.edges.map((e) => [e.from, e.to, e.label, e.dashed]), [
    ["a", "b", "HTTP sync", false], ["b", "c", "event", true], ["c", "d", "replaces locally", true], ["d", "e", "sync call", false],
  ]);
});

test("groups: nesting, membership, colours and ignored edges to a group", () => {
  const g = parseMap(`flowchart LR
  subgraph aws["AWS"]
    api[API]
    subgraph vpc["VPC"]
      db[(DB)]
    end
  end
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  classDef warm fill:#fef3c7
  class api warm
  web --> api
  aws --> web`);
  assert.equal(g.nodes.get("api").group, "aws");
  assert.equal(g.nodes.get("db").group, "vpc");
  assert.equal(g.groups.get("vpc").parent, "aws");
  assert.deepEqual(g.groups.get("aws").style, { fill: "#fed7aa", stroke: "#fb923c", color: "#7c2d12" });
  assert.deepEqual(g.nodes.get("api").style, { fill: "#fef3c7" });
  assert.equal(g.nodes.has("aws"), false, "a group is never a node");
  assert.equal(g.edges.length, 1, "the edge to the group is dropped");
});

test("layout places every node once and nests groups without overlap", () => {
  const g = parseMap(mermaid);
  const ids = [...g.nodes.keys()];
  const L = layout(g, ids);
  assert.equal(L.boxes.size, ids.length);
  assert.ok(L.groups.has("aws") && L.groups.has("auth") && L.groups.get("auth").depth === 2);
  const rect = (id) => L.boxes.get(id);
  // two boxes in the same layer never overlap
  const list = [...L.boxes.values()];
  for (const a of list) for (const b of list) {
    if (a === b) continue;
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert.equal(overlap, false, `${a.id} overlaps ${b.id}`);
  }
  assert.ok(rect("customer").y < rect("api").y, "sources come first");
});

test("a group without visible members is not laid out", () => {
  const g = parseMap(mermaid);
  const L = layout(g, ["customer", "web"]);
  assert.deepEqual([...L.groups.keys()], ["vercel"]);
});

test("focus view keeps the active components and their neighbours", () => {
  const g = parseMap(mermaid);
  const ids = pickIds(g, new Set(["worker"]), "focus");
  assert.ok(ids.includes("worker") && ids.includes("bus") && ids.includes("db"));
  assert.ok(!ids.includes("customer"));
  assert.equal(pickIds(g, new Set(["worker"]), "all").length, g.nodes.size);
  assert.equal(pickIds(g, new Set(), "focus").length, g.nodes.size, "no activity → everything");
});

test("component cards come from the first table with an Id column", () => {
  const cards = parseCards(example);
  assert.deepEqual(cards.get("api").find(([k]) => k === "Responsibility"), ["Responsibility", "Charges and payment status"]);
  assert.equal(cards.get("bus").some(([, v]) => v === "—"), false, "empty cells are skipped");
});

test("long edges get waypoints that run in the gaps, not through other boxes", () => {
  const g = parseMap("a --> b --> c --> d\na --> d");
  const L = layout(g, ["a", "b", "c", "d"]);
  const long = L.edges.find((e) => e.from === "a" && e.to === "d");
  assert.equal(long.waypoints.length, 2, "one waypoint per skipped layer");
  for (const w of long.waypoints) {
    for (const id of ["b", "c"]) {
      const b = L.boxes.get(id);
      const inside = w.x > b.x && w.x < b.x + b.w && w.y > b.y && w.y < b.y + b.h;
      assert.equal(inside, false, `waypoint (${w.x}, ${w.y}) is inside ${id}`);
    }
  }
  assert.deepEqual(L.edges.find((e) => e.from === "a" && e.to === "b").waypoints, [], "short edges have none");
});

test("a wide diamond lays out without crossings", () => {
  const g = parseMap("a --> b\na --> c\na --> d\nb --> e\nc --> e\nd --> e");
  const L = layout(g, [...g.nodes.keys()]);
  const x = (id) => L.boxes.get(id).x + L.boxes.get(id).w / 2;
  // children of a keep their order relative to the parent's neighbours: b, c, d are in one layer and e is centred under them
  assert.ok(Math.abs(x("e") - x("c")) < 40, "e sits under the middle child");
  assert.ok(Math.abs(x("a") - x("c")) < 40, "a sits over the middle child");
});
