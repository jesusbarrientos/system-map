<!-- tab: Checkout -->
# Checkout flow

How a payment goes from the customer's click to a reconciled charge. Same component ids as the system map.

```mermaid
flowchart LR
  customer((Customer))
  web([Web app])
  subgraph aws["AWS"]
    api[Payments API]
    bus[[Payments queue]]
    worker[Reconciliation worker]
    db[(Postgres)]
  end
  psp>Payment gateway]
  style aws fill:#fed7aa,stroke:#fb923c,color:#7c2d12
  customer -->|1. pays| web
  web -->|2. POST /charges| api
  api -->|3. store pending charge| db
  api -.->|4. publish ChargeCreated| bus
  bus -.->|5. consume| worker
  worker -->|6. charge card| psp
  psp -.->|7. webhook: paid| api
  api -->|8. mark paid| db
```

## Steps
1. The customer pays in the web app.
2. The web app calls the API (`POST /charges`).
3. The API stores the charge as pending.
4. The API publishes `ChargeCreated` to the queue; it does not wait for the gateway.
5. The worker consumes the event.
6. The worker asks the payment gateway to charge the card.
7. The gateway calls the API back with a webhook.
8. The API marks the charge as paid.

**Failure modes:** the worker is idempotent per charge id; a webhook that arrives twice is ignored.
