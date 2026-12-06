# Changelog

## [0.3.2] - 2026-12-04

- Removed the terminal widget ("Live" block under the editor); the live state is shown only in the app's Map sidebar, `/live` viewer and side panel.

## [0.3.1] - 2026-12-02

- The Herdr installer warns when the mod used to be installed as a symlink (Herdr keeps watching the old link target and may keep running old code until it is restarted once); documented in the README troubleshooting table.

## [0.3.0] - 2026-12-02

- **Cleaner initial layout.** Real layered layout with dummy nodes for long edges (they run in the gaps between boxes), crossing
  reduction, neighbour-aligned x coordinates, parents centred over children and gaps that grow where many edges pass.
  On the sample maps edges crossing boxes dropped from 20 to 0 and crossings from 28 to 6 (largest map).
- **Transparent edges.** Lines are faint by default; hovering or selecting a box lights up its connections (with labels) and
  fades the rest; hovering a line lights it up.
- Edges are drawn as smooth curves through the layout's waypoints (direct lines for boxes you moved by hand).

## [0.2.0] - 2026-12-02

- **Several maps as tabs.** Besides `.agents/system-map.md`, every `.agents/maps/*.md` is a flow / use-case map shown as its own tab
  (Herdr panel and browser viewer; `--map <id>` for the terminal panel). Ids are shared across maps; positions and zoom are per map;
  a dot marks tabs with active components; tab and view choices are remembered per folder.
- `system_live` takes `map` to switch the user's tab while the agent explains a flow.
- Protocol: `/state` adds `maps[]` and `view` (`map` and `doc` stay for older clients).
- Skill: flows and use cases (when to create one, numbered steps, shared ids, template).
- Maps that are not flowcharts show a message in the Herdr panel and render in the browser viewer.

## [0.1.0] - 2026-12-02

First public version.

- pi extension `live-map`: `system_live` tool, editor panel, local viewer (`/live`), terminal side panel (`/live side`).
- Herdr mod `live-map`: side panel that follows the focused terminal, with Focus/All views, groups, two-way arrows,
  edges from any side of a box, zoom, pan, movable boxes and per-terminal open/closed memory; `Map` button in the top bar.
- Skill `system-map`: creates and updates `.agents/system-map.md` and the decision records.

### Known limits

- The Herdr mod draws every component as a rounded box; the shape that encodes the type (database, queue…) shows only in the browser and on GitHub.
- Edges to a group are ignored; a component belongs to one group.
- The terminal panel lists components and arrows of one map without groups or styles.
- Sequence diagrams are not drawn natively in the Herdr panel (browser viewer only).
- Edge labels and group labels can be crossed by an edge.
- Remote (SSH) Herdr machines are not supported yet: the mod only polls `127.0.0.1` on the local machine.
