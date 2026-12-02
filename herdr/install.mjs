#!/usr/bin/env node
// Installs the live-map into the Herdr app:
//   1. copies the mod (Herdr does not hot-reload a mod through a symlink),
//   2. adds the side panel (column `live-panel`) to the layout, next to Files/Changes,
//   3. makes a patched copy of the shipped tab bar (`tabs-live`) with a "Map" button beside Files and Changes,
//   4. adds the key cmd-alt-m to hide/show the panel (only if free).
// Idempotent. Run it again after editing the mod or after a Herdr update (it re-patches the tab bar).
// `--remove` undoes everything. Backups: *.bak-live-map
//   node herdr/install.mjs [--remove] [--layout main]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const home = process.env.HERDR_APP_HOME || path.join(os.homedir(), '.config', 'herdr-app');
const remove = process.argv.includes('--remove');
const layoutName = process.argv.includes('--layout') ? process.argv[process.argv.indexOf('--layout') + 1] : 'main';
const mods = path.join(home, 'mods');
const ID = 'live-map';
const layoutFile = path.join(home, 'layouts', `${layoutName}.json`);

if (!fs.existsSync(home)) { console.error(`Herdr app home not found: ${home}`); process.exit(1); }
const backup = (file) => { const b = `${file}.bak-live-map`; if (fs.existsSync(file) && !fs.existsSync(b)) fs.copyFileSync(file, b); };

// 1) the mod
let wasLink = false;
try { wasLink = fs.lstatSync(path.join(mods, ID)).isSymbolicLink(); } catch { /* not there yet */ }
fs.rmSync(path.join(mods, ID), { recursive: true, force: true });
if (!remove) {
  const src = path.join(here, '..', 'mods', ID);
  fs.mkdirSync(mods, { recursive: true });
  fs.cpSync(src, path.join(mods, ID), { recursive: true });
  // The repo's mod.json docks the panel on the right by itself (the herdr.dev way). Here the installer adds its own
  // `live-panel` column to the layout, so keep Herdr from docking a second copy and add a command-palette entry.
  fs.writeFileSync(path.join(mods, ID, 'mod.json'), JSON.stringify({
    place: 'none', title: 'Live map',
    palette: [{ title: 'Toggle live map panel', command: 'layout.toggle', args: { id: 'live-panel' }, words: 'agent system map architecture' }],
  }) + '\n');
}

// 3) the tab bar with a Map button (a patched copy of the shipped `tabs`)
const tabsLive = path.join(mods, 'tabs-live');
let tabsPatched = false;
fs.rmSync(tabsLive, { recursive: true, force: true });
if (!remove) {
  const src = path.join(mods, 'tabs');
  const main = fs.readFileSync(path.join(src, 'main.js'), 'utf8');
  const anchorA = 'return h_flex().size_full().min_w(0).px(10).pl(lightsPadding)';
  const anchorB = '.when(enabled.includes("files"),';
  if (main.includes(anchorA) && main.includes(anchorB)) {
    const button = `const liveNode = find(root, "live-panel"), liveOn = Boolean(liveNode && !liveNode.hidden);
    const liveButton = () => h_flex().id("panel-live-map").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
      .text_size(12).bg(liveOn ? t.selected : t.chrome).text_color(liveOn ? t.foreground : t.muted)
      .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
      .on_click(() => run("layout.toggle", { id: "live-panel" })).child(svg("mods/tabs-live/map.svg").size(14)).child("Map");
    `;
    const patched = main.replace(anchorA, button + anchorA).replace(anchorB, '.when(Boolean(find(root, "live-panel")), el => el.child(liveButton()))\n      ' + anchorB);
    fs.mkdirSync(tabsLive, { recursive: true });
    for (const f of fs.readdirSync(src)) if (f !== 'main.js' && f !== 'mod.json') fs.cpSync(path.join(src, f), path.join(tabsLive, f), { recursive: true });
    fs.writeFileSync(path.join(tabsLive, 'main.js'), patched);
    fs.writeFileSync(path.join(tabsLive, 'mod.json'), JSON.stringify({ place: 'none', title: 'Tabs (with live map)' }) + '\n');
    fs.copyFileSync(path.join(here, '..', 'mods', ID, 'map.svg'), path.join(tabsLive, 'map.svg'));
    tabsPatched = true;
  } else {
    console.warn('! The shipped tab bar changed shape: no Map button added (the panel still works with cmd-alt-m).');
  }
}

// 2) the layout
const layout = JSON.parse(fs.readFileSync(layoutFile, 'utf8'));
const before = JSON.stringify(layout);
const find = (n, id) => (n.id === id ? n : (n.children || []).map((c) => find(c, id)).find(Boolean));
const strip = (n) => {
  if (n.floating) { n.floating = n.floating.filter((f) => f.id !== ID); if (!n.floating.length) delete n.floating; }
  if (n.children) { n.children = n.children.filter((c) => c.id !== 'live-panel'); n.children.forEach(strip); }
};
strip(layout);
const tabsBlock = find(layout, 'tabs');
if (tabsBlock?.content?.mod === 'tabs-live' || tabsBlock?.content?.mod === 'tabs') tabsBlock.content.mod = tabsPatched ? 'tabs-live' : 'tabs';
if (!remove) {
  const row = find(layout, 'work-body') || layout;
  const at = (row.children || []).findIndex((c) => c.id === 'panel');
  (row.children ||= []).splice(at < 0 ? row.children.length : at, 0, {
    id: 'live-panel', type: 'column', size: { px: 420 }, min: 280, max: 800,
    children: [{ id: 'live-body', type: 'block', content: { mod: ID } }],
  });
}
if (JSON.stringify(layout) !== before) { backup(layoutFile); fs.writeFileSync(layoutFile, JSON.stringify(layout, null, 2) + '\n'); }

// 4) the key
const keysFile = path.join(home, 'keys.json');
try {
  const keys = JSON.parse(fs.readFileSync(keysFile, 'utf8'));
  const g = (keys.global ||= {});
  const KEY = 'cmd-alt-m';
  const kb = JSON.stringify(keys);
  if (remove) { if (g[KEY] === 'layout.toggle:live-panel') delete g[KEY]; }
  else if (!g[KEY]) g[KEY] = 'layout.toggle:live-panel';
  if (JSON.stringify(keys) !== kb) { backup(keysFile); fs.writeFileSync(keysFile, JSON.stringify(keys, null, 2) + '\n'); }
} catch { /* no keys.json: skip */ }

if (wasLink) console.warn('! The mod used to be a symlink: Herdr keeps watching the old link target and may keep running the old code. Quit and reopen Herdr once (your terminals keep running).');
console.log(remove ? 'live-map removed from Herdr'
  : `live-map installed (layout "${layoutName}"): side panel${tabsPatched ? ', Map button in the top bar' : ''}, toggle cmd-alt-m.`);
