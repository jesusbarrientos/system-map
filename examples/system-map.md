# System map — Acme Pay

Last updated: 2026-12-02 · Source: conversation, docker-compose, deploy manifests

```mermaid
flowchart LR
  %% path: web = web/src/
  %% path: api = payments-api/services/api/
  %% path: worker = payments-api/services/worker/
  customer((Customer))
  subgraph vercel["Vercel"]
    web([Web app])
  end
  subgraph aws["AWS"]
    api[Payments API]
    worker[Reconciliation worker]
    db[(Postgres)]
    bus[[Payments queue]]
    subgraph auth["Authentication"]
      cognito[Cognito]
      s3[(S3 receipts)]
    end
  end
  subgraph third["Third parties"]
    psp>Payment gateway]
    mail>Email provider]
  end
  style vercel fill:#e5e7eb,stroke:#9ca3af
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  style auth fill:#fde68a,stroke:#f59e0b,color:#78350f
  style third fill:#ddd6fe,stroke:#a78bfa,color:#4c1d95
  customer --> web
  web -->|HTTPS sync| api
  api -->|validates token| cognito
  cognito -->|identity| api
  api -->|SQL| db
  api -.->|event async| bus
  bus -.-> worker
  worker -->|SQL| db
  worker -->|HTTPS| psp
  psp -.->|webhook async| api
  worker -->|receipts| s3
  worker -->|SMTP| mail
```

## Components

| Id | Repo | Hosted on | Type | Responsibility | Data owner | Scales by | Status |
|---|---|---|---|---|---|---|---|
| web | web | Vercel | front | Checkout and dashboard | — | CDN / edge | exists |
| api | payments-api | AWS | service | Charges and payment status | `payments`, `customers` | stateless replicas | exists |
| worker | payments-api | AWS | worker | Reconcile against the gateway | `reconciliations` | queue consumers | exists |
| bus | — | AWS | queue | Decouples charging from reconciliation | — | partitions | planned |
| db | — | AWS | database | System of record | `api`, `worker` | vertical, then read replicas | exists |

## Who orchestrates
The worker coordinates reconciliation by consuming the payments queue; the API only publishes events.

## What does not scale yet
- Both `api` and `worker` write to Postgres: a single instance is the bottleneck and a single point of failure.
