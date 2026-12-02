# Template: `.agents/system-map.md`

````markdown
# System map — <product>

Last updated: <YYYY-MM-DD> · Source: <conversation, docker-compose, deploy, code…>

```mermaid
flowchart LR
  %% path: web = web/src/
  %% path: api = payments-api/services/api/
  %% path: worker = payments-api/services/worker/
  user((User))
  subgraph aws["AWS"]
    web([Web app])
    api[Payments API]
    db[(Postgres)]
    bus[[Payments queue]]
    worker[Reconciliation worker]
  end
  psp>Payment gateway]
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  user --> web
  web -->|HTTPS sync| api
  api -->|SQL| db
  api -.->|async event| bus
  bus -.-> worker
  worker -->|SQL| db
  worker -->|HTTPS| psp
```

## Components

| Id | Repo | Hosted on | Type | Responsibility | Data owner | Scales by | Status |
|---|---|---|---|---|---|---|---|
| web | web | AWS | front | Checkout and dashboard | — | CDN / replicas | exists |
| api | payments-api | AWS | service | Charges, payment status | `payments`, `customers` | stateless replicas | exists |
| worker | payments-api | AWS | worker | Reconcile against the gateway | `reconciliations` | queue consumers | exists |
| bus | — | AWS | queue | Decouple charging and reconciliation | — | partitions | planned |

## Who orchestrates
<An explicit orchestrator, event choreography or nobody. Where the end-to-end flow lives.>

## What does not scale yet
- <Fragile point · symptom · what it would take>

## Decisions
- [0001 Queue for reconciliation](decisions/0001-reconciliation-queue.md)
````

# Template: ADR (`.agents/decisions/NNNN-title.md`)

```markdown
# NNNN — <decision in one sentence>
Date: <YYYY-MM-DD> · Status: proposed | accepted | superseded by NNNN

## Context
<What problem forced the decision; real constraints.>

## Options
| Option | Pros | Cons |
|---|---|---|
| A (chosen) | | |
| B | | |

## Decision
<What was chosen and why.>

## Cost and consequences
<What gets harder, what must be operated, when to revisit.>
```

# Template: a flow / use case (`.agents/maps/NN-name.md`)

```markdown
<!-- tab: Checkout -->
# Checkout flow

One sentence: what triggers it and what the user gets. Same component ids as the system map.

```mermaid
flowchart LR
  customer((Customer))
  web([Web app])
  api[Payments API]
  worker[Reconciliation worker]
  customer -->|1. pays| web
  web -->|2. POST /charges| api
  api -.->|3. publish ChargeCreated| worker
```

## Steps
1. …

**Failure modes:** what happens when a step fails, and what is retried.
```
