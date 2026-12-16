# PlotLedger — SQLite SQL Cookbook

These are 20 practical read-only queries against the implemented `data\plotledger.sqlite3` schema from [database.py](../plotledger/database.py). They use the seeded synthetic dataset as it stood on 2026-12-16. Outputs are actual query results, not hand-created examples. Amounts in `*_minor` columns are paise; dividing by `100.0` returns INR. Results change if the local database changes.

Run them with any SQLite client after starting PlotLedger once to initialize and seed the database. Example PowerShell:

```powershell
python -c "import sqlite3; c=sqlite3.connect(r'data\plotledger.sqlite3'); print(c.execute('SELECT COUNT(*) FROM plots').fetchone())"
```

Keep the database read-only when practicing. The committed sample reports are separate CSV snapshots; no database file is needed to reproduce seed data (`python -m plotledger.database` then `python -m plotledger.seed`).

## 1. List projects

**Purpose:** Inspect project names, locations, and active state.

```sql
SELECT name, location, active
FROM projects
ORDER BY name;
```

**Verified output**

| name | location | active |
|---|---|---:|
| Cedar Vale Plots | Fictional North District | 1 |
| Meadowlight Residences | Fictional West District | 1 |
| Silver Brook Enclave | Fictional Lake District | 1 |

## 2. Inventory availability by project

**Purpose:** Count all plots and current available/booked states per project.

```sql
SELECT p.name,
       COUNT(pl.id) AS total,
       SUM(CASE WHEN pl.availability = 'AVAILABLE' THEN 1 ELSE 0 END) AS available,
       SUM(CASE WHEN pl.availability = 'BOOKED' THEN 1 ELSE 0 END) AS booked
FROM projects p
JOIN plots pl ON pl.project_id = p.id
GROUP BY p.id
ORDER BY p.name;
```

**Verified output**

| name | total | available | booked |
|---|---:|---:|---:|
| Cedar Vale Plots | 14 | 10 | 4 |
| Meadowlight Residences | 13 | 10 | 3 |
| Silver Brook Enclave | 13 | 10 | 3 |

## 3. Preview available plot prices

**Purpose:** Check the stored area, unit price, and calculated base price for a few available plots.

```sql
SELECT p.name AS project,
       pl.plot_number,
       pl.area_sqft,
       ROUND(pl.price_per_sqft_minor / 100.0, 2) AS unit_price,
       ROUND(pl.base_price_minor / 100.0, 2) AS base_price
FROM plots pl
JOIN projects p ON p.id = pl.project_id
WHERE pl.active = 1 AND pl.availability = 'AVAILABLE'
ORDER BY p.name, pl.plot_number
LIMIT 5;
```

**Verified output**

| project | plot_number | area_sqft | unit_price | base_price |
|---|---|---:|---:|---:|
| Cedar Vale Plots | A-005 | 1400 | 125.0 | 175000.0 |
| Cedar Vale Plots | A-006 | 1200 | 155.0 | 186000.0 |
| Cedar Vale Plots | A-007 | 1575 | 125.0 | 196875.0 |
| Cedar Vale Plots | A-008 | 1200 | 155.0 | 186000.0 |
| Cedar Vale Plots | A-009 | 1050 | 125.0 | 131250.0 |

## 4. Leads by source

**Purpose:** Compare non-duplicate lead counts and linked customers by source.

```sql
SELECT source,
       COUNT(*) AS leads,
       COUNT(DISTINCT customer_id) AS customers
FROM leads
WHERE is_duplicate = 0
GROUP BY source
ORDER BY source;
```

**Verified output**

| source | leads | customers |
|---|---:|---:|
| Broker referral | 20 | 20 |
| Local advertisement | 20 | 20 |
| Walk-in | 20 | 20 |

## 5. Follow-up workload by status

**Purpose:** See the number of open and completed follow-ups.

```sql
SELECT status, COUNT(*) AS follow_ups
FROM follow_ups
GROUP BY status
ORDER BY status;
```

**Verified output**

| status | follow_ups |
|---|---:|
| DONE | 40 |
| OPEN | 20 |

