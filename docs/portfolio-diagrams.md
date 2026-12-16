# PlotLedger — Portfolio Diagrams

These lightweight diagrams describe the existing Phase 3E MVP. They supplement (and do not replace) the written requirements and rules. Policy thresholds and records are hypothetical; no production controls are implied.

## Documentation coverage

| BA artifact | Status | Reference |
|---|---|---|
| Business Requirements Document (BRD) | Present | [BRD](./BRD.md) |
| Software Requirements Specification (SRS) | Present | [SRS](./SRS.md) |
| Business rules and decision tables | Present | [Processes and rules](./processes-and-rules.md) |
| UML use case diagram | Added here | See below |
| Sequence diagram | Added here | See below |
| BPMN-style process diagram | Added here | See below |
| Low-fidelity wireframes | Added here | See below |
| ER diagram and data dictionary | Present | [Process diagrams](./process-diagrams.md#5-entity-relationship-model) and [Data model and KPIs](./data-and-kpis.md) |
| Requirements Traceability Matrix (RTM) | Present | [Requirements traceability](./requirements-traceability.md) |

<a id="uml-use-case"></a>
## UML use case diagram

The actors and oval-shaped use cases use UML use-case notation in a GitHub-renderable Mermaid flowchart. Actors are workflow roles only; the app does not authenticate or authorize them.

```mermaid
flowchart LR
    Sales((Sales executive)):::actor
    Manager((Sales manager)):::actor
    Finance((Finance operator)):::actor
    Owner((Promoter owner)):::actor
    Operator((Local operator)):::actor

    subgraph PL[PlotLedger local MVP]
        UC1([Maintain plots and pricing])
        UC2([Maintain customers leads and activities])
        UC3([Create versioned quotation])
        UC4([Approve discount])
        UC5([Request and confirm booking])
        UC6([Record commission decision payout or recovery])
        UC7([Review reports and KPIs])
        UC8([Maintain prospective settings])
        UC9([Review application audit history])
    end

    Sales --> UC1
    Sales --> UC2
    Sales --> UC3
    Sales --> UC5
    Manager --> UC4
    Manager --> UC7
    Owner --> UC4
    Finance --> UC6
    Finance --> UC7
    Operator --> UC1
    Operator --> UC8
    Operator --> UC9

    classDef actor fill:#e8f4f3,stroke:#167a75,color:#16324a,stroke-width:2px
```

<a id="booking-confirmation-sequence"></a>
## Sequence diagram — confirm an eligible booking

The server, not the browser, is authoritative for the final availability and advance checks. The confirm operation commits all resulting state together or leaves the draft unchanged.

```mermaid
sequenceDiagram
    actor Operator
    participant UI as Browser UI
    participant API as Local HTTP API
    participant Svc as Booking service
    participant DB as SQLite

    Operator->>UI: Review draft and select Confirm
    UI->>API: POST booking confirmation
    API->>Svc: confirm_booking(booking_id)
    Svc->>DB: BEGIN IMMEDIATE
    Svc->>DB: Reload booking, quote approval, plot and received advances
    DB-->>Svc: Current records
    Svc->>Svc: Validate required fields, approval, minimum advance and availability
    alt Validation fails
        Svc->>DB: ROLLBACK
        Svc-->>API: Domain error with reason
        API-->>UI: Error response
        UI-->>Operator: Keep draft; show message
    else Validation succeeds
        Svc->>DB: Confirm booking and mark plot booked
        Svc->>DB: Snapshot attributed agent commission and append audit event
        Svc->>DB: COMMIT
        Svc-->>API: Confirmed booking
        API-->>UI: Success response
        UI-->>Operator: Show confirmation and refresh balances
    end
```

<a id="bpmn-workflow"></a>
## BPMN-style collaboration — enquiry to booking

This compact Mermaid model uses BPMN-like notation: circle = event, rounded box = task, diamond = gateway, and grouped swimlanes = participant responsibility. It is a communication diagram, not a BPMN execution file.

```mermaid
flowchart LR
    subgraph Sales["Sales operator"]
        Start((Enquiry received)) --> Capture[Review or create customer]
        Capture --> Lead[Create and assign lead]
        Lead --> Activity[Record follow-up or visit]
        Activity --> Quote[Issue quote version]
        Quote --> Review{Discount approval needed?}
        Review -- No --> Accept[Accept quote]
        Review -- Yes --> Approval[Request exact-version decision]
        Approval --> Decision{Approved?}
        Decision -- No --> Revise[Revise or stop]
        Revise --> Quote
        Decision -- Yes --> Accept
        Accept --> Draft[Create booking draft]
        Draft --> Receipt[Record received advance]
        Receipt --> Submit[Request confirmation]
    end
    subgraph Control["PlotLedger service and SQLite"]
        Validate{Quote, approval, advance and plot valid?}
        Confirm[Commit booking, plot, snapshot and audit]
        Error[Return validation message; keep draft]
        End((Booking confirmed))
    end
    Submit --> Validate
    Validate -- No --> Error
    Error --> Draft
    Validate -- Yes --> Confirm
    Confirm --> End
```

<a id="low-fidelity-wireframes"></a>
## Low-fidelity wireframes

These are structural wireframes, not redesigned screens. The rendered application evidence is in [screenshots](./screenshots/).

### Dashboard

```mermaid
flowchart TB
    subgraph Dash["DASHBOARD · low fidelity"]
        Nav["Sidebar navigation · local demo status"]
        Header["Top bar · page title · report period filter"]
        KPIs["KPI cards · leads · customers · bookings · visits · conversion"]
        Inventory["Inventory snapshot · available vs booked"]
        Funnel["Lead funnel · numerator / denominator"]
        Commission["Commission panel · pending · payable · paid · recovery"]
        Agents["Agent performance table"]
        Nav --> Header --> KPIs
        KPIs --> Inventory
        KPIs --> Funnel
        KPIs --> Commission
        Commission --> Agents
    end
```

### Booking confirmation review

```mermaid
flowchart TB
    subgraph Booking["BOOKING DETAIL · low fidelity"]
        Summary["Customer · plot · accepted quote version · owner"]
        State["Draft / confirmed / cancelled status"]
        Money["Net booking value · advance received · minimum required"]
        Checks["Approval · plot availability · mandatory fields"]
        Actions["Add advance · Confirm booking · Cancel with reason"]
        Disclosure["Commission snapshot is read-only here · no refund or money transfer"]
        Summary --> State
        State --> Money
        Money --> Checks
        Checks --> Actions
        Actions --> Disclosure
    end
```

## Related source documents

- [Business rules and decision tables](./processes-and-rules.md)
- [Process workflows and ER model](./process-diagrams.md)
- [Data dictionary and KPI definitions](./data-and-kpis.md)
- [Stories and acceptance criteria](./stories-and-acceptance.md)
- [Requirements traceability and known gaps](./requirements-traceability.md)
