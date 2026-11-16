-- Four analytical scenarios from the midterm brief. Each has a detail view and a summary view.

-- 1. Gross sales above 3,000 for products, by product group
select sf.sales_id, pd.prod_grp_desc, pd.prod_desc, sf.gross_sales, sf.net_sales
  from sales_fact sf
  join product_dimension pd on sf.prod_key = pd.prod_key
 where sf.gross_sales > 3000
 order by sf.gross_sales desc;

select pd.prod_grp_desc,
       count(*)                       as high_value_orders,
       sum(sf.gross_sales)            as total_gross,
       round(avg(sf.net_sales), 2)    as avg_net,
       round(100.0 * sum(sf.gross_sales) / sum(sum(sf.gross_sales)) over (), 2) as pct_of_high_value
  from sales_fact sf
  join product_dimension pd on sf.prod_key = pd.prod_key
 where sf.gross_sales > 3000
 group by pd.prod_grp_desc
 order by total_gross desc;

-- 2. Account 'Crestview Capital' in September 2024
select sf.sales_id, ad.account_desc, td.month_year, sf.gross_sales, sf.net_sales
  from sales_fact sf
  join account_dimension ad on sf.account_key = ad.account_key
  join time_dimension td    on sf.time_key = td.time_key
 where ad.account_desc ilike '%Crestview Capital%' and td.month_year = '09-2024'
 order by sf.gross_sales desc;

select ad.account_desc, td.month_year,
       count(sf.sales_id) as total_transactions,
       sum(sf.net_sales)  as total_net_sales,
       sum(sf.gross_sales) as total_gross_sales
  from sales_fact sf
  join account_dimension ad on sf.account_key = ad.account_key
  join time_dimension td    on sf.time_key = td.time_key
 where ad.account_desc ilike '%Crestview Capital%' and td.month_year = '09-2024'
 group by ad.account_desc, td.month_year;

-- 3. Region 'North America - Central' in September (all years), with a running total of gross sales
select sf.sales_id, td.month_name, td.month_year, rd.region_desc, pd.prod_desc, sf.net_sales, sf.gross_sales,
       sum(sf.gross_sales) over (order by sf.gross_sales desc, sf.sales_id) as running_gross
  from sales_fact sf
  join time_dimension td   on sf.time_key = td.time_key
  join region_dimension rd on sf.region_key = rd.region_key
  join product_dimension pd on sf.prod_key = pd.prod_key
 where td.month_name = 'September' and rd.region_desc ilike '%North America%Central%'
 order by sf.gross_sales desc;

select rd.region_desc,
       count(*)                as transactions,
       sum(sf.net_sales)       as total_net_sales,
       sum(sf.gross_sales)     as total_gross_sales
  from sales_fact sf
  join time_dimension td   on sf.time_key = td.time_key
  join region_dimension rd on sf.region_key = rd.region_key
 where td.month_name = 'September' and rd.region_desc ilike '%North America%Central%'
 group by rd.region_desc;

-- 4. Vendor 'Pacific Rim Trade' supplying 'Office Furniture', ranked by gross sales within the vendor
select sf.sales_id, vd.vendor_desc, pd.prod_grp_desc, pd.prod_desc, sf.net_sales, sf.gross_sales,
       rank() over (partition by vd.vendor_desc order by sf.gross_sales desc) as rank_in_vendor
  from sales_fact sf
  join vendor_dimension vd  on sf.vend_key = vd.vend_key
  join product_dimension pd on sf.prod_key = pd.prod_key
 where vd.vendor_desc ilike '%Pacific Rim Trade%'
   and (pd.prod_grp_desc ilike '%Office Furniture%' or pd.prod_desc ilike '%Office Furniture%')
 order by sf.gross_sales desc;

select vd.vendor_desc,
       count(*)            as order_count,
       sum(sf.net_sales)   as combined_net,
       sum(sf.gross_sales) as combined_gross
  from sales_fact sf
  join vendor_dimension vd  on sf.vend_key = vd.vend_key
  join product_dimension pd on sf.prod_key = pd.prod_key
 where vd.vendor_desc ilike '%Pacific Rim Trade%'
   and (pd.prod_grp_desc ilike '%Office Furniture%' or pd.prod_desc ilike '%Office Furniture%')
 group by vd.vendor_desc;
