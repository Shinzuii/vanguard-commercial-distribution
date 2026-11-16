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

## Running it

1. In the Supabase SQL editor, run `sql/01_star_schema.sql` (safe to re-run: `create table if not exists`).
2. Run `sql/03_verify.sql` and check that the duplicate, null and orphan counts are 0.
3. Run each query in `sql/02_scenarios.sql` and screenshot the results.

The earlier Vanguard application (a separate operational system) was removed from this repository and from the database. Its code remains in the git history.
