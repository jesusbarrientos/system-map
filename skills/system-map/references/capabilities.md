# What the map understands and what the viewer does

Reference for everything `.agents/system-map.md` can express and how the viewers show it. Read it before drawing a new map or changing the shape of one. Anything not listed here is ignored by the viewer.

## Where it is shown

| Viewer | How to open it | What it supports |
|---|---|---|
| Herdr app panel | **Map** button (top bar), `cmd-alt-m`; installed with `node herdr/install.mjs` | everything in this document, live, following the focused terminal |
| Browser | `/live` in pi | standard mermaid rendering, highlighted components |
| Terminal panel | `/live side` or `node …/live-map/watch.mjs` | list of components and arrows (no groups or styles) |
| GitHub / Obsidian / VS Code | open the file | standard mermaid |

## Syntax read by the Herdr panel

**Components**
- `id[Label]`, `id([Front])`, `id[(Database)]`, `id[[Queue]]`, `id{{Orchestrator}}`, `id((Actor))`, `id>External]`. The shape tells the type (see `SKILL.md`); the Herdr panel draws every one as a box, the shape is visible in the browser and on GitHub.
- `<br/>` in a label becomes a space. Long labels are cut with `…` in the box (the full name is in the card).
- Ids without spaces, `[A-Za-z_][\w-]*`, unique across the whole map.
- Own colour: `style id fill:#fef3c7,stroke:#f59e0b,color:#78350f`, or `classDef name fill:…` + `class id1,id2 name` (or `id:::name`). The "editing" (orange) and "reading" (blue) colours win while the component is active.

**Arrows**
- `A --> B` solid · `A -.-> B` dashed (async) · `A ==> B` thick (drawn solid) · `A --- B` no head (drawn as an arrow).
- Label: `A -->|HTTP sync| B`, or inline `A -- HTTP sync --> B` / `A -. async event .-> B`.
- Chains: `A --> B --> C`.
- **Two-way:** declare `A --> B` and `B --> A`; **one** line is drawn with a head at both ends and the labels are joined with ` · `. Two identical arrows merge into one.
- Arrows leave and enter the side of the box that faces the other box (top, bottom, left, right) and are spread when several share a side. You cannot (and need not) choose the side.
- An arrow to a group is ignored: always point at a component.

**Groups (where things live)**
- `subgraph id["Label"] … end`, nestable (a VPC inside AWS). A component belongs to one group (the first where it appears).
- Colour: `style id fill:#fed7aa,stroke:#fb923c,color:#7c2d12` (or `classDef` + `class`). The background blends with the theme; use light tones.
- Without `style`, the viewer picks by name: AWS/Amazon orange · GCP/Google blue · Azure light blue · Cloudflare yellow · Vercel/Netlify/Render/Fly grey · srv/server/VPS/Dokploy/Docker/K8s/cluster/home purple · Mac/laptop/local/dev green · third parties/external/SaaS grey · anything else neutral grey.
- One group per real host (server, cloud, network, laptop), not per repo folder. Third-party SaaS go together in "Third parties".

**Paths → components** (to highlight what the agent edits, live)
- `%% path: <id> = <path/>` inside the mermaid block, relative to the map's directory; several lines may point at the same id. The longest path wins.

**Ignored:** `direction`, `linkStyle`, `click`, `%%` (except `path:`), arrows to groups. The layout is always top-to-bottom by layers; line order barely matters and `LR`/`TD` changes nothing in the panel.

## Component table (the card)

- The **first markdown table with an `Id` column** feeds the card: clicking a box shows the other columns of its row (up to 4, skipping empty ones and `—`).
- Keep `Id` equal to the diagram id. Recommended columns: `Id | Repo | Hosted on | Type | Responsibility | Data owner | Scales by | Status`.

## What the viewer does with the map

- **Focus view** (default): draws the components the agent touches (edits or reads through `%% path:`, the `focus` of `system_live`, and the plan's `doing` steps) plus their direct neighbours. With no activity it draws everything. **All** draws the whole system.
- **Activity colours:** pulsing orange = editing · blue = reading · stronger border = touched in this task (45 s memory). Arrows touching an active component turn orange.
- **Interaction:** dragging a box moves it (remembered per folder); dragging a group moves all its members; dragging the background moves the map; wheel/pinch zooms at the pointer; `⤢` fits the view, `↺` resets the layout.
- **Panel:** remembers per terminal whether it is open and how wide; follows the focused terminal and finds the pi session whose folder contains its cwd (so open pi in the folder where the map lives).
- With no `.agents/system-map.md` in that folder or its parents, the panel asks for it to be created.

## The `system_live` tool (the agent publishes what it does)

- `plan`: steps `{ step, status: pending|doing|done|blocked, components?: [ids] }`, in component language, never file language.
- `focus`: ids you are modifying now. `note`: one sentence about what you are doing and why.
- Use **the map's ids**. Publish the plan when starting a multi-step task and update it when the step changes.

## Size and legibility

- ≤ 15 nodes (≤ 25 when grouped). If there are more, group by host or split into one map per folder.
- Short labels (≤ 24 characters); detail goes in the table.
- If a crossing of arrows is in the way, do not fix it with line order: the user can move the boxes.

## Full example

```mermaid
flowchart LR
  %% path: web = web/src/
  %% path: api = payments-api/services/api/
  user((User))
  subgraph aws["AWS"]
    web([Web app])
    api[Payments API]
    db[(Postgres)]
    subgraph auth["Authentication"]
      cognito[Cognito]
    end
  end
  psp>Payment gateway]
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  style auth fill:#fde68a,stroke:#f59e0b
  user --> web
  web -->|HTTPS sync| api
  api -->|SQL| db
  api -->|validates token| cognito
  cognito -->|identity| api
  api -.->|async webhook| psp
  psp -.-> api
```

`api` and `cognito` are declared both ways: the viewer joins them into **one** line with two heads and the label `validates token · identity`.
