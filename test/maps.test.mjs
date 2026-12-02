import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findMaps } from "../extensions/live-map/maps.mjs";

const project = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "maps-"));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
};
const md = (title, body = "a --> b") => `# ${title}\n\n\`\`\`mermaid\nflowchart LR\n  ${body}\n\`\`\`\n`;

test("finds the system map and the flows, system first, flows by file name", () => {
  const dir = project({
    ".agents/system-map.md": md("System map — Acme", "%% path: api = services/api/\n  web --> api"),
    ".agents/maps/02-login.md": md("Login flow"),
    ".agents/maps/01-checkout.md": md("Checkout flow", "%% path: worker = services/worker/\n  api --> worker"),
  });
  const r = findMaps(dir);
  assert.deepEqual(r.maps.map((m) => [m.id, m.title, m.kind]), [
    ["system", "System", "system"], ["checkout", "Checkout flow", "flow"], ["login", "Login flow", "flow"],
  ]);
  assert.deepEqual(r.paths.map((p) => p.id).sort(), ["api", "worker"], "paths of every map are merged");
  assert.equal(r.root, dir);
});

test("tab label: <!-- tab: --> beats the heading, which beats the file name", () => {
  const dir = project({
    ".agents/maps/a.md": "<!-- tab: Buy -->\n" + md("Checkout flow"),
    ".agents/maps/b.md": md("Refund flow"),
    ".agents/maps/refund-by-card.md": "```mermaid\nflowchart LR\n  x --> y\n```\n",
  });
  assert.deepEqual(findMaps(dir).maps.map((m) => m.title), ["Buy", "Refund flow", "Refund by card"]);
});

test("works with flows only, finds the project from a subfolder, and ignores files without a diagram", () => {
  const dir = project({ ".agents/maps/login.md": md("Login"), ".agents/maps/notes.md": "# just notes" });
  fs.mkdirSync(path.join(dir, "services", "api"), { recursive: true });
  const r = findMaps(path.join(dir, "services", "api"));
  assert.deepEqual(r.maps.map((m) => m.id), ["login"]);
  assert.equal(r.root, dir);
});

test("duplicate ids are made unique and non-flowchart diagrams are labelled by type", () => {
  const dir = project({
    ".agents/maps/01-login.md": md("Login"),
    ".agents/maps/02-login.md": "```mermaid\nsequenceDiagram\n  A->>B: hi\n```\n",
  });
  const r = findMaps(dir);
  assert.deepEqual(r.maps.map((m) => [m.id, m.type]), [["login", "flowchart"], ["login-2", "sequenceDiagram"]]);
});

test("nothing found → null", () => {
  assert.equal(findMaps(project({ "README.md": "x" })), null);
});
