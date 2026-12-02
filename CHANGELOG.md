# Changelog

## [0.1.0] - 2026-12-02

First public version.

- pi extension `live-map`: `system_live` tool, editor panel, local viewer (`/live`), terminal side panel (`/live side`).
- Herdr mod `live-map`: side panel that follows the focused terminal, with Focus/All views, groups, two-way arrows,
  edges from any side of a box, zoom, pan, movable boxes and per-terminal open/closed memory; `Map` button in the top bar.
- Skill `system-map`: creates and updates `.agents/system-map.md` and the decision records.

### Known limits

- The Herdr mod draws every component as a rounded box; the shape that encodes the type (database, queue…) shows only in the browser and on GitHub.
- Edges to a group are ignored; a component belongs to one group.
- The terminal panel lists components and arrows without groups or styles.
- Edge labels and group labels can be crossed by an edge.
- Remote (SSH) Herdr machines are not supported yet: the mod only polls `127.0.0.1` on the local machine.
