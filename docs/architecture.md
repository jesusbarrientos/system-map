# How it fits together

```
 pi session                          Herdr app
┌──────────────────────────┐        ┌──────────────────────────────────┐
│ system-map skill         │        │ live-map mod (side panel)        │
│  writes .agents/         │        │  polls 127.0.0.1:4777–4806/state │
│  system-map.md           │        │  picks the session whose folder  │
│                          │        │  contains the focused terminal   │
│ live-map extension       │ HTTP   │  draws: groups, boxes, arrows    │
│  tool system_live        ├───────▶│  remembers open/closed per       │
│  watches read/edit/write │ (local)│  terminal                        │
│  serves /state /events   │        └──────────────────────────────────┘
└──────────────────────────┘
```

- **The map is a file** (`.agents/system-map.md`): mermaid diagram + component table. Humans and agents edit it; GitHub,
  Obsidian and VS Code render it.
- **The extension** maps every `read`/`edit`/`write` the agent does to a component through `%% path: id = folder/` comments in the
  diagram, and lets the agent publish its plan with `system_live`.
- **The Herdr mod** is native (GPUI), not a web view: Herdr mods cannot embed HTML. It lays the graph out itself
  (layered, compound for groups) and draws boxes and curves.
- **Per-terminal memory:** the panel's open/closed state and width are stored per focused terminal in the mod's own storage
  (`~/.config/herdr-app/data/live-map/store.json`).
- **The Map button** in Herdr's top bar needs a patched copy of Herdr's tab bar (`tabs-live`), because the shipped one
  hard-codes Files and Changes. `herdr/install.mjs` regenerates it from the current shipped `tabs` each time.
