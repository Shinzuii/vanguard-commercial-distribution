# Analytical Querying & Data Warehouse Validation (CS Elective 1 Midterm)

Star schema for sales analytics, loaded into Supabase (Postgres) with 16,000 fact rows, plus the four scenario queries from the midterm brief.

## Star schema

**Grain:** one row in `sales_fact` = one sales transaction line.

| Table | Role | Key | Attributes |
|---|---|---|---|
| `sales_fact` | fact | `sales_id` (degenerate) | `time_key`, `prod_key`, `region_key`, `account_key`, `vend_key`, `net_sales`, `gross_sales` |
| `time_dimension` | dimension | `time_key` | `month_year`, `month_name` |
| `product_dimension` | dimension, hierarchy | `prod_key` | `prod_grp_key` → `prod_grp_desc` → `prod_desc` |
| `region_dimension` | dimension | `region_key` | `region_desc` |
| `account_dimension` | dimension | `account_key` | `account_desc` |
| `vendor_dimension` | dimension | `vend_key` | `vendor_desc` |

`sql/01_star_schema.sql` gives the DDL with intended primary keys, foreign keys and indexes. **The live tables were created without constraints**, so the keys are enforced by the verification checks below, not by the database.

## Data (live, verified)

| Table | Rows |
|---|---|
| `sales_fact` | 16,000 (sales_id 1–16,000) |
| `product_dimension` | 50 |
| `account_dimension` | 25 |
| `time_dimension` | 36 |
| `vendor_dimension` | 15 |
| `region_dimension` | 10 |

Verification (`sql/03_verify.sql`): no duplicate `sales_id`, no null keys, no orphaned keys in any of the five dimensions.

**One data-quality issue:** 4 fact rows have `net_sales` greater than `gross_sales`. They are kept as loaded and flagged here; a net amount above gross implies a negative discount or a data-entry error.

## Scenarios (`sql/02_scenarios.sql`)

Each scenario has a detail query and a summary query.

1. **Gross sales above 3,000 by product group.** Joins `sales_fact` to `product_dimension`. Live result: 8,471 rows, net $35,037,172.61, gross $39,568,892.46.
2. **Crestview Capital in September 2024.** Live result: **10** rows, net $19,435.63, gross $22,105.21.
3. **North America – Central in September (all years).** Joins time, region and product, with a running-total window. Live result: 142 rows, net $412,323.69, gross $468,320.89.
4. **Pacific Rim Trade supplying Office Furniture.** Joins vendor and product, with a `rank()` window per vendor. Live result: 217 rows, net $591,775.83, gross $664,752.78.

### Differences from the report's screenshots

The report's sample output doesn't match the database it was run against. For example, scenario 2's screenshot shows 1 transaction (net $2,327.56, gross $2,678.13), but the live data gives 10 rows. The brief asks for screenshots from the student's own environment, so the screenshots need to be retaken from this database, or the sample data needs to be reloaded to match the report.

## Dashboard app (React + Vite + Supabase)

A BI dashboard on top of the existing star schema. It reads real data only; it adds no tables, columns, constraints, indexes or rows.

| Page | What it shows |
|---|---|
| Dashboard | 8 KPI cards (transactions, net/gross sales, discounts, average net, active accounts, flagged records, confirmed errors) with previous-period comparison, monthly trend, flags per month, group/region distribution, top-10 by account/product/vendor/region |
| Anomaly monitor | Rule-based flags, split into **confirmed data errors** and **needs review**, with priority, search, filters, and a record page explaining why each row was flagged |
| Transactions | `sales_fact` joined to all dimensions, server-side search/sort/pagination/filters, CSV export |
| Midterm scenarios | The four scenario queries, live (same results as `sql/02_scenarios.sql`) |
| Compare periods | Any two month ranges side by side: KPIs and change per group/region/vendor/account/product |
| Discounts | Discount rate by dimension, plus the largest single-line discounts |
| Explore | Region × product-group heatmap and a product-group → product drill-down |
| Account page | Per-account trend, top products, groups and flagged records (open from Dimensions, search or a record) |
| Dimensions | Browse the five dimension tables |

