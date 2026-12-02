# Live map

A side panel that shows the system map of the coding agent you are looking at, live: boxes for components, coloured groups for where they run (a cloud, a server), curved arrows for connections, and the part the agent is editing right now pulsing orange. It follows the terminal you focus, so switching agent or space switches the map.

![Live map](preview.png)

## What you see

One card in a side column on the right (420 px wide, resizable), styled like Herdr's own Files and Changes panels: `rounded(10)`, 1 px `border`, `background` fill, text 13 px.

- **Header, 42 px**, bottom border: the title "Live map" (semibold), a chip with the project folder name (10 px, 1 px border, radius 4), then on the right "working" with a braille spinner (orange) or "idle" (11 px, dim), then two pills "Focus" and "All" (24 px high, 11 px text; the active one has a `selected` fill and a 1 px border).
- **Tabs row**, only when the project has more than one map: 36 px, 10 px side padding, bottom border, one pill per map (the same 24 px pill as above: "System" first, then each flow). A pill gets a 6 px orange dot when an active component belongs to that map.
- **Plan strip**, only when the agent published a note or plan: the note (13 px), then up to 5 plan rows 22 px high — a status glyph (▶ orange doing, ✔ green done, ✖ red blocked, ○ dim pending) and the step text; "… +N steps" for the rest. 14 px side padding, bottom border.
- **Graph area**, the rest of the card: boxes 30 units high and 76–150 wide (label length), radius 7, 1 px border, `background` fill; groups as rounded (radius 10) boxes tinted with the group's colour at about 33 % opacity, 1 px border in that colour, the group name semibold in the top-left corner. Four 24 px square buttons top right: `−` `+` `⤢` `↺`.
- **Footer**, only when a box is selected: its row of the component table (up to 4 columns) under a top border.
- With no matching pi session the card says "No pi session for this folder" with the focused folder underneath; with no map it asks the agent to create `.agents/system-map.md`.

## How it behaves

- **Statuses.** Modifying: the box gets a 33 %-orange fill, an orange border and a pulsing halo (`.loop("opacity", { from: 0.2, to: 0.9, period: 1100 })`); reading: light-blue fill and border; touched earlier in the task: stronger border; any arrow touching a modifying box turns orange and thicker. The activity is considered current for 45 s. Agent states: working (spinner) / idle.
- **Tabs.** The project's maps are the system map plus the flow / use-case maps (`.agents/maps/*.md`). Clicking a pill shows that map; the choice is remembered per project folder. When the agent asks for a map (the `view` field changes) the panel switches to it once; the user can click away. Zoom, pan and moved boxes are remembered per map. Component ids are shared across maps, so highlights and cards work in every tab; a diagram that is not a flowchart shows a short message instead of a graph.
- **Views.** Focus (default) draws the components the agent touches, the ones named in its plan's `doing` step and their direct neighbours (everything when nothing is active); All draws everything.
- **Arrows.** Smooth cubic curves from the side of a box that faces the other box (top, bottom, left, right); several arrows on one side are spread along it; long edges pass through waypoints in the gaps between boxes. **Transparent by default** (1.3 px, the dim text colour at about 24 % opacity, dashed 4/3 for async): hovering a box, or selecting it, lights up all its connections (2.4 px, accent colour, labels shown) and fades the rest to about 11 %; hovering a line (within 7 units) lights up that one. Edges touching a box being modified stay orange at about 66 %. A pair connected both ways is one line with a head at each end. Labels are shown for lit edges, and for every edge on maps of 8 boxes or fewer (dimmed).
- **Mouse.** Dragging a box moves it; dragging a group moves all its members; dragging the background pans; the scroll wheel and a trackpad pinch zoom around the pointer (0.2×–3×); `⤢` fits the view; `↺` clears moved boxes; clicking a box toggles its card. Moved boxes are remembered per project folder.
- **Following focus.** Every second the mod asks the local viewer ports for their state and picks the session whose folder equals or contains the focused terminal's cwd (the longest folder wins, a busy one first). It redraws only when something changed.
- **Memory.** The panel remembers per focused terminal whether it is open and how wide; changing space or agent restores that terminal's choice, and a terminal with no history inherits the current state.

## Built from

