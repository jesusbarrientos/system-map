# Recommended agent instructions

Paste this into your agent's always-on instructions (`AGENTS.md`, `CLAUDE.md`, a pi `AGENTS.md`…). It makes the agent report in
system language, stop before architecture decisions, and publish its plan to the live map. The `system-map` skill and the
`live-map` extension work without it, but the agent will use them less consistently.

---

# Report in system language

The user **no longer reviews code**: they decide at system level (components, responsibilities, communication, data, fronts, orchestration). Never open or close a report with file names ("I modified `foo.ts`"); a file is only useful together with which component it is and what it does.

## When you finish a change, report like this

```
Component: <name> (<its responsibility in the system>)
What changed: <new behavior, not files>
Communication: <A → B (protocol, sync/async) → C>   # only if changed or relevant
Data: <which database/queue/cache it touches and who owns it>  # only if applicable
Decision: <what was chosen and why; the cost of the choice>  # only if there was one
Risk / debt: <what stays fragile or pending>
Files: <one line at the end, optional>
```

If the repo has `.agents/system-map.md`, use **its** component names. If the structure changed (new component, new arrow, different data owner), update the map in the same change (skill `system-map`).

## Stop before deciding architecture

If the task **adds or changes** any of the following, do not decide silently: present 2–3 options with their trade-off (demo vs. scalable, operating cost, what breaks if it fails) and wait for the user's decision:

- a database, or a schema change that affects other components · queue/event bus · cache
- a new service, worker or front · an orchestrator / flow between components
- authentication/authorization · a third-party integration · sync ↔ async communication
- a component that starts sharing data with another one

Local work (renaming, internal refactor, a contained bug) does not need to ask. If you are unsure whether it is structural, it is structural.

## Show what you are doing live

On multi-step tasks, publish your plan with the `system_live` tool (steps in component language, not file language) when you start, and update it when the step changes. The `live-map` extension shows it in the terminal panel and in `/live` (diagram in the browser with the components highlighted).