Also: unusual month-over-month activity shifts (Anomaly monitor), print / save-as-PDF on the dashboard, saved filters on Transactions (browser-only), and `/` to focus search. Light/dark theme (saved, follows system, no flash), collapsible sidebar, global search, date-range filter (whole months, applies to every KPI/chart/table), toasts, skeletons, confirmation on sign-out.

### Devices
Responsive from phone to desktop: tables become cards on phones, controls have touch-size targets, safe-area padding for notched phones, and a web manifest so it can be added to a phone's home screen. To open it from other devices, deploy the built site (`npm run build`, then host the `dist/` folder on any static host such as Vercel or Netlify with the two `VITE_` variables set) or open the dev server's network URL on the same Wi-Fi.

### Anomaly rules (all derived from existing columns)

| Rule | Type | Priority |
|---|---|---|
| `net_sales` > `gross_sales` | confirmed error | High |
| `gross_sales` <= 0 | confirmed error | High |
| Key with no matching dimension row | confirmed error | High |
| `net_sales` <= 0 with positive gross (possible return) | needs review | Medium |
| Identical month/product/region/account/vendor/amounts | needs review | Medium |
| `net_sales` more than 3 standard deviations above its product-group average (5+ = High) | needs review | Medium/High |

Live result: 69 flagged records (4 confirmed errors, 65 needing review). Nothing is labelled fraud.

### Limitations (schema is fixed)
- Anomalies are computed live. There is no review status, assignment or notes because that would need a new table.
- There are no order, customer, shipment or inventory tables, so those metrics are not shown.
- Auth is only "signed in or not"; there are no roles.

### Database objects added (approved)
`sql/04_bi_functions.sql` and `sql/06_bi_pivot.sql` add nine read-only `bi_*` SQL functions (`security invoker`, executable by `authenticated` only). They only SELECT from the existing tables. Remove them with `sql/05_bi_functions_rollback.sql`.

### Permissions (for review)
- Existing RLS: each star table has one `SELECT` policy for `authenticated`; `anon` has no table grants. Verified: signed-out calls are denied.
- Earlier in this project a cleanup migration (`vanguard_09_revoke_anon_defaults`) removed `anon` grants on these tables. Signed-in access is unaffected; the original default ACLs can be restored if the instructor's setup needed anon access.
- `authenticated` still holds INSERT/UPDATE/DELETE grants, but RLS has no such policies, so writes are denied.
- Any user in Supabase Auth can read all sales data. Turn off public sign-ups in Authentication settings if only invited users should have access.

### Run
```
cp .env.example .env.local   # set VITE_SUPABASE_URL and the publishable key
npm install
npm run dev
```
Only the publishable key is used in the browser.

## Running the SQL scripts

1. In the Supabase SQL editor, run `sql/01_star_schema.sql` (safe to re-run: `create table if not exists`).
2. Run `sql/03_verify.sql` and check that the duplicate, null and orphan counts are 0.
3. Run each query in `sql/02_scenarios.sql` and screenshot the results.

The earlier Vanguard operational app (13 extra tables) was removed at the owner's request; it remains in git history.

## Final examination additions

- **Midterm vs Final** (`/final`): the four midterm scenarios run on a 1,000-row midterm-size sample (`sales_id <= 1000`) and on the full warehouse, with side-by-side charts, a figures table and an automatic root-cause explanation.
- **Data Mining** (`/mining`): anomaly detection (z-score, IQR, modified z/MAD, discount-rate z) per product group, with evaluation metrics, threshold sensitivity, flagged lines and recommendations.
- New read-only `security invoker` functions in `sql/07_final_exam_functions.sql` (`bi_mining_*`, `bi_scenario_compare`, `bi_scenario_monthly`), granted to `authenticated` only. Rollback lines are in `sql/05_bi_functions_rollback.sql`.
- No tables, columns or rows were changed. **No rows were inserted**, so the warehouse still has 16,000 fact rows, and the original midterm snapshot is not stored, so the "midterm" side is a sample (see the note on the page).
