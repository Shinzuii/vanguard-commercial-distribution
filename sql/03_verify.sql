-- Data verification. Each row should read 0 except the row counts. Run after loading data.
select 'fact_rows' as check, count(*) as value from sales_fact
union all select 'dup_sales_id', count(*) - count(distinct sales_id) from sales_fact
union all select 'null_foreign_keys', count(*) from sales_fact
  where time_key is null or prod_key is null or region_key is null or account_key is null or vend_key is null
union all select 'orphan_time', count(*) from sales_fact f left join time_dimension d using (time_key) where d.time_key is null
union all select 'orphan_product', count(*) from sales_fact f left join product_dimension d using (prod_key) where d.prod_key is null
union all select 'orphan_region', count(*) from sales_fact f left join region_dimension d using (region_key) where d.region_key is null
union all select 'orphan_account', count(*) from sales_fact f left join account_dimension d using (account_key) where d.account_key is null
union all select 'orphan_vendor', count(*) from sales_fact f left join vendor_dimension d using (vend_key) where d.vend_key is null
union all select 'net_above_gross_rows', count(*) from sales_fact where net_sales > gross_sales;