## 6. Site visits by outcome

**Purpose:** Separate completed visits from no-shows.

```sql
SELECT status, COUNT(*) AS visits
FROM site_visits
GROUP BY status
ORDER BY status;
```

**Verified output**

| status | visits |
|---|---:|
| COMPLETED | 10 |
| NO_SHOW | 10 |

## 7. Quotation version events

**Purpose:** Count issued, accepted, superseded, and above-limit quotation version events. These are event records, not unique quote headers.

```sql
SELECT event_type, COUNT(*) AS versions
FROM quote_version_events
GROUP BY event_type
ORDER BY event_type;
```

**Verified output**

| event_type | versions |
|---|---:|
| ACCEPTED | 12 |
| ISSUED | 13 |
| REJECTED_LIMIT | 1 |
| SUPERSEDED | 1 |

## 8. Quotation versions by discount band

**Purpose:** Apply the thresholds snapshotted on each version, including the rejected-over-maximum case.

```sql
SELECT CASE
         WHEN CAST(discount_percent AS REAL) > CAST(maximum_discount_snapshot AS REAL)
           THEN 'Rejected over maximum'
         WHEN CAST(discount_percent AS REAL) <= CAST(manager_threshold_snapshot AS REAL)
           THEN 'No approval'
         WHEN CAST(discount_percent AS REAL) <= CAST(owner_threshold_snapshot AS REAL)
           THEN 'Manager approval'
         ELSE 'Owner approval'
       END AS band,
       COUNT(*) AS versions
FROM quotation_versions
GROUP BY band
ORDER BY band;
```

**Verified output**

| band | versions |
|---|---:|
| Manager approval | 4 |
| No approval | 5 |
| Owner approval | 4 |
| Rejected over maximum | 1 |

## 9. Booking count and net value by state

**Purpose:** Keep active confirmations separate from cancellations.

```sql
SELECT status,
       COUNT(*) AS bookings,
       ROUND(SUM(net_booking_value_minor) / 100.0, 2) AS net_value
FROM bookings
GROUP BY status
ORDER BY status;
```

**Verified output**

| status | bookings | net_value |
|---|---:|---:|
| CANCELLED | 2 | 316207.5 |
| CONFIRMED | 10 | 1832473.75 |

## 10. Active confirmed value by project

**Purpose:** Report current active booking counts and net value by the plot's project.

```sql
SELECT p.name,
       COUNT(b.id) AS bookings,
       ROUND(SUM(b.net_booking_value_minor) / 100.0, 2) AS net_value
FROM bookings b
JOIN plots pl ON pl.id = b.plot_id
JOIN projects p ON p.id = pl.project_id
WHERE b.status = 'CONFIRMED'
GROUP BY p.id
ORDER BY p.name;
```

**Verified output**

| name | bookings | net_value |
|---|---:|---:|
| Cedar Vale Plots | 4 | 696192.5 |
| Meadowlight Residences | 3 | 579185.0 |
| Silver Brook Enclave | 3 | 557096.25 |

## 11. Received advances by method

**Purpose:** Reconcile the count and gross amount of recorded received receipts.

```sql
SELECT method,
       COUNT(*) AS receipts,
       ROUND(SUM(amount_minor) / 100.0, 2) AS amount
FROM advance_receipts
WHERE status = 'RECEIVED'
GROUP BY method
ORDER BY method;
```

**Verified output**

| method | receipts | amount |
|---|---:|---:|
| BANK_TRANSFER | 12 | 203708.13 |
| CASH | 1 | 11160.0 |

## 12. Check receipts against the current minimum advance setting

**Purpose:** Compare each booking's received receipts with the current configured percentage. This does not reconstruct historical setting values.

