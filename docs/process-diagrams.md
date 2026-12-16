# PlotLedger — Process Diagrams

These diagrams describe the implemented local MVP, including its validation boundaries. Each block below is followed by a plain-language reading.

## 1. Lead-to-booking workflow

```mermaid
flowchart TD
    A[Enquiry] --> B{Customer match?}
    B -- Yes --> C[Review and reuse customer]
    B -- No --> D[Create customer]
    C --> E[Create and assign lead]
    D --> E
    E --> F[Record follow-ups and site visits]
    F --> G[Create quotation version]
    G --> H{Discount decision}
    H -- No approval --> I[Accept eligible version]
    H -- Manager or owner approval --> J[Record decision for exact version]
    J --> I
    H -- Above configured maximum --> X[Reject quotation]
    I --> K[Create booking draft]
    K --> L[Record received advance]
    L --> M{Required fields, approval, advance, plot available?}
    M -- No --> N[Show validation failure; draft does not reserve plot]
    M -- Yes --> O[Atomic confirmation]
    O --> P[Mark plot booked]
    O --> Q[Snapshot agent rate and commission if attributed]
    O --> R[Write audit event]
```

The draft is not a reservation. The backend performs the final checks and transaction; a successful confirmation updates the booking, plot, commission snapshot (when applicable), and audit history.

## 2. Discount approval decision

```mermaid
flowchart TD
    A[Calculate discount from pre-tax base price] --> B{Discount within configured maximum?}
    B -- No --> X[Reject]
    B -- Yes --> C{At or below manager threshold?}
    C -- Yes --> D[No approval required]
    C -- No --> E{At or below owner threshold?}
    E -- Yes --> F[Sales manager approval]
    E -- No --> G[Owner approval]
    F --> H{Decision for exact version approved?}
    G --> H
    H -- No --> I[Cannot accept or confirm]
    H -- Yes --> J[Eligible to accept]
    D --> J
```

The default hypothetical thresholds are 5%, 10%, and 15%. The application reads current settings; the diagram's bands move with valid configured thresholds. A revised price is a new version and needs a new decision.

## 3. Commission approval and payout

```mermaid
flowchart TD
    A[Confirmed booking with attributed agent] --> B[Create immutable commission snapshot]
    B --> C[Pending approval]
    C --> D{Decision}
    D -- Reject --> E[Rejected; not approved payable]
    D -- Approve --> F[Approved payable]
    F --> G[Record partial payout]
    G --> H{Payable remains?}
    H -- Yes --> G
    H -- No --> I[Paid in full]
    G --> J[Update ledger balance and audit]
    I --> J
```

The snapshot uses confirmed net booking value (excluding taxes/statutory fees) and the rate effective for that agent at confirmation. Payout entries are ledger records only; they do not transfer money.

## 4. Cancellation and commission recovery

```mermaid
flowchart TD
    A[Cancel booking with reason] --> B[Release plot if still active]
    B --> C{Commission already paid?}
    C -- No --> D[Reverse unpaid commission; no recovery due]
    C -- Yes --> E[Reverse remaining unpaid portion]
    E --> F[Create recovery due equal to paid amount]
    F --> G{How is recovery settled?}
    G -- Repayment --> H[Record repayment]
    G -- Future approved commission --> I[Offset same-agent payable]
    H --> J[Reduce recovery outstanding]
    I --> K[Reduce recovery and future approved payable once]
    J --> L[Retain linked event history]
    K --> L
```

Cancellation does not refund customer advances. If the plot has become inactive, it is not released as available. An offset cannot exceed the recovery balance or eligible payable and cannot cross agents.

## 5. Entity relationship model

```mermaid
erDiagram
    projects ||--o{ plots : contains
    customers ||--o{ leads : has
    agents o|--o{ leads : currently_assigned
    leads ||--o{ follow_ups : has
    leads ||--o{ site_visits : has
    leads ||--o{ quotations : starts
    customers ||--o{ quotations : receives
    plots ||--o{ quotations : quoted_for
    quotations ||--|{ quotation_versions : versions
    quotation_versions ||--o{ approvals : requires
    customers ||--o{ bookings : books
    plots ||--o{ bookings : reserved_on_confirmation
    quotation_versions ||--o{ bookings : accepted_version
    leads o|--o{ bookings : originates
    agents o|--o{ bookings : attributed_to
    bookings ||--o{ advance_receipts : receives
    bookings ||--o| commissions : may_accrue
    agents ||--o{ commissions : earns
    commissions ||--o{ commission_events : records
    commissions ||--o{ recovery_events : recovery_for
    commissions o|--o{ recovery_events : future_commission_for_offset
```

The Mermaid labels use friendly names; the SQLite tables include `projects`, `plots`, `customers`, `agents`, `leads`, `follow_ups`, `site_visits`, `quotations`, `quotation_versions`, `quote_version_events`, `approvals`, `bookings`, `advance_receipts`, `commissions`, `commission_events`, `recovery_events`, `business_settings`, and `audit_events`. `audit_events` is polymorphic (`entity_type` + `entity_id`) and therefore is intentionally not shown as a foreign-key relationship. A commission row exists only for a booking attributed to an agent.

## 6. Application architecture

```mermaid
flowchart LR
    U[Local operator] --> B[Browser UI<br/>HTML, CSS, vanilla JS]
    B -->|JSON and CSV over loopback| H[Python standard-library HTTP server]
    H --> S[Service layer<br/>validation and transactions]
    S --> A[Analytics and report builders]
    S --> D[(SQLite database)]
    A --> D
    D --> S
    S --> H
    H --> B
```

Only the local browser and local server are in scope. There are no external APIs, payment gateways, identity provider, or network deployment.
