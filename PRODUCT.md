# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary audience is the course evaluator for CS Elective 1: Data Warehousing at Bicol University Polangui, joined by classmates during the project demo and defense. The student author, Emmanuel Olmedillo, builds, operates, and presents the app. Every visitor is a signed-in user; access is limited to accounts the project owner creates in Supabase.

## Product Purpose

A business-intelligence dashboard for sales analytics and data validation over a 16,000-row star-schema warehouse. It exists to demonstrate, live, that the warehouse can answer the course's four midterm scenarios and the final-examination anomaly-mining work without adding to or changing warehouse data. Success is a defensible demo: every figure is traceable to the loaded warehouse, and data-quality problems are visible rather than hidden.

## Positioning

Numbers are not a static mockup: every KPI, scenario result, and anomaly flag is computed live by read-only SQL functions over the real 16,000-row warehouse. Validation is a first-class analytical view — confirmed data errors are separated from records needing review, and nothing is labelled fraud.

## Operating Context

- Used in a course defense and demo, and as evidence in a written report; the dashboard can be printed or saved as PDF.
- Works from phone to desktop, in light and dark themes; a web manifest allows installing it to a home screen.
- Requires a network connection and a configured Supabase project; there is no offline mode.
- The midterm report was produced on roughly 1,000 rows; the full warehouse holds 16,000. The first 1,000 rows by `sales_id` reproduce the midterm results, and that is the documented baseline for the Midterm vs Final page.
- The app never inserts, updates, or deletes warehouse rows; analytics functions are read-only.

## Capabilities and Constraints

Confirmed pages: Dashboard (KPIs, monthly trend, flagged records, distributions, top 10s), Anomaly Monitor, Transactions (server-side search, sort, paging, filters, CSV export), Compare Periods, Discounts, Explore (region × product-group heatmap), Midterm Scenarios, Midterm vs Final, Data Mining, Dimensions, Account detail, and Record detail, plus login with password reset. Global search, a date-range filter, print/PDF, responsive layouts, and light/dark themes are part of the app.

Confirmed constraints:

- The warehouse schema and data stay untouched: no new tables, columns, constraints, indexes, or rows. Only read-only `bi_*` SQL functions, all `security invoker`.
- Supabase Auth is signed-in or not; there are no roles, review statuses, assignments, or notes for anomalies, because those would need a new table.
- Only the publishable key may appear in the browser; anonymous grants on the star tables were revoked; RLS is enabled with `SELECT`-only policies for `authenticated`.
- There are no order, customer, shipment, or inventory tables, so those metrics cannot be shown.
- Known data issue: four fact rows have `net_sales` above `gross_sales`; they remain as loaded and are flagged by the app.
- Public sign-ups are a Supabase setting; access should be limited to accounts created by the project owner.
- The four midterm scenarios and the final-examination mining evaluation are fixed course requirements, not optional features.
- The login "plans" and the hidden `/play` game are jokes and easter eggs, not product claims or real pricing.

## Brand Commitments

The product name is **Vanguard Commercial Distribution**. The course identity is part of the product: CS Elective 1: Data Warehousing, Bicol University Polangui, with author credit to Emmanuel Olmedillo (Shinzuii), BSCS 3B. The voice is plain, honest, and disclosure-forward about sample sizes, baselines, and missing labels; humour is confined to the login "Register" joke and the hidden game. A Ko-fi support link is part of the incumbent app and must not be mistaken for a real pricing tier.

## Evidence on Hand

- The real warehouse: `sales_fact` holds 16,000 rows; five dimensions cover 36 months, 50 products, 25 accounts, 15 vendors, and 10 regions; measures are `net_sales` and `gross_sales`.
- `sql/` holds the reference star-schema DDL, the four midterm scenario queries, key-integrity verification, dashboard functions, the pivot function, final-exam mining and comparison functions, and a rollback script.
- The README records the midterm results, the live anomaly counts (69 flagged: 4 confirmed errors, 65 needing review), and the documented limitation that the original midterm snapshot is not stored.
- No testimonials, customers, benchmarks, real subscription pricing, or deployment metrics exist. Do not fabricate them. The midterm report screenshots are not in the repository.

## Product Principles

1. **Show live evidence.** Every number should trace to the warehouse and a named query or SQL function; prefer live computation over hard-coded screenshots.
2. **Make data quality visible.** Validation and anomaly review are part of the product's argument, not a footer disclaimer.
3. **Preserve the course record.** The four midterm scenarios, the midterm-vs-final comparison, and the mining evaluation stay intact and reproducible.
4. **Read-only by design.** Never alter the warehouse to make a view easier; the constraint is part of the credibility.
5. **Disclose limits honestly.** State sample sizes, baselines, and missing labels; never upgrade "needs review" into "fraud" or imply production scale.

## Accessibility & Inclusion

No formal standard was specified. The incumbent app already provides skip-to-content navigation, visible focus outlines, labelled controls, `aria-live` status text, reduced-motion handling, card layouts for tables on phones, and light/dark themes. Future work should preserve these behaviours.
