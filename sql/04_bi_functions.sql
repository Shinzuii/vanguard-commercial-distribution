-- Read-only analytics functions for the BI dashboard.
-- Approved by the project owner. They only SELECT from the existing star schema:
-- no tables, columns, constraints, indexes or data are changed.
-- All are SECURITY INVOKER, so the existing RLS policies ("authenticated read ...") still apply.
-- Rollback: sql/05_bi_functions_rollback.sql

-- Date filter convention: p_from / p_to are inclusive time_key values (1 = first month in time_dimension).

-- ---------- joined sales rows (for the Transactions table and drill-downs) ----------
create or replace function public.bi_sales_detail(p_from int, p_to int)
returns table (
  sales_id int, time_key int, month_year varchar, month_name varchar,
  prod_key int, prod_grp_desc varchar, prod_desc varchar,
  region_key int, region_desc varchar,
  account_key int, account_desc varchar,
  vend_key int, vendor_desc varchar,
  net_sales numeric, gross_sales numeric, discount numeric)
language sql stable security invoker set search_path = public as $$
  select sf.sales_id, sf.time_key, td.month_year, td.month_name,
         sf.prod_key, pd.prod_grp_desc, pd.prod_desc,
         sf.region_key, rd.region_desc,
         sf.account_key, ad.account_desc,
         sf.vend_key, vd.vendor_desc,
         sf.net_sales, sf.gross_sales, sf.gross_sales - sf.net_sales
    from sales_fact sf
    left join time_dimension td    on td.time_key = sf.time_key
    left join product_dimension pd on pd.prod_key = sf.prod_key
    left join region_dimension rd  on rd.region_key = sf.region_key
    left join account_dimension ad on ad.account_key = sf.account_key
    left join vendor_dimension vd  on vd.vend_key = sf.vend_key
   where sf.time_key between p_from and p_to
$$;

-- ---------- anomaly rules ----------
-- category: 'confirmed_error' (violates a basic data rule) | 'needs_review' (unusual, not necessarily wrong)
create or replace function public.bi_anomalies(p_from int, p_to int)
returns table (
  sales_id int, time_key int, month_year varchar,
  prod_desc varchar, prod_grp_desc varchar, region_desc varchar, account_desc varchar, vendor_desc varchar,
  net_sales numeric, gross_sales numeric,
  rule_code text, rule_label text, category text, severity text, severity_rank int, explanation text)
