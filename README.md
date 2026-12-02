# system-map

**See what your coding agents are doing at system level — components, hosts and connections — instead of file names.**

You stopped reviewing code, but you still decide how the system is built: which services exist, how they talk, what
runs where, who owns the data. This package gives your agents a shared, living **system map** and a live view of
which part of it they are touching right now.

<p align="center"><img src="preview.png" alt="Live map: groups for Vercel, AWS and third parties, with the components the agent is editing highlighted" width="420"></p>

It has three parts that work together (and each one is useful alone):

| Part | What it does | For |
|---|---|---|
| **`system-map` skill** | Creates and updates `.agents/system-map.md` — a Mermaid diagram plus a component table — from the conversation and the code, and records decisions. Triggered by "update the system map". | any agent that reads skills |
| **`live-map` pi extension** | The agent publishes its plan with a `system_live` tool; every read/edit is mapped to a component; a local viewer (`/live`) and a terminal panel (`/live side`) show it. | [pi](https://pi.dev) |
| **`live-map` Herdr mod** | A native side panel in the [Herdr](https://herdr.dev) app that **follows the agent you focus**: groups, zoom, movable boxes, a **Map** button in the top bar. | Herdr |

## What the map can express

```mermaid
flowchart LR
  %% path: api = payments-api/services/api/
  subgraph aws["AWS"]
    api[Payments API]
    db[(Postgres)]
    subgraph auth["Authentication"]
      cognito[Cognito]
    end
  end
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  web([Web app]) -->|HTTPS sync| api
  api -->|SQL| db
  api -->|validates token| cognito
  cognito -->|identity| api
  api -.->|webhook async| psp>Payment gateway]
```

- **Groups** (`subgraph`, nestable) with a label and a background colour: *this runs on AWS, that on my server.*
- **Two-way connections** drawn as one line with two arrowheads; dashed lines for async; labels for protocols.
- **Paths → components** (`%% path:`) so the agent's edits light up the right box.
- A **component table** whose rows open as a card when you click a box.
- **Several maps as tabs:** the system map plus one map per **flow or use case** (`.agents/maps/01-checkout.md`, …), all sharing the same component ids. The agent can open the right tab while it explains a flow.

Everything the viewer understands is in [skills/system-map/references/capabilities.md](skills/system-map/references/capabilities.md).
A full example is in [examples/system-map.md](examples/system-map.md), with two flows in [examples/maps/](examples/maps/).

## Install

### 1. The pi package (skill + extension)

```bash
pi install git:github.com/jesusbarrientos/system-map
```

Then `/reload` in pi. That gives you the skill, the `system_live` tool and the `/live` command. Try it: ask the agent
*"update the system map"* in a project, then run `/live` (browser) or `/live side` (terminal panel).

Requires pi ≥ 1.5. The extension has no runtime dependencies. Optional: set `LIVE_MAP_LABEL` to show a text (for example
your profile name) next to the project name in the viewers.

### 2. The Herdr panel (optional)

**From the Herdr gallery** — ask your agent inside Herdr:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/jesusbarrientos/system-map
```

That adds the panel, docked on the right. For the full setup (a **Map** button in the top bar, `cmd-alt-m`, and a panel
column in your layout) use the installer instead:

```bash
git clone https://github.com/jesusbarrientos/system-map && cd system-map
node herdr/install.mjs
```

This copies the mod into `~/.config/herdr-app/mods/`, adds a **Map** side panel next to Files/Changes in your layout, a
**Map** button in the top bar and the key `cmd-alt-m`. Backups of your layout and keys are written next to them
(`*.bak-live-map`). Re-run it after pulling an update, or after updating Herdr (it re-patches the tab bar).

```bash
node herdr/install.mjs --remove     # undo everything
node herdr/install.mjs --layout win98   # install into another layout (default: main)
```

Tested with `herdr-app` 0.1.18. Mods are community code that runs next to your agents; this one reads only what the pi
extension serves on `127.0.0.1`, runs `curl` against those local URLs, and never writes outside its own folder, your layout
and `keys.json`.

### 3. Always-on agent instructions (recommended)

[docs/agent-instructions.md](docs/agent-instructions.md) has a short block to paste into your `AGENTS.md`: report in
system language, stop before architecture decisions, publish the plan with `system_live`.

## Using it

**In Herdr.** The panel shows the map of the folder of the terminal you have focused (it finds the pi session whose
folder contains that terminal's cwd), so switching agent or space switches the map. It remembers per terminal whether it
is open and how wide. Toggle it with **Map** or `cmd-alt-m`.

- **Tabs** — *System* plus a tab per flow (`.agents/maps/*.md`); a dot marks the tabs where the agent is working; the agent can switch the tab for you.
- **Focus / All** — Focus draws what the agent touches plus its neighbours; All draws everything.
- **Lines are faint** until you point at something: hover a box (or click it) to light up its connections, hover a line to follow it.
- **Orange pulsing** = being modified · **blue** = being read · stronger border = touched in this task.
- **Drag a box** to move it (remembered per folder); drag a **group** to move all its members; drag the **background** to pan;
  **scroll or pinch** to zoom at the pointer; `⤢` fits the view, `↺` resets moved boxes.
- Click a box for its card (the row of your component table).

**In the browser** (`/live`) you get the standard Mermaid render with the active components highlighted. **In the terminal**
(`/live side`, or `node extensions/live-map/watch.mjs [--map <id>]` in a split) you get the plan, the components with their arrows and
the activity — no browser needed. `/live off` stops the viewer.

## How it works

See [docs/architecture.md](docs/architecture.md). In short: the extension serves JSON on `127.0.0.1:4777–4806`
([docs/protocol.md](docs/protocol.md)); the Herdr mod polls it, picks the right session and draws the graph natively
(Herdr mods cannot embed HTML, so layout and drawing are implemented in the mod). Rebuild notes for the mod are in
[RECIPE.md](RECIPE.md).

## Privacy and safety

The viewer server binds to `127.0.0.1` only and stops with the pi session. It exposes plan text, component ids, activity
lines, the map file and the project folder path — never commands, file names or file contents.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Panel says *No pi session for this folder* | pi must be running with the extension loaded (`/reload`), in the folder (or a parent of the folder) of the focused terminal. |
| *This folder has no .agents/system-map.md* | Ask the agent: "update the system map". |
| The panel keeps running an old version after updating | If the mod was first installed as a symlink, Herdr keeps watching the old link target (the app reports `reloading … does not exist` in `herdr-app status`). Quit and reopen Herdr once — your terminals keep running — and update with `node herdr/install.mjs` afterwards. |
| Edits to the mod do not show | Herdr does not hot-reload a mod through a symlink: re-run `node herdr/install.mjs` (it copies). |
| Map button missing after a Herdr update | Re-run `node herdr/install.mjs` to patch the new tab bar; if Herdr changed its shape the installer says so and the panel still works with `cmd-alt-m`. |
| Browser viewer is blank | It loads Mermaid from a CDN: needs internet. The Herdr panel does not. |

## Develop

```bash
npm test        # parser, layout and installer tests (Node ≥ 20, no dependencies)
```

Layout of the repo:

```
extensions/live-map/   pi extension (system_live tool, local viewer, terminal panel)
skills/system-map/     the skill and its references
mods/live-map/         the Herdr mod (main.js UI, graph.js parser + layout) — the gallery mod
RECIPE.md preview.png  what herdr.dev lists for the mod
herdr/install.mjs      installer for the Herdr app
docs/  examples/  test/
```

Contributions welcome: the biggest gaps are listed in [CHANGELOG.md](CHANGELOG.md) under *Known limits*.

## License

MIT — see [LICENSE](LICENSE).
