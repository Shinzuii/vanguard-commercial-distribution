-- Removes only the read-only functions added by 04_bi_functions.sql. Data and tables are untouched.
drop function if exists public.bi_scenario_summary(int);
drop function if exists public.bi_scenario_detail(int);
drop function if exists public.bi_breakdown(text, int, int);
drop function if exists public.bi_monthly(int, int);
drop function if exists public.bi_kpis(int, int);
drop function if exists public.bi_anomaly_summary(int, int);
drop function if exists public.bi_anomalies(int, int);
drop function if exists public.bi_sales_detail(int, int);
drop function if exists public.bi_pivot(text, text, int, int, int, text);
drop function if exists public.bi_scenario_monthly(int, int);
drop function if exists public.bi_scenario_compare(int, int);
drop function if exists public.bi_mining_groups();
drop function if exists public.bi_mining_metrics();
drop function if exists public.bi_mining_flags();
drop function if exists public.bi_mining_scored();

-- Security hardening (migration revoke_write_grants_from_authenticated): the app only reads, so signed-in users
-- keep SELECT only on the star tables. Nothing to roll back here; re-grant manually only if writes are ever needed.
