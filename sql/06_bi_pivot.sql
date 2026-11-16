-- One more read-only function (same rules as 04): SECURITY INVOKER, SELECT only, authenticated only.
-- Powers the heatmap, product-group drill-down and account drill-down. Rollback: see 05.
-- p_row: month | product | group | region | account | vendor.  p_col: same list or 'none'.
create or replace function public.bi_pivot(p_row text, p_col text, p_from int, p_to int, p_account int default null, p_group text default null)
returns table (row_label text, col_label text, transactions bigint, net_sales numeric, gross_sales numeric, row_sort int)
language sql stable security invoker set search_path = public as $$
  select r.lbl, c.lbl, count(*), sum(sf.net_sales), sum(sf.gross_sales), min(sf.time_key)
    from sales_fact sf
    left join time_dimension td    on td.time_key = sf.time_key
    left join product_dimension pd on pd.prod_key = sf.prod_key
    left join region_dimension rd  on rd.region_key = sf.region_key
    left join account_dimension ad on ad.account_key = sf.account_key
    left join vendor_dimension vd  on vd.vend_key = sf.vend_key
    cross join lateral (select case p_row when 'month' then td.month_year when 'product' then pd.prod_desc when 'group' then pd.prod_grp_desc
        when 'region' then rd.region_desc when 'account' then ad.account_desc when 'vendor' then vd.vendor_desc end::text as lbl) r
    cross join lateral (select case p_col when 'none' then 'All' when 'month' then td.month_year when 'product' then pd.prod_desc when 'group' then pd.prod_grp_desc
        when 'region' then rd.region_desc when 'account' then ad.account_desc when 'vendor' then vd.vendor_desc end::text as lbl) c
   where sf.time_key between p_from and p_to
     and (p_account is null or sf.account_key = p_account)
     and (p_group is null or pd.prod_grp_desc = p_group)
     and p_row in ('month','product','group','region','account','vendor')
     and p_col in ('none','month','product','group','region','account','vendor')
   group by 1, 2
$$;
revoke all on function public.bi_pivot(text,text,int,int,int,text) from public, anon;
grant execute on function public.bi_pivot(text,text,int,int,int,text) to authenticated;
