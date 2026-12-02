# Refund flow

```mermaid
flowchart LR
  support((Support agent))
  web([Web app])
  subgraph aws["AWS"]
    api[Payments API]
    db[(Postgres)]
    worker[Reconciliation worker]
  end
  psp>Payment gateway]
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  support -->|1. requests refund| web
  web -->|2. POST /refunds| api
  api -->|3. check balance| db
  api -->|4. refund| psp
  psp -.->|5. webhook: refunded| worker
  worker -->|6. update ledger| db
```