language sql stable security invoker set search_path = public as $$
  with base as (
    select sf.*, pd.prod_grp_key, pd.prod_grp_desc, pd.prod_desc, td.month_year,
           rd.region_desc, ad.account_desc, vd.vendor_desc,
           pd.prod_key is null as no_prod, td.time_key is null as no_time, rd.region_key is null as no_region,
           ad.account_key is null as no_acct, vd.vend_key is null as no_vend
      from sales_fact sf
      left join product_dimension pd on pd.prod_key = sf.prod_key
      left join time_dimension td    on td.time_key = sf.time_key
      left join region_dimension rd  on rd.region_key = sf.region_key
      left join account_dimension ad on ad.account_key = sf.account_key
      left join vendor_dimension vd  on vd.vend_key = sf.vend_key),
  grp as (  -- statistics over ALL history per product group, so thresholds do not move with the date filter
    select prod_grp_key, avg(net_sales) mu, nullif(stddev_samp(net_sales),0) sd
      from base group by prod_grp_key),
  dups as (
    select sales_id,
           count(*) over (partition by time_key, prod_key, region_key, account_key, vend_key, net_sales, gross_sales) n
      from sales_fact),
  flagged as (
    select b.*, g.mu, g.sd, d.n as dup_n
      from base b left join grp g using (prod_grp_key) join dups d using (sales_id)
     where b.time_key between p_from and p_to)
  select sales_id, time_key, month_year, prod_desc, prod_grp_desc, region_desc, account_desc, vendor_desc,
         net_sales, gross_sales, r.code, r.label, r.cat, r.sev,
         case r.sev when 'High' then 3 when 'Medium' then 2 else 1 end, r.expl
    from flagged f
    cross join lateral (values
      ('NET_GT_GROSS', 'Net sales exceed gross sales', 'confirmed_error', 'High',
         'sales_id ' || f.sales_id || ': net_sales ' || f.net_sales || ' is higher than gross_sales ' || f.gross_sales ||
         '. Net should not exceed gross, so this implies a negative discount or a data-entry error.',
         f.net_sales > f.gross_sales),
      ('NONPOS_GROSS', 'Gross sales zero or negative', 'confirmed_error', 'High',
         'gross_sales is ' || f.gross_sales || '. A sales line should have a positive gross amount.',
         f.gross_sales <= 0),
      ('NONPOS_NET', 'Net sales zero or negative', 'needs_review', 'Medium',
         'net_sales is ' || f.net_sales || ' while gross_sales is ' || f.gross_sales ||
         '. This may be a legitimate return or credit, or an error. Check the source document.',
         f.net_sales <= 0 and f.gross_sales > 0),
      ('ORPHAN_KEY', 'Missing dimension record', 'confirmed_error', 'High',
         'One or more keys have no matching dimension row (' ||
         concat_ws(', ', case when f.no_time then 'time_key' end, case when f.no_prod then 'prod_key' end,
                   case when f.no_region then 'region_key' end, case when f.no_acct then 'account_key' end,
                   case when f.no_vend then 'vend_key' end) || ').',
         f.no_time or f.no_prod or f.no_region or f.no_acct or f.no_vend),
      ('DUP_LINE', 'Possible duplicate line', 'needs_review', 'Medium',
         f.dup_n || ' rows share the same month, product, region, account, vendor and amounts. Could be a double load or a genuine repeat order.',
         f.dup_n > 1),
      ('OUTLIER_NET', 'Unusually large net sales for its product group', 'needs_review',
         case when f.net_sales > f.mu + 5 * f.sd then 'High' else 'Medium' end,
         'net_sales ' || f.net_sales || ' is ' || round(((f.net_sales - f.mu) / f.sd)::numeric, 1) ||
         ' standard deviations above the average (' || round(f.mu, 2) || ') for ' || f.prod_grp_desc ||
         '. Unusual, but not necessarily wrong.',
         f.sd is not null and f.net_sales > f.mu + 3 * f.sd)
    ) as r(code, label, cat, sev, expl, hit)
   where r.hit
$$;

-- anomaly counts by rule
create or replace function public.bi_anomaly_summary(p_from int, p_to int)
returns table (rule_code text, rule_label text, category text, severity text, n bigint)
language sql stable security invoker set search_path = public as $$
  select rule_code, rule_label, category, severity, count(*)
    from bi_anomalies(p_from, p_to)
   group by 1,2,3,4
$$;

-- ---------- KPIs ----------
create or replace function public.bi_kpis(p_from int, p_to int)
returns table (
  transactions bigint, net_sales numeric, gross_sales numeric, discount numeric,
  active_accounts bigint, active_products bigint, active_vendors bigint, active_regions bigint,
  avg_net numeric, anomalies bigint, confirmed_errors bigint)
language sql stable security invoker set search_path = public as $$
  select count(*), coalesce(sum(net_sales),0), coalesce(sum(gross_sales),0),
         coalesce(sum(gross_sales - net_sales),0),
         count(distinct account_key), count(distinct prod_key), count(distinct vend_key), count(distinct region_key),
         coalesce(round(avg(net_sales),2),0),
         (select count(distinct a.sales_id) from bi_anomalies(p_from, p_to) a),
         (select count(distinct a.sales_id) from bi_anomalies(p_from, p_to) a where a.category = 'confirmed_error')
    from sales_fact where time_key between p_from and p_to
$$;

-- ---------- monthly trend (also anomaly counts per month) ----------
create or replace function public.bi_monthly(p_from int, p_to int)
returns table (
  time_key int, month_year varchar, month_name varchar,
  transactions bigint, net_sales numeric, gross_sales numeric, anomalies bigint)
