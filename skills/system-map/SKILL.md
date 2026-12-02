---
name: system-map
description: Create or update the system map (`.agents/system-map.md`) in the current directory, from what has been discussed and what is visible in the code or infrastructure. Use when the user says "update the system map", "create/build/draw the map", "add this to the map", "how is this built" or "what components are there", when you enter a directory without a map before making structural changes, and after an architecture decision. Do not use for changes internal to one component or for product documentation (wiki-docs).
---

# System map

One document, in system language, that answers in a minute: **which pieces exist, what each is responsible for, how they talk, who owns each piece of data, who orchestrates, and what is missing for it to scale**. It lets the user decide without reading code.

Templates (map and ADR): `references/template.md`. Read it before creating the first one.
What the viewer can draw (coloured groups, two-way arrows, styles, paths → components, component card, Focus/All view, `system_live`): `references/capabilities.md`. Read it before changing the shape of a map or when the user asks for something visual ("group them under AWS", "paint it orange", "show that it runs on the server").

## Where it lives

`.agents/system-map.md` **in the current directory** (`cwd`), whether it is a repo or the root of several repos. At the root of several repos the map describes **the whole system** (not a list of arrows between repos): each component says which repo it belongs to. Decisions go in `.agents/decisions/NNNN-title.md`. There is no other valid location (nothing under `docs/architecture/`).

## When the user asks to update the map

1. **Read** `.agents/system-map.md` in the current directory if it exists. If it does not exist but a parent folder has one, ask whether this directory's map should be a different one.
2. **Gather context**, in this order of authority:
   - what the user said in the conversation (components, decisions, planned things, retired things);
   - verifiable evidence: `docker-compose`, deploy manifests, entrypoints, `.env.example`, queues, HTTP clients, READMEs of child repos.
   If the conversation and the code disagree, do not pick one: mark it `?` and ask.
3. **Update, do not rewrite.** Keep what is current; add what is new; change what was modified; mark what was removed (`retired`) instead of deleting it until confirmed. Update the date and the "Source" line (`conversation`, plus the files you checked).
4. **Decisions** that came up in the conversation → an ADR in `.agents/decisions/` (template).
5. **Answer in short text:** "Added X, changed Y, retired Z; still `?`: …" and ask about the `?`. You do not need permission to write the file. Do not commit unless asked (the root may not be a repo).

## Form rules

- **One node = one deployable component or one with its own owner** (front, API, worker, orchestrator, database, queue, external service). Not files, classes or folders.
- **Every arrow states protocol and whether it is sync or async** (`-->|HTTP sync|`, `-.->|async event|`). Unlabeled is a gap.
- **Shape = type:** `[ ]` service, `([ ])` front, `[( )]` database, `{{ }}` orchestrator, `[[ ]]` queue/bus, `>[ ]` external.
- **Data owner:** each database or table has exactly one writing component; if two write, it is a finding.
- **Stable lowercase ids, unique across the whole map** (`crm-api`, `crm-worker`). `live-map` highlights by them.
- **Paths → components** with `%% path: <id> = <path/>` inside the mermaid block, relative to the map's directory (at a root with several repos: `%% path: crm-api = crm-api/src/`). That is how `live-map` knows which component each edit touches.
- **Several repos:** a `Repo` column in the table and, if it helps, one `subgraph` per repo.
- **Where things live (groups):** when components share a host (a server, a cloud, a network, the developer's laptop), group them with `subgraph id["Label"] … end` (nestable) and colour them with `style id fill:#fed7aa,stroke:#fb923c,color:#7c2d12` (light background; without `style`, `live-map` picks one from the name: AWS orange, GCP blue, server purple, third parties grey). One `subgraph` per real host, not per repo folder; third-party SaaS go in their own "Third parties" group. A component belongs to one group. Arrows point at components, not at the group.
- **Exists vs. planned:** dashed nodes or a `planned` status in the table.
- **Size:** ≤ 15 nodes (≤ 25 with several repos grouped in `subgraph`s). If it goes over, group or split.
- **No planning codes** (E3, R1…) in code repos.
- In conversation, summarize the map as a list of components and arrows; Mermaid does not render in the terminal (view it with `/live`, GitHub or Obsidian).

## Gotchas

- The conversation asserts things the code does not have yet: record them as `planned`, not `exists`.
- Do not invent databases or queues you cannot see and were not told about: mark them `?`.
- The temptation is to draw folders as components: ask "is this deployed or does it fail on its own?".
- An outdated map is worse than none: if a change alters an arrow, the map is updated in the same turn.
