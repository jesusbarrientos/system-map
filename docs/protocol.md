# Viewer protocol

The `live-map` pi extension serves the state of one pi session over HTTP on `127.0.0.1` (never on the network). Every
pi session takes the first free port from **4777 to 4806**. The Herdr mod, the terminal panel and the browser viewer are
just clients of this protocol, so you can write your own.

## `GET /state`

One JSON snapshot:

```json
{
  "project": "payments-api",
  "profile": "",
  "cwd": "payments-api",
  "dir": "/Users/me/dev/payments-api",
  "busy": true,
  "note": "Confirm payments asynchronously",
  "plan": [{ "step": "API publishes an event", "status": "doing", "components": ["api", "bus"] }],
  "focus": ["api"],
  "touched": { "api": { "ts": 1796211868522, "mode": "edit", "count": 2 } },
  "log": ["10:14:02 Editing component \"api\""],
  "map": "flowchart LR\n  …",
  "doc": "# System map …",
  "maps": [
    { "id": "system", "title": "System", "kind": "system", "type": "flowchart", "source": "flowchart LR\n  …", "doc": "# System map …" },
    { "id": "checkout", "title": "Checkout", "kind": "flow", "type": "flowchart", "source": "flowchart LR\n  …", "doc": "<!-- tab: Checkout -->\n# Checkout flow …" }
  ],
  "view": "checkout"
}
```

| Field | Meaning |
|---|---|
| `dir` | Absolute folder pi was started in. Clients match a focused terminal's cwd against it (longest prefix wins). |
| `busy` | The agent is working. |
| `note`, `plan`, `focus` | What the agent published with the `system_live` tool. `status` is `pending`, `doing`, `done` or `blocked`. |
| `touched` | Components whose paths (`%% path:` lines) the agent read (`mode: "read"`) or edited (`"edit"`) in this task, with a timestamp in ms. |
| `log` | Last 40 activity lines (component names only). |
| `map` | The mermaid source of `.agents/system-map.md`, or `null` (kept for older clients). |
| `doc` | The whole markdown file of the system map (clients read the component table from it), or `null`. |
| `maps` | Every map of the project: the system map first, then the files of `.agents/maps/` by file name. `type` is the diagram type of the first mermaid block (`flowchart`, `sequenceDiagram`…). Empty when the project has none. |
| `view` | The `id` of the map the agent asked to show with `system_live`'s `map` argument (empty when it did not). Clients switch to it when the value changes. |

## `GET /events`

Server-sent events: the same JSON as `/state` in each `data:` line, sent on connect and on every change.

## `GET /`

A self-contained browser viewer (Mermaid is loaded from a CDN).

## What is exposed

Plan text, component ids, activity lines, the map file and the project folder path — to local processes only. Commands,
file names and file contents are never sent. Stop the server with `/live off` or by ending the session; it also stops by
itself when pi exits.