language sql stable security invoker set search_path = public as $$
  select td.time_key, td.month_year, td.month_name,
         count(sf.sales_id), coalesce(sum(sf.net_sales),0), coalesce(sum(sf.gross_sales),0),
         coalesce(max(a.n), 0)
    from time_dimension td
    left join sales_fact sf on sf.time_key = td.time_key
    left join (select time_key, count(*) n from bi_anomalies(p_from, p_to) group by 1) a on a.time_key = td.time_key
   where td.time_key between p_from and p_to
   group by td.time_key, td.month_year, td.month_name
   order by td.time_key
$$;

-- ---------- breakdown by any dimension ----------
-- p_dim: product | group | region | account | vendor
create or replace function public.bi_breakdown(p_dim text, p_from int, p_to int)
returns table (label text, transactions bigint, net_sales numeric, gross_sales numeric)
language sql stable security invoker set search_path = public as $$
  select case p_dim
           when 'product' then pd.prod_desc
           when 'group'   then pd.prod_grp_desc
           when 'region'  then rd.region_desc
           when 'account' then ad.account_desc
           when 'vendor'  then vd.vendor_desc end::text,
         count(*), sum(sf.net_sales), sum(sf.gross_sales)
    from sales_fact sf
    left join product_dimension pd on pd.prod_key = sf.prod_key
    left join region_dimension rd  on rd.region_key = sf.region_key
    left join account_dimension ad on ad.account_key = sf.account_key
    left join vendor_dimension vd  on vd.vend_key = sf.vend_key
   where sf.time_key between p_from and p_to
     and p_dim in ('product','group','region','account','vendor')
   group by 1
$$;

-- ---------- the four midterm scenarios (same logic as sql/02_scenarios.sql) ----------
create or replace function public.bi_scenario_detail(p_id int)
returns table (
  sales_id int, month_year varchar, month_name varchar, account_desc varchar, region_desc varchar,
  vendor_desc varchar, prod_grp_desc varchar, prod_desc varchar,
  net_sales numeric, gross_sales numeric, running_gross numeric, rank_in_vendor bigint)
language sql stable security invoker set search_path = public as $$
  with j as (
    select sf.sales_id, td.month_year, td.month_name, ad.account_desc, rd.region_desc, vd.vendor_desc,
           pd.prod_grp_desc, pd.prod_desc, sf.net_sales, sf.gross_sales
      from sales_fact sf
      join time_dimension td    on td.time_key = sf.time_key
      join product_dimension pd on pd.prod_key = sf.prod_key
      join region_dimension rd  on rd.region_key = sf.region_key
      join account_dimension ad on ad.account_key = sf.account_key
      join vendor_dimension vd  on vd.vend_key = sf.vend_key),
  s as (
    select * from j where
      case p_id
        when 1 then gross_sales > 3000
        when 2 then account_desc ilike '%Crestview Capital%' and month_year = '09-2024'
        when 3 then month_name = 'September' and region_desc ilike '%North America%Central%'
        when 4 then vendor_desc ilike '%Pacific Rim Trade%'
                    and (prod_grp_desc ilike '%Office Furniture%' or prod_desc ilike '%Office Furniture%')
        else false end)
  select s.sales_id, s.month_year, s.month_name, s.account_desc, s.region_desc, s.vendor_desc,
         s.prod_grp_desc, s.prod_desc, s.net_sales, s.gross_sales,
         sum(s.gross_sales) over (order by s.gross_sales desc, s.sales_id),
         rank() over (partition by s.vendor_desc order by s.gross_sales desc)
    from s
$$;

create or replace function public.bi_scenario_summary(p_id int)
returns table (label text, transactions bigint, net_sales numeric, gross_sales numeric, pct_of_total numeric)
language sql stable security invoker set search_path = public as $$
  select case p_id when 1 then prod_grp_desc when 2 then account_desc || ' / ' || month_year
                   when 3 then region_desc when 4 then vendor_desc end::text,
         count(*), sum(net_sales), sum(gross_sales),
         round(100.0 * sum(gross_sales) / sum(sum(gross_sales)) over (), 2)
    from bi_scenario_detail(p_id)
   group by 1
$$;

-- ---------- permissions: signed-in users only ----------
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'bi\_%'
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
