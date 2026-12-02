// Finds the maps of a project: the system map plus any flow / use-case maps.
//
//   .agents/system-map.md          the system (tab "System")
//   .agents/maps/*.md              one flow or use case each (one tab per file, ordered by file name)
//
// Each file holds a mermaid diagram (the first ```mermaid block) and whatever markdown the author wants around it.
// Tab label: `<!-- tab: Name -->` anywhere in the file, else the first `# ` heading, else the file name.
// A file name may start with `NN-` to order the tabs; the prefix is not part of the id or the label.
import fs from "node:fs";
import path from "node:path";

export const SYSTEM_FILE = path.join(".agents", "system-map.md");
export const MAPS_DIR = path.join(".agents", "maps");

const humanize = (s) => s.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function parseMapFile(file, kind) {
  let doc;
  try { doc = fs.readFileSync(file, "utf8"); } catch { return null; }
  const m = /```mermaid\s*\n([\s\S]*?)```/.exec(doc);
  if (!m) return null;
  const source = m[1];
  const base = path.basename(file, ".md");
  const slug = base.replace(/^\d+[-_]/, "");
  const tab = /<!--\s*tab:\s*(.+?)\s*-->/.exec(doc)?.[1];
  const h1 = /^#\s+(.+)$/m.exec(doc)?.[1]?.trim();
  const first = source.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("%%")) ?? "";
  return {
    id: kind === "system" ? "system" : slug,
    title: kind === "system" ? "System" : tab || h1 || humanize(slug),
    kind,
    type: /^(flowchart|graph)\b/i.test(first) ? "flowchart" : (first.split(/\s+/)[0] || "unknown"),
    source,
    doc,
  };
}

export function pathsOf(maps) {
  const seen = new Map();
  for (const mp of maps) {
    for (const x of mp.source.matchAll(/^\s*%%\s*path:\s*([\w.-]+)\s*=\s*(\S+)/gm)) {
      seen.set(x[1] + "=" + x[2], { id: x[1], prefix: x[2].replace(/^\.?\//, "") });
    }
  }
  return [...seen.values()];
}

// Walks up from `cwd` (6 levels) to the first folder that has a system map or a maps folder.
export function findMaps(cwd) {
  let dir = cwd;
  for (let i = 0; i < 6; i++) {
    const system = path.join(dir, SYSTEM_FILE);
    const folder = path.join(dir, MAPS_DIR);
    if (fs.existsSync(system) || fs.existsSync(folder)) {
      const maps = [];
      const sys = fs.existsSync(system) ? parseMapFile(system, "system") : null;
      if (sys) maps.push(sys);
      let files = [];
      try { files = fs.readdirSync(folder).filter((f) => f.endsWith(".md")).sort(); } catch { /* no maps folder */ }
      const ids = new Set(maps.map((x) => x.id));
      for (const f of files) {
        const mp = parseMapFile(path.join(folder, f), "flow");
        if (!mp) continue;
        let id = mp.id, n = 2;
        while (ids.has(id)) id = `${mp.id}-${n++}`;
        ids.add(id);
        maps.push({ ...mp, id });
      }
      if (maps.length) return { root: dir, maps, paths: pathsOf(maps) };
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}
