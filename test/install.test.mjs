import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const installer = new URL("../herdr/install.mjs", import.meta.url).pathname;

// A fake Herdr home with the shapes the installer relies on.
function fakeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-home-"));
  fs.mkdirSync(path.join(home, "mods", "tabs"), { recursive: true });
  fs.mkdirSync(path.join(home, "layouts"));
  fs.writeFileSync(path.join(home, "mods", "tabs", "main.js"), `
    const stop = () => {};
    function render() {
      const root = layout();
      return h_flex().child(1)
        .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "x.svg")));
    }
    // anchor:
    const a = () => { return h_flex().size_full().min_w(0).px(10).pl(lightsPadding) };
  `.replace("return h_flex().child(1)", "return h_flex().size_full().min_w(0).px(10).pl(lightsPadding)"));
  fs.writeFileSync(path.join(home, "mods", "tabs", "mod.json"), "{}");
  fs.writeFileSync(path.join(home, "layouts", "main.json"), JSON.stringify({
    id: "root", type: "row", children: [
      { id: "tabs", type: "block", content: { mod: "tabs" } },
      { id: "work-body", type: "row", children: [{ id: "main", type: "block" }, { id: "panel", type: "column", children: [] }] },
    ],
  }));
  fs.writeFileSync(path.join(home, "keys.json"), JSON.stringify({ global: { "cmd-t": "tab.new" } }));
  return home;
}
const run = (home, ...args) => spawnSync(process.execPath, [installer, ...args], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
const read = (home, f) => JSON.parse(fs.readFileSync(path.join(home, f), "utf8"));

test("installs the mod, the panel, the Map button and the key; is idempotent", () => {
  const home = fakeHome();
  assert.equal(run(home).status, 0);
  assert.ok(fs.existsSync(path.join(home, "mods", "live-map", "main.js")));
  const modJson = JSON.parse(fs.readFileSync(path.join(home, "mods", "live-map", "mod.json"), "utf8"));
  assert.equal(modJson.place, "none", "the installer adds its own column, so Herdr must not dock a second copy");
  assert.match(fs.readFileSync(path.join(home, "mods", "tabs-live", "main.js"), "utf8"), /liveButton/);
  const layout = read(home, "layouts/main.json");
  const body = layout.children.find((c) => c.id === "work-body");
  assert.deepEqual(body.children.map((c) => c.id), ["main", "live-panel", "panel"]);
  assert.equal(layout.children[0].content.mod, "tabs-live");
  assert.equal(read(home, "keys.json").global["cmd-alt-m"], "layout.toggle:live-panel");
  const first = JSON.stringify(read(home, "layouts/main.json"));
  assert.equal(run(home).status, 0);
  assert.equal(JSON.stringify(read(home, "layouts/main.json")), first, "second run changes nothing");
  assert.ok(fs.existsSync(path.join(home, "layouts", "main.json.bak-live-map")), "backup of the original layout");
});

test("--remove undoes everything", () => {
  const home = fakeHome();
  run(home);
  assert.equal(run(home, "--remove").status, 0);
  assert.equal(fs.existsSync(path.join(home, "mods", "live-map")), false);
  assert.equal(fs.existsSync(path.join(home, "mods", "tabs-live")), false);
  const layout = read(home, "layouts/main.json");
  assert.equal(layout.children[0].content.mod, "tabs");
  assert.deepEqual(layout.children.find((c) => c.id === "work-body").children.map((c) => c.id), ["main", "panel"]);
  assert.equal(read(home, "keys.json").global["cmd-alt-m"], undefined);
});

test("a tab bar that changed shape is left alone (the panel still installs)", () => {
  const home = fakeHome();
  fs.writeFileSync(path.join(home, "mods", "tabs", "main.js"), "export default class {}");
  const r = run(home);
  assert.equal(r.status, 0);
  assert.equal(fs.existsSync(path.join(home, "mods", "tabs-live")), false);
  assert.equal(read(home, "layouts/main.json").children[0].content.mod, "tabs");
});
