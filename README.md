# Vanguard Commercial Distribution

Sales analytics and data validation over a 16,000-line star-schema warehouse. A React single-page app reads Supabase (PostgreSQL), with analytics computed live by read-only SQL functions.

**Live:** [vanguard-commercial-distribution.vercel.app](https://vanguard-commercial-distribution.vercel.app) (sign-in required)

Final project for CS Elective 1: Data Warehousing, Bicol University Polangui.

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Data model](#data-model)
- [Analysis](#analysis)
- [Security](#security)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)

## Features

| Route | Page | What it answers |
|---|---|---|
| `/` | Dashboard | How did sales move against the previous period, and what needs attention? |
| `/anomalies` | Anomaly Monitor | Which lines are errors, which need review, and why? |
| `/transactions` | Transactions | Which lines make up a figure? Search, sort, filter, paginate, export to CSV. |
| `/compare` | Compare Periods | What changed between two month ranges? |
| `/discounts` | Discounts | Where is discounting concentrated? |
| `/explore` | Explore | How do regions and product groups intersect? |
| `/scenarios` | Midterm Scenarios | What do the four midterm queries return? |
| `/final` | Midterm vs Final | How do those results change from 1,000 rows to 16,000? |
| `/mining` | Data Mining | What do four outlier detectors find, and how far do they agree? |
| `/dimensions` | Dimensions | What is in each dimension table? |

Record and account pages provide drill-down. The app also has global search (`/`), light and dark themes, printable dashboard output, responsive layouts and a web app manifest.

## Architecture

```mermaid
flowchart LR
    A["React SPA<br/>(Vercel)"] -->|sign in| B[Supabase Auth]
    A -->|"RPC: bi_* functions"| C["PostgREST"]
    A -->|table reads| C
    C -->|"role: authenticated, RLS"| D[("PostgreSQL 17<br/>star schema")]
```

| Layer | Choice |
|---|---|
| UI | React 18, TypeScript, Tailwind CSS, Recharts |
| Routing and data | React Router 6, TanStack Query |
| Build | Vite 5 |
| Backend | Supabase: PostgreSQL 17, Auth, PostgREST |

Design decisions:

- **Aggregate in the database.** Metrics, anomaly rules and mining detectors are SQL functions, so each figure can be traced to a query.
- **No application server.** The browser talks to Supabase directly; row-level security (RLS) enforces access.
- **Read-only by design.** The app never inserts, updates or deletes warehouse rows. All `bi_*` functions are `security invoker`.
- **No derived tables.** Anomalies are computed on request, trading review workflow for an unmodified data set.

## Getting started

### Prerequisites

- Node.js 22 or later
- A Supabase project containing the star schema and its data. **The data set is not included in this repository.**

### Run locally

```bash
git clone https://github.com/Shinzuii/vanguard-commercial-distribution.git
cd vanguard-commercial-distribution
npm install
cp .env.example .env.local   # fill in the two values below
npm run dev
```

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_...`) |

> [!WARNING]
> `VITE_` variables are shipped to the browser. Never put a service-role key or database password in one.

### Set up a new database

1. Run `sql/01_star_schema.sql` on an empty project, then load your data.
2. Restrict the tables to signed-in, read-only access. The repository has no script for this step:

   ```sql
   do $$
   declare t text;
   begin
     foreach t in array array['sales_fact','time_dimension','product_dimension',
                              'account_dimension','vendor_dimension','region_dimension']
     loop
       execute format('alter table public.%I enable row level security', t);
       execute format('create policy "authenticated read" on public.%I for select to authenticated using (true)', t);
       execute format('revoke all on public.%I from anon, authenticated', t);
       execute format('grant select on public.%I to authenticated', t);
     end loop;
   end $$;
   ```

3. Run `sql/04_bi_functions.sql`, `sql/06_bi_pivot.sql` and `sql/07_final_exam_functions.sql`, in that order.
4. Run `sql/03_verify.sql` to check key integrity.
5. Create users in Supabase Auth. A username without `@` signs in as `<username>@vanguard.app`.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check only |

## Data model

**Grain:** one row in `sales_fact` is one sales transaction line. **Measures:** `net_sales`, `gross_sales`.

```mermaid
erDiagram
    time_dimension ||--o{ sales_fact : time_key
    product_dimension ||--o{ sales_fact : prod_key
    region_dimension ||--o{ sales_fact : region_key
    account_dimension ||--o{ sales_fact : account_key
    vendor_dimension ||--o{ sales_fact : vend_key
```

| Table | Primary key | Rows |
|---|---|---|
| `sales_fact` | `sales_id` | 16,000 |
| `time_dimension` | `time_key` | 36 |
| `product_dimension` (group, product) | `prod_key` | 50 |
| `account_dimension` | `account_key` | 25 |
| `vendor_dimension` | `vend_key` | 15 |
| `region_dimension` | `region_key` | 10 |

### SQL scripts

| File | Purpose |
|---|---|
| `01_star_schema.sql` | Table definitions, keys and indexes. For new databases. |
| `02_scenarios.sql` | The four midterm queries |
| `03_verify.sql` | Duplicate, null and orphan checks |
| `04_bi_functions.sql` | Dashboard, anomaly and scenario functions |
| `05_bi_functions_rollback.sql` | Drops all `bi_*` functions |
| `06_bi_pivot.sql` | Pivot function for drill-downs |
| `07_final_exam_functions.sql` | Mining and comparison functions |

## Analysis

Figures below are for the full data set, verified on 2026-12-01.

### Midterm scenarios

| # | Scenario | Lines | Net sales | Gross sales |
|---|---|---:|---:|---:|
| 1 | Gross sales above 3,000, by product group | 8,471 | $35,037,172.61 | $39,568,892.46 |
| 2 | Crestview Capital, September 2024 | 10 | $19,435.63 | $22,105.21 |
| 3 | North America – Central, every September | 142 | $412,323.69 | $468,320.89 |
| 4 | Pacific Rim Trade, Office Furniture | 217 | $591,775.83 | $664,752.78 |

**Baseline caveat:** the original midterm snapshot was not stored. The Midterm vs Final page uses rows with `sales_id <= 1000`, which reproduce the midterm results for scenarios 2 and 3. They have a higher average net sale and discount rate than the rest, so they are **not a random sample**. No rows were added for the final.

### Anomaly rules

| Rule | Classification | Priority |
|---|---|---|
| Net sales exceed gross sales | Confirmed error | High |
| Gross sales zero or negative | Confirmed error | High |
| Key with no matching dimension row | Confirmed error | High |
| Net sales zero or negative with positive gross | Needs review | Medium |
| Identical month, keys and amounts | Needs review | Medium |
| Net sales over 3 standard deviations above the product-group mean | Needs review | Medium (High above 5) |

Result: **69 flagged lines**, of which 4 are confirmed errors (net above gross) and 65 need review. The errors are kept as loaded. A flag is a lead to check, not a finding of fraud.

### Data mining: unsupervised anomaly detection

| Detector | Threshold | Scope | Lines flagged |
|---|---|---|---:|
| Z-score on net sales | \|z\| > 3 | Product group | 62 |
| IQR fence | 3 × IQR | Product group | 6 |
| Modified z-score (MAD) | \|z\| > 3.5 | Product group | 6 |
| Discount-rate z-score | \|z\| > 3 | All lines | 7 |

- 69 lines are flagged by at least one detector and 6 by two or more.
- All 4 known net-above-gross errors are caught.
- The data has no fraud or error labels, so precision and overall recall cannot be measured. Evaluation relies on flag rate, detector agreement, threshold sensitivity and stability.

## Security

| Control | Implementation |
|---|---|
| Authentication | Supabase Auth |
| Table access | RLS with `SELECT`-only policies for `authenticated`; that role holds no write grants, and `anon` holds no table grants |
| Functions | `security invoker`, so RLS still applies |
| Client secrets | Publishable key only |
| HTTP headers | Content Security Policy, frame denial, `nosniff`, referrer and permissions policies (`vercel.json`) |

Things to know before reusing this project:

- There are no roles. **Every authenticated user can read all sales data**, so disable public sign-ups.
- The sign-in page loads a third-party Ko-fi script. After it has run, signing in triggers a full page reload so the script does not stay in the authenticated app.

## Deployment

The production site deploys to Vercel from `main`.

1. Import the repository into Vercel.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. **If you use your own Supabase project**, replace the project URL in the `connect-src` directive in `vercel.json`. Otherwise the CSP blocks every request.

`vercel.json` also rewrites all paths to `index.html` for client-side routing. Other static hosts need an equivalent rewrite and headers.

## Project layout

```
src/
  pages/        Route components
  components/   Layout, data table, filters, UI primitives
  contexts/     Auth, date range, theme, toasts
  hooks/        Table state, debounce, viewport
  lib/          Supabase client, RPC, formatting, CSV, errors
sql/            Schema, queries, functions, rollback
public/         Icons, manifest, media
PRODUCT.md      Product context and constraints
```

## Known limitations

- No automated tests or CI; `npm run build` type-checks the code.
- No roles, anomaly review status, assignment or notes.
- No order, customer, shipment or inventory data.
- No offline mode.

## Author

**Emmanuel Olmedillo** ([@Shinzuii](https://github.com/Shinzuii)), BSCS 3B, Bicol University Polangui
