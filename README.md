# Vanguard Commercial Distribution

A business-intelligence dashboard for sales analytics and data validation, built on a star-schema data warehouse in Supabase (PostgreSQL).

Course project for **CS Elective 1: Data Warehousing**, Bicol University Polangui.

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Data warehouse](#data-warehouse)
- [Midterm scenarios](#midterm-scenarios)
- [Final examination work](#final-examination-work)
- [Anomaly detection](#anomaly-detection)
- [Security](#security)
- [Project structure](#project-structure)
- [SQL scripts](#sql-scripts)
- [Limitations](#limitations)

---

## Overview

The warehouse holds **16,000 sales lines** across five dimensions. The web app reads it through read-only SQL functions and presents KPIs, trends, drill-downs and data-quality checks. It uses real data only: it adds no tables, columns, constraints, indexes or rows to the warehouse.

## Features

| Page | Purpose |
|---|---|
| **Dashboard** | KPI cards with previous-period comparison, monthly trend, flagged records by month, distribution by product group and region, top 10 by account, product, vendor or region |
| **Anomaly Monitor** | Rule-based flags split into confirmed data errors and records needing review, with filters and an explanation for every flag |
| **Transactions** | `sales_fact` joined to all dimensions, with server-side search, sorting, pagination, filters and CSV export |
| **Compare Periods** | Any two month ranges side by side, with change per dimension |
| **Discounts** | Discount rate by dimension and the largest single-line discounts |
| **Explore** | Region × product-group heatmap and product drill-down |
| **Midterm Scenarios** | The four midterm scenario queries, run live |
| **Midterm vs Final** | The same four scenarios on the midterm-size sample and on the full warehouse, with charts and a root-cause explanation |
| **Data Mining** | Anomaly detection with four statistical detectors, evaluation metrics and recommendations |
| **Dimensions** | Browse the five dimension tables |
| **Account page** | Per-account trend, top products and flagged records |

Also included: light and dark themes, a collapsible sidebar, global search (`/`), a date-range filter that applies to every figure, print or save-as-PDF on the dashboard, and a responsive layout from phone to desktop (tables become cards on small screens, and a web manifest allows installing it to a home screen).

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts
- **Backend:** Supabase (PostgreSQL 17, Auth, PostgREST RPC)
- **Analytics layer:** read-only `bi_*` SQL functions (`security invoker`)

## Getting started

**Prerequisites:** Node.js 18 or later and a Supabase project containing the star-schema tables.

```bash
cp .env.example .env.local     # then set the two VITE_ values
npm install
npm run dev
```

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL from Supabase, Project Settings, API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The publishable key (`sb_publishable_...`) |

Only the publishable key belongs in the browser. Never put a service-role key or database password in any `VITE_` variable.

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Type-check only |

**Deployment:** host the `dist/` folder on any static host (Vercel, Netlify and similar) with the two `VITE_` variables set. Create user accounts in Supabase Auth.

## Data warehouse

**Grain:** one row in `sales_fact` is one sales transaction line.

| Table | Role | Key | Rows |
|---|---|---|---|
| `sales_fact` | Fact | `sales_id` | 16,000 |
| `time_dimension` | Dimension | `time_key` | 36 |
| `product_dimension` | Dimension (group → product) | `prod_key` | 50 |
| `account_dimension` | Dimension | `account_key` | 25 |
| `vendor_dimension` | Dimension | `vend_key` | 15 |
| `region_dimension` | Dimension | `region_key` | 10 |

Fact measures: `net_sales` and `gross_sales`. Fact foreign keys: `time_key`, `prod_key`, `region_key`, `account_key`, `vend_key`.

`sql/01_star_schema.sql` holds the DDL with the intended primary keys, foreign keys and indexes. The live tables were created without constraints, so key integrity is checked by `sql/03_verify.sql` instead of the database. Verification result: no duplicate `sales_id`, no null keys and no orphaned keys.

**Known data issue:** 4 fact rows have `net_sales` greater than `gross_sales`, which implies a negative discount or a data-entry error. They are kept as loaded and flagged by the app.

## Midterm scenarios

Defined in `sql/02_scenarios.sql` and mirrored by `bi_scenario_detail`.

| # | Scenario | Rows | Net sales | Gross sales |
|---|---|---|---|---|
| 1 | Gross sales above 3,000, by product group | 8,471 | $35,037,172.61 | $39,568,892.46 |
| 2 | Crestview Capital, September 2024 | 10 | $19,435.63 | $22,105.21 |
| 3 | North America – Central, September (all years), running total | 142 | $412,323.69 | $468,320.89 |
| 4 | Pacific Rim Trade supplying Office Furniture, ranked | 217 | $591,775.83 | $664,752.78 |

The midterm report's screenshots were taken on about 1,000 rows. The first 1,000 rows by `sales_id` reproduce them (scenario 2: 1 row, net $2,327.56, gross $2,678.13; scenario 3: the same six sales lines), while the full 16,000-row warehouse gives the larger results above.

## Final examination work

- **Midterm vs Final** (`/final`) runs the four scenarios on the 1,000 rows with `sales_id <= 1000` and on all 16,000 rows. It shows side-by-side charts, a figures table and a generated explanation of what changed.
- **Data Mining** (`/mining`) applies anomaly detection to every sales line and reports evaluation metrics.

Disclosures:
- No rows were inserted for the final. The warehouse already holds 16,000 fact rows, above the 6,000-row target.
- The original midterm snapshot is not stored. The midterm side of the comparison is the first 1,000 rows by `sales_id`, which reproduce the midterm results for scenarios 2 and 3 exactly and cover all 36 months and every account, product, region and vendor.
- Results are computed live by the database functions listed below.

## Anomaly detection

**Dashboard rules** (`bi_anomalies`), all derived from existing columns:

| Rule | Type | Priority |
|---|---|---|
| `net_sales` > `gross_sales` | Confirmed error | High |
| `gross_sales` <= 0 | Confirmed error | High |
| Key with no matching dimension row | Confirmed error | High |
| `net_sales` <= 0 with positive gross | Needs review | Medium |
| Identical month, product, region, account, vendor and amounts | Needs review | Medium |
| `net_sales` more than 3 standard deviations above its product-group mean (5+ is High) | Needs review | Medium / High |

Live result: 69 flagged records (4 confirmed errors, 65 needing review). Nothing is labelled fraud.

**Data-mining detectors** (`bi_mining_*`), computed per product group:

| Detector | Rule |
|---|---|
| Z-score | `abs(z) > 3` on net sales |
| IQR fence | outside 3 × IQR |
| Modified z-score (MAD) | `abs(mz) > 3.5` |
| Discount-rate z-score | `abs(z) > 3` on `(gross - net) / gross` |

Evaluation, without labels: flag rate, agreement between detectors, threshold sensitivity, stability between baseline and remaining rows, and recall on the 4 known net-above-gross errors (4 of 4 caught).

## Security

- Row-level security is enabled on every star table with one `SELECT` policy for `authenticated`. Signed-out requests are denied.
- All `bi_*` functions are `security invoker`, so the same policies apply. They are executable by `authenticated` only.
- `authenticated` still holds write grants on the tables, but no write policies exist, so writes are denied.
- A migration (`vanguard_09_revoke_anon_defaults`) removed `anon` grants on the star tables.
- Any user in Supabase Auth can read all sales data. If only invited users should have access, turn off public sign-ups in Authentication settings.
- Only the publishable key is used in the browser.

**Database objects added** (approved by the project owner): read-only functions only, defined in `sql/04`, `sql/06` and `sql/07`. Remove them all with `sql/05_bi_functions_rollback.sql`.

## Project structure

```
src/
  pages/        One file per page (Dashboard, Anomalies, Mining, FinalCompare, ...)
  components/   Layout, data table, charts panel, filters, UI primitives
  contexts/     Auth, date range, theme, toasts
  hooks/        Server-side table hook, debounce, viewport helpers
  lib/          Supabase client, RPC helper, formatting, CSV, error messages
sql/            Schema, scenarios, verification, analytics functions, rollback
public/         Icons, web manifest and static assets
```

## SQL scripts

| File | Purpose |
|---|---|
| `01_star_schema.sql` | Reference DDL with intended keys and indexes. Do not run against the live database; it would add constraints. |
| `02_scenarios.sql` | The four midterm scenario queries |
| `03_verify.sql` | Duplicate, null and orphan checks |
| `04_bi_functions.sql` | Dashboard analytics functions |
| `05_bi_functions_rollback.sql` | Drops every `bi_*` function |
| `06_bi_pivot.sql` | Pivot function for the Explore page |
| `07_final_exam_functions.sql` | Mining and Midterm-vs-Final functions |

## Limitations

- Anomalies are computed live. There is no review status, assignment or notes, because that would need a new table.
- There are no order, customer, shipment or inventory tables, so those metrics are not shown.
- Authentication is signed-in or not; there are no roles.
- The app needs a network connection; there is no offline mode.

## Author

Emmanuel Olmedillo (Shinzuii), BSCS 3B, Bicol University Polangui.