```sql
SELECT b.status,
       COUNT(*) AS bookings,
       SUM(CASE
             WHEN COALESCE(a.total_minor, 0) >=
                  b.net_booking_value_minor * CAST(s.value AS REAL) / 100
               THEN 1 ELSE 0
           END) AS meets_current_minimum
FROM bookings b
LEFT JOIN (
    SELECT booking_id, SUM(amount_minor) AS total_minor
    FROM advance_receipts
    WHERE status = 'RECEIVED'
    GROUP BY booking_id
) a ON a.booking_id = b.id
JOIN business_settings s ON s.setting_key = 'minimum_advance_percent'
GROUP BY b.status
ORDER BY b.status;
```

**Verified output**

| status | bookings | meets_current_minimum |
|---|---:|---:|
| CANCELLED | 2 | 2 |
| CONFIRMED | 10 | 10 |

## 13. Commission cases by approval state

**Purpose:** Distinguish the original snapshot amount for approved and pending commission cases.

```sql
SELECT approval_status,
       COUNT(*) AS cases,
       ROUND(SUM(commission_amount_minor) / 100.0, 2) AS original_amount
FROM commissions
GROUP BY approval_status
ORDER BY approval_status;
```

**Verified output**

| approval_status | cases | original_amount |
|---|---:|---:|
| APPROVED | 10 | 42568.68 |
| PENDING | 2 | 5901.83 |

## 14. Active approved commission payable by agent

**Purpose:** Reconcile active commission snapshots, payouts, and remaining approved payable. Pending cases contribute zero to approved payable.

```sql
WITH event_totals AS (
    SELECT commission_id,
           SUM(CASE WHEN event_type = 'PAYOUT' THEN amount_minor ELSE 0 END) AS paid,
           SUM(CASE WHEN event_type = 'UNPAID_REVERSAL' THEN amount_minor ELSE 0 END) AS reversed,
           SUM(CASE WHEN event_type = 'OFFSET' THEN amount_minor ELSE 0 END) AS offsets
    FROM commission_events
    GROUP BY commission_id
)
SELECT a.name,
       COUNT(c.id) AS cases,
       ROUND(SUM(c.commission_amount_minor) / 100.0, 2) AS accrued,
       ROUND(SUM(COALESCE(e.paid, 0)) / 100.0, 2) AS paid,
       ROUND(SUM(
           CASE WHEN c.approval_status = 'APPROVED'
             THEN MAX(0, c.commission_amount_minor
                         - COALESCE(e.paid, 0)
                         - COALESCE(e.reversed, 0)
                         - COALESCE(e.offsets, 0))
             ELSE 0
           END
       ) / 100.0, 2) AS approved_payable
FROM commissions c
JOIN agents a ON a.id = c.agent_id
JOIN bookings b ON b.id = c.booking_id
LEFT JOIN event_totals e ON e.commission_id = c.id
WHERE b.status = 'CONFIRMED'
GROUP BY a.id
ORDER BY a.name;
```

**Verified output**

| name | cases | accrued | paid | approved_payable |
|---|---:|---:|---:|---:|
| Aarav Demo Agent | 2 | 7822.5 | 3062.5 | 4760.0 |
| Dev Synthetic Realty | 2 | 5856.16 | 0.0 | 2934.23 |
| Kavya Practice Sales | 2 | 7948.35 | 0.0 | 7948.35 |
| Mira Sample Broker | 2 | 7977.66 | 1963.83 | 6013.83 |
| Rohan Fictional Estates | 2 | 11705.63 | 2323.2 | 9382.43 |

## 15. Commission event totals

**Purpose:** Check append-only event volumes and amounts by event kind.

```sql
SELECT event_type,
       COUNT(*) AS events,
       ROUND(SUM(amount_minor) / 100.0, 2) AS amount
FROM commission_events
GROUP BY event_type
ORDER BY event_type;
```

**Verified output**

| event_type | events | amount |
|---|---:|---:|
| ACCRUAL | 12 | 48470.51 |
| APPROVAL | 10 | 0.0 |
| PAYOUT | 4 | 11529.84 |
| UNPAID_REVERSAL | 1 | 2979.9 |

## 16. Recovery due, settled, and outstanding by agent

**Purpose:** Keep cancellation recovery separate from commission payable.

