-- Final-exam analysis helpers. Read-only: SECURITY INVOKER, SELECT only, authenticated only.
-- No tables, columns, constraints, indexes or rows are changed. Rollback: sql/05_bi_functions_rollback.sql.
-- "Midterm baseline" = the 1,000 rows with sales_id <= 1000. They reproduce the midterm report results, but their level differs from the rest (higher average net sale and discount rate), so they are not a random sample.

-- Scores every sales line with four statistical outlier detectors.
create or replace function public.bi_mining_scored()
returns table (
  sales_id int, time_key int, month_year varchar, prod_grp_desc varchar, prod_desc varchar,
  account_desc varchar, region_desc varchar, vendor_desc varchar,
  net_sales numeric, gross_sales numeric, discount_rate numeric,
  z_net numeric, mad_z numeric, disc_z numeric,
  flag_z boolean, flag_iqr boolean, flag_mad boolean, flag_disc boolean, methods int)
language sql stable security invoker set search_path = public as $$
  with j as (
    select sf.sales_id, sf.time_key, td.month_year, pd.prod_grp_key, pd.prod_grp_desc, pd.prod_desc,
           ad.account_desc, rd.region_desc, vd.vendor_desc, sf.net_sales, sf.gross_sales,
           case when sf.gross_sales > 0 then (sf.gross_sales - sf.net_sales) / sf.gross_sales end as dr
      from sales_fact sf
      left join time_dimension td    on td.time_key = sf.time_key
      left join product_dimension pd on pd.prod_key = sf.prod_key
      left join region_dimension rd  on rd.region_key = sf.region_key
      left join account_dimension ad on ad.account_key = sf.account_key
      left join vendor_dimension vd  on vd.vend_key = sf.vend_key),
  g as (
    select prod_grp_key, avg(net_sales::float8) mu, nullif(stddev_samp(net_sales::float8), 0) sd,
           percentile_cont(0.25) within group (order by net_sales::float8) q1,
           percentile_cont(0.5)  within group (order by net_sales::float8) med,
           percentile_cont(0.75) within group (order by net_sales::float8) q3
      from j group by 1),
  m as (
    select j.prod_grp_key, percentile_cont(0.5) within group (order by abs(j.net_sales::float8 - g.med)) mad
      from j join g using (prod_grp_key) group by 1),
  d as (select avg(dr::float8) dmu, nullif(stddev_samp(dr::float8), 0) dsd from j where dr is not null),
  s as (
    select j.*, (j.net_sales::float8 - g.mu) / g.sd as z,
           0.6745 * (j.net_sales::float8 - g.med) / nullif(m.mad, 0) as mz,
           (j.dr::float8 - d.dmu) / d.dsd as dz,
           (j.net_sales::float8 < g.q1 - 3 * (g.q3 - g.q1) or j.net_sales::float8 > g.q3 + 3 * (g.q3 - g.q1)) as iqr
      from j join g using (prod_grp_key) join m using (prod_grp_key) cross join d),
  f as (
    select s.*, coalesce(abs(z) > 3, false) fz, coalesce(iqr, false) fi, coalesce(abs(mz) > 3.5, false) fm, coalesce(abs(dz) > 3, false) fd from s)
  select sales_id, time_key, month_year, prod_grp_desc, prod_desc, account_desc, region_desc, vendor_desc, net_sales, gross_sales,
         round(dr::numeric, 4), round(z::numeric, 2), round(mz::numeric, 2), round(dz::numeric, 2), fz, fi, fm, fd,
         fz::int + fi::int + fm::int + fd::int
    from f
$$;

create or replace function public.bi_mining_flags()
returns table (
  sales_id int, time_key int, month_year varchar, prod_grp_desc varchar, prod_desc varchar,
  account_desc varchar, region_desc varchar, vendor_desc varchar,
  net_sales numeric, gross_sales numeric, discount_rate numeric,
  z_net numeric, mad_z numeric, disc_z numeric,
  flag_z boolean, flag_iqr boolean, flag_mad boolean, flag_disc boolean, methods int)
language sql stable security invoker set search_path = public as $$
  select * from bi_mining_scored() where methods > 0
$$;

