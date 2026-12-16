# PlotLedger — Excel Practice Reports

The CSVs in [sample-reports](./excel/sample-reports/) were downloaded from the application's existing local report endpoints using the seeded synthetic database. They open in Excel and other spreadsheet tools. The records and business policies are fictional; the exports are snapshots and will not update automatically.

## Import the sample data

Open each CSV in Excel, or use **Data → From Text/CSV** and keep the first row as headers. If you load multiple files into one workbook, name the sheets `Inventory`, `Bookings`, `Leads`, and `Commissions`. Excel may format IDs as text and amounts as numbers; preserve the CSV's original text and do not infer payment or refund status from a total.

| Sample file | Rows | Useful fields (after the 3 report metadata columns) |
|---|---:|---|
| [inventory.csv](./excel/sample-reports/inventory.csv) | 40 | Project ID (D), plot number (E), area (J), base price (M), availability (O) |
| [leads.csv](./excel/sample-reports/leads.csv) | 60 | Lead ID (D), customer name (F), source (G), stage (J) |
| [bookings.csv](./excel/sample-reports/bookings.csv) | 12 | Customer name (F), plot number (H), status (L), net booking value (M) |
| [commissions.csv](./excel/sample-reports/commissions.csv) | 12 | Agent name and snapshot/aggregate balance fields |

The column letters refer to the unmodified CSV import with columns A–C `report_generated_at`, `period_from`, and `period_to`.

## Short exercises

### 1. IF — label inventory

In a new `Availability label` column on the Inventory sheet, enter in row 2:

```excel
=IF(O2="AVAILABLE","Open","Not open")
```

Fill down. This is a display label only; it does not change application inventory.

### 2. SUMIF — total base price for a project

In a summary sheet, put a Project ID in `A2`, then calculate its total list base price:

```excel
=SUMIF(Inventory!$D:$D,A2,Inventory!$M:$M)
```

Copy down for other project IDs. The amount is the current inventory snapshot, not booked sales.

### 3. COUNTIF — count available plots

Count currently available plots in the Inventory sheet:

```excel
=COUNTIF(Inventory!$O:$O,"AVAILABLE")
```

The seeded snapshot returns **30**.

### 4. Lookup — find a plot's customer or status

With modern Excel, return the customer name from Bookings for the plot number in `Inventory!E2`:

```excel
=XLOOKUP(E2,Bookings!$H:$H,Bookings!$F:$F,"No booking")
```

For older Excel, return its booking status with `VLOOKUP`:

```excel
=IFERROR(VLOOKUP(E2,Bookings!$H:$M,5,FALSE),"No booking")
```

Plot numbers are unique within a project, not globally in the SQLite schema. If combining multiple projects into a future dataset that reuses a plot number, look up by a composite project-and-plot key instead.

### 5. PivotTable — inventory by project and availability

1. Select the Inventory CSV range and choose **Insert → PivotTable**.
2. Put `project_id` in **Rows** and `availability` in **Columns**.
3. Put `plot_number` in **Values** and summarize by **Count**.
4. Confirm the grand total is **40**; current availability is 30 available and 10 booked across projects.

Optional: make a second PivotTable from Bookings with `status` in Rows and `net_booking_value` in Values (Sum). Keep `CANCELLED` separate from active `CONFIRMED` bookings.

## Notes

- Excel formula separators can be commas or semicolons depending on locale.
- The application exports currency values as numeric text in major units (INR) and includes report-time metadata.
- A report can contain customer names and business data in real deployments; these sample rows are synthetic. Store and share exports carefully.
- Actor names are attribution labels, not authenticated users. The reports are not proof of money movement or stakeholder acceptance.
