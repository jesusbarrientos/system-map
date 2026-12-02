# Recipe: Live map (Herdr mod)

A plain-English brief for rebuilding this mod from scratch (Herdr's gallery asks for one). The full source is in
`herdr/mods/live-map/`.

**What it is.** A side panel for the Herdr app that shows the system map of the coding agent you are looking at, live.

**Data.** Every second, `exec("curl", …)` the URLs `http://127.0.0.1:4777/state` … `:4806/state` in one call. Each answer
is a JSON snapshot of a pi session (see `docs/protocol.md`). Pick the session whose `dir` equals or is a parent of
`focused().cwd` (longest `dir` wins, a busy one first). Redraw only when the data changed.

**Drawing.**
1. Parse the mermaid text in `map` (nodes, `-->`, `-.->`, labels, `subgraph … end`, `style`, `classDef`).
2. Lay it out top to bottom in layers; lay each `subgraph` out inside first and place it as one box (compound layout).
3. Draw boxes as absolutely positioned `div`s, groups as tinted rounded boxes around their members, and edges with one
   `PathBuilder` path per style via `window.paint_path` (curves leave the box side that faces the other box; two-way pairs
   get one line with two heads).
4. Colour by activity: modifying = orange with a pulsing halo (`.loop("opacity", …)`), reading = blue.
5. Views: Focus (touched components + neighbours) and All.

**Interaction.** Drag a box (or a group, which moves its members) with `on_mouse_down`/`on_mouse_move`/`on_window_mouse_up`;
drag the background to pan; scroll and pinch (`on_scroll_wheel`, `on_pinch`) zoom around the pointer; fit and reset buttons.
Positions are saved per folder in `localStorage`. Divide window-pixel measurements by `settings().zoom`.

**Panel memory.** On a timer (a hidden panel is not rendered) and on render: read `layout()` for the node `live-panel`, key
the state `{hidden, px}` by `focused().terminal`; when the key changes, restore with `layout.show`/`layout.hide` and
`layout.resize`; otherwise record changes.

**Look.** Same card as Herdr's own panels: `rounded(10)`, 1 px border, `bg(theme().background)`, 42 px header with a bold title,
a chip and pills; rows with 1 px dividers.

**Install.** `herdr/install.mjs` copies the mod (Herdr does not hot-reload a mod through a symlink), adds a column
`live-panel` to the layout, patches a copy of the shipped tab bar with a **Map** button, and adds the key `cmd-alt-m`.