-- Evaluation metrics as (metric, value) rows.
create or replace function public.bi_mining_metrics()
returns table (metric text, value numeric)
language sql stable security invoker set search_path = public as $$
  with sc as (select * from bi_mining_scored()),
  base as (  -- baseline thresholds learned from the 1,000-row midterm sample, applied to every row
    select pd.prod_grp_key, avg(sf.net_sales::float8) mu, nullif(stddev_samp(sf.net_sales::float8), 0) sd
      from sales_fact sf join product_dimension pd on pd.prod_key = sf.prod_key where sf.sales_id <= 1000 group by 1),
  dr as (
    select sf.sales_id, sf.sales_id <= 1000 as is_base, abs((sf.net_sales::float8 - b.mu) / b.sd) > 3 as flagged
      from sales_fact sf join product_dimension pd on pd.prod_key = sf.prod_key join base b on b.prod_grp_key = pd.prod_grp_key),
  k as (select (select count(*) from sc) n,
               count(*) filter (where flag_z) z, count(*) filter (where flag_iqr) i, count(*) filter (where flag_mad) m, count(*) filter (where flag_disc) d,
               count(*) filter (where flag_z and flag_iqr) zi, count(*) filter (where flag_z or flag_iqr) zi_u,
               count(*) filter (where flag_z and flag_mad) zm, count(*) filter (where flag_z or flag_mad) zm_u,
               count(*) filter (where flag_iqr and flag_mad) im, count(*) filter (where flag_iqr or flag_mad) im_u,
               count(*) filter (where methods >= 1) a1, count(*) filter (where methods >= 2) a2, count(*) filter (where methods >= 3) a3
          from sc)
  select 'total_rows', n from k union all
  select 'flagged_zscore', z from k union all select 'flagged_iqr', i from k union all select 'flagged_mad', m from k union all select 'flagged_discount', d from k union all
  select 'flagged_any', a1 from k union all select 'consensus_2plus', a2 from k union all select 'consensus_3plus', a3 from k union all
  select 'jaccard_z_iqr', round(zi::numeric / nullif(zi_u, 0), 3) from k union all
  select 'jaccard_z_mad', round(zm::numeric / nullif(zm_u, 0), 3) from k union all
  select 'jaccard_iqr_mad', round(im::numeric / nullif(im_u, 0), 3) from k union all
  select 'sens_z_2', count(*) from sc where abs(z_net) > 2 union all
  select 'sens_z_3', count(*) from sc where abs(z_net) > 3 union all
  select 'sens_z_4', count(*) from sc where abs(z_net) > 4 union all
  select 'sens_z_5', count(*) from sc where abs(z_net) > 5 union all
  select 'known_errors', count(*) from sc where net_sales > gross_sales union all
  select 'known_errors_caught', count(*) from sc where net_sales > gross_sales and methods > 0 union all
  select 'drift_base_rate_pct', round(100.0 * count(*) filter (where flagged) / nullif(count(*), 0), 3) from dr where is_base union all
  select 'drift_rest_rate_pct', round(100.0 * count(*) filter (where flagged) / nullif(count(*), 0), 3) from dr where not is_base
$$;

create or replace function public.bi_mining_groups()
returns table (prod_grp_desc text, n bigint, mean_net numeric, sd_net numeric, median_net numeric, flagged bigint, flag_rate_pct numeric)
language sql stable security invoker set search_path = public as $$
  select prod_grp_desc::text, count(*), round(avg(net_sales), 2), round(stddev_samp(net_sales), 2),
         round((percentile_cont(0.5) within group (order by net_sales::float8))::numeric, 2),
         count(*) filter (where methods > 0), round(100.0 * count(*) filter (where methods > 0) / count(*), 2)
    from bi_mining_scored() group by 1
$$;

-- Midterm (sales_id <= p_cutoff) vs Final (all rows) for one of the four scenarios, by product group.
create or replace function public.bi_scenario_compare(p_id int, p_cutoff int default 1000)
returns table (grp text, base_txns bigint, base_net numeric, base_gross numeric, final_txns bigint, final_net numeric, final_gross numeric,
               base_rank bigint, final_rank bigint, base_share numeric, final_share numeric)
language sql stable security invoker set search_path = public as $$
  with d as (select * from bi_scenario_detail(p_id)),
  f as (select prod_grp_desc::text g, count(*) t, sum(net_sales) n, sum(gross_sales) gr from d group by 1),
  b as (select prod_grp_desc::text g, count(*) t, sum(net_sales) n, sum(gross_sales) gr from d where sales_id <= p_cutoff group by 1)
  select f.g, coalesce(b.t, 0), coalesce(b.n, 0), coalesce(b.gr, 0), f.t, f.n, f.gr,
         case when b.g is not null then rank() over (order by b.gr desc nulls last) end,
         rank() over (order by f.gr desc),
         round(100 * coalesce(b.gr, 0) / nullif(sum(b.gr) over (), 0), 2), round(100 * f.gr / sum(f.gr) over (), 2)
    from f left join b on b.g = f.g
$$;

create or replace function public.bi_scenario_monthly(p_id int, p_cutoff int default 1000)
returns table (time_key int, month_year varchar, base_txns bigint, base_gross numeric, final_txns bigint, final_gross numeric)
language sql stable security invoker set search_path = public as $$
  select td.time_key, td.month_year,
         count(d.sales_id) filter (where d.sales_id <= p_cutoff), coalesce(sum(d.gross_sales) filter (where d.sales_id <= p_cutoff), 0),
         count(d.sales_id), coalesce(sum(d.gross_sales), 0)
    from time_dimension td left join bi_scenario_detail(p_id) d on d.month_year = td.month_year
   group by td.time_key, td.month_year
   order by td.time_key
$$;

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'bi\_mining%' or p.proname in ('bi_scenario_compare','bi_scenario_monthly'))
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