```sql
SELECT a.name AS agent,
       ROUND(SUM(CASE WHEN r.event_type = 'DUE'
                      THEN r.amount_minor ELSE 0 END) / 100.0, 2) AS due,
       ROUND(SUM(CASE WHEN r.event_type IN ('REPAYMENT', 'OFFSET')
                      THEN r.amount_minor ELSE 0 END) / 100.0, 2) AS settled,
       ROUND(SUM(CASE WHEN r.event_type = 'DUE'
                      THEN r.amount_minor ELSE 0 END
                 - CASE WHEN r.event_type IN ('REPAYMENT', 'OFFSET')
                        THEN r.amount_minor ELSE 0 END) / 100.0, 2) AS outstanding
FROM recovery_events r
JOIN commissions c ON c.id = r.commission_id
JOIN agents a ON a.id = c.agent_id
GROUP BY c.id, a.name;
```

**Verified output**

| agent | due | settled | outstanding |
|---|---:|---:|---:|
| Mira Sample Broker | 4180.31 | 0.0 | 4180.31 |

## 17. Agent confirmed booking performance

**Purpose:** Compare active booking count, distinct customers, and net booking value by attributed agent.

```sql
SELECT a.name,
       COUNT(DISTINCT b.id) AS active_bookings,
       COUNT(DISTINCT b.customer_id) AS customers,
       ROUND(SUM(b.net_booking_value_minor) / 100.0, 2) AS booking_value
FROM agents a
LEFT JOIN bookings b ON b.agent_id = a.id AND b.status = 'CONFIRMED'
GROUP BY a.id
ORDER BY booking_value DESC, a.name;
```

**Verified output**

| name | active_bookings | customers | booking_value |
|---|---:|---:|---:|
| Kavya Practice Sales | 2 | 2 | 397417.5 |
| Aarav Demo Agent | 2 | 2 | 391125.0 |
| Rohan Fictional Estates | 2 | 2 | 390187.5 |
| Dev Synthetic Realty | 2 | 2 | 334637.5 |
| Mira Sample Broker | 2 | 2 | 319106.25 |

## 18. Lead conversion

**Purpose:** Count each eligible lead once, even if it has more than one booking.

```sql
SELECT COUNT(DISTINCT l.id) AS eligible_leads,
       COUNT(DISTINCT CASE WHEN b.id IS NOT NULL THEN l.id END) AS converted_leads,
       ROUND(
           100.0 * COUNT(DISTINCT CASE WHEN b.id IS NOT NULL THEN l.id END)
           / NULLIF(COUNT(DISTINCT l.id), 0),
           2
       ) AS conversion_percent
FROM leads l
LEFT JOIN bookings b
       ON b.lead_id = l.id AND b.status = 'CONFIRMED'
WHERE l.is_duplicate = 0;
```

**Verified output**

| eligible_leads | converted_leads | conversion_percent |
|---:|---:|---:|
| 60 | 10 | 16.67 |

## 19. Open overdue follow-ups

**Purpose:** Count open tasks due before the stated reporting date. Replace the date literal for another review date.

```sql
SELECT COUNT(*) AS overdue_open
FROM follow_ups
WHERE status = 'OPEN'
  AND substr(due_at, 1, 10) < '2026-12-16';
```

**Verified output**

| overdue_open |
|---:|
| 20 |

## 20. Most common audited entity types

**Purpose:** Summarize application audit rows without treating them as tamper-proof security evidence.

```sql
SELECT entity_type, COUNT(*) AS events
FROM audit_events
GROUP BY entity_type
ORDER BY events DESC, entity_type
LIMIT 5;
```

**Verified output**

| entity_type | events |
|---|---:|
| Customer | 60 |
| FollowUp | 60 |
| Lead | 60 |
| Plot | 40 |
| QuotationVersion | 34 |

## Interpretation cautions

- Current plot availability and current booking state are snapshots, not historical states.
- The commission event table is an implementation ledger; dashboard figures follow the separately documented KPI definitions.
- The minimum-advance query uses the current setting, not a historical setting snapshot.
- Actor labels and audit records do not establish identity or tamper resistance.
- All names, policies, and values are synthetic examples.