- Files: `mods/live-map/main.js` (the view), `graph.js` (mermaid parser, component-table parser, layered compound layout), `map.svg` (icon), `mod.json` (`place: "right"`, size 420).
- Imports: `gpui-kit` (`View`, `div`, `PathBuilder`), `gpui-base` (`h_flex`, `v_flex`), `herdr` (`exec`, `focused`, `theme`, `props`, `window`, `settings`, `run`, `layout`). Globals: `window.paint_path`, `window.viewport_size`, `localStorage`.
- Data: `exec("curl", ["-s", "--connect-timeout", "0.3", "-m", "1", "-w", "\n", …30 urls])` on `http://127.0.0.1:4777/state` … `:4806/state`, in one call per second (`cx.timer.every(1000, …)`, skipped while the window is not visible). Each answer is one JSON line: `{ project, profile, dir, busy, note, plan[{step,status,components}], focus[], touched{id:{ts,mode}}, map, doc, maps[{id,title,kind,type,source,doc}], view }`.
- Parsing: mermaid `flowchart` lines — `id[Label]`, `([ ])`, `[( )]`, `[[ ]]`, `{{ }}`, `((  ))`, `>  ]`; arrows `-->`, `-.->`, `==>`, `---` with `|label|` or inline text; `subgraph id["Label"] … end` (nestable); `style`, `classDef`, `class`, `:::class`. The first markdown table with an `Id` column feeds the card.
- Layout (Sugiyama): remove back edges (DFS), longest-path layers with sources pulled next to their successors, a dummy node per skipped layer for long edges (they become the waypoints), eight barycentre sweeps plus adjacent swaps that reduce crossings, x coordinates by iterated neighbour averaging kept in order with pool-adjacent-violators, the gap under a layer growing with the number of edges crossing it (34 + 7 per edge, up to 10); each group is laid out inside first (14 padding, 22 header) and placed as one box among its siblings. Fit scale = min(1.4, width/needed, height/needed).
- Drawing: boxes and groups are absolutely positioned `div`s (group boxes follow their members' current positions); edges are one `PathBuilder.stroke(1.4)` path per style (solid, dashed, hot solid, hot dashed) plus filled arrowheads through `window.paint_path`; group names are drawn after the edges.
- Panel memory: `layout()` is read on a timer and on render to find this mod's block and the node that carries its pixel width; the state `{hidden, px}` is stored per `focused().terminal` in `localStorage` (`panel-state`, newest 300 kept) and restored with `layout.hide` / `layout.show` / `layout.resize`.
- Programs and files: it runs `curl` against 127.0.0.1 only; it makes no other network request and reads no files outside its own folder. It writes only its own `localStorage`.
- Extras that are not part of the mod folder (in `herdr/install.mjs`): a `live-panel` column in the layout, a **Map** button in the top bar (a patched copy of the shipped `tabs` mod) and the key `cmd-alt-m`.

## Watch out

- It needs the data source: the `live-map` pi extension from this repo (`extensions/live-map`) serving the ports above. Without it the panel only says "No pi session for this folder".
- `on_size_change` reports window pixels; divide by `settings().zoom` before using the values as element sizes.
- Herdr does not hot-reload a mod that arrives through a symlink: copy the folder.
- Cache the parsed graph per diagram source (the tabs row parses every map on each render to place the dots).
- A hidden panel is not rendered, so the per-terminal memory must run on a timer as well as in `render`.
- Edges are painted above everything else by `paint_path` (they are not elements: hit-test them yourself from `on_mouse_move`), so an edge can cross a label or a group name.
- Every redraw of a mod redraws the window: notify only when the data signature changed.
- Edges to a group are ignored; a component belongs to one group; the box shape that encodes the type (database, queue…) is not drawn.
- Tested with `herdr-app` 0.1.18 and pi 1.5.2.

## Done when

- `herdr-app check mods/live-map` passes.
- With a pi session open in a folder that has `.agents/system-map.md`, focusing that session's terminal shows its map within a second; focusing another folder's terminal shows that one or the "No pi session" card.
- Asking the agent to edit a file under a `%% path:` folder makes that component's box pulse orange within a second; the plan strip shows the agent's `system_live` steps.
- `Focus` shows fewer boxes than `All` when the agent touches one component of a larger map.
- A two-way connection shows one line with two arrowheads; a `subgraph` with `style … fill:#fed7aa` shows an orange-tinted group around its members.
- Dragging a box moves it and its arrows follow; dragging the group moves all its boxes; the wheel zooms around the pointer; `⤢` restores the fit.
- With a project that has `.agents/maps/01-checkout.md`, a second pill "Checkout" appears; clicking it draws that flow, with its numbered arrow labels; asking the agent to explain the checkout (it calls `system_live` with `map: "checkout"`) switches to it by itself.
- Hovering a box lights up its connections and fades the other lines; moving the pointer onto a line lights up that line; with nothing hovered all lines are faint.
- Closing the panel on one terminal and focusing another restores that other terminal's open/closed state.
