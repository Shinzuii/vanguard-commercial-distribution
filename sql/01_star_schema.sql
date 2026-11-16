-- Star schema: sales analytics (CS Elective 1 midterm). Grain: one row per sales transaction line.
-- Live tables were created without constraints; this file documents the intended keys.
-- Verify constraints/orphans with sql/03_verify.sql.

create table if not exists public.time_dimension (
  time_key    integer primary key,
  month_year  varchar(10) not null,   -- e.g. '09-2024'
  month_name  varchar(20) not null    -- e.g. 'September'
);

create table if not exists public.product_dimension (
  prod_key       integer primary key,
  prod_grp_key   integer not null,     -- attribute hierarchy: group -> product
  prod_grp_desc  varchar(100) not null,
  prod_desc      varchar(100) not null
);

create table if not exists public.region_dimension (
  region_key   integer primary key,
  region_desc  varchar(50) not null
);

create table if not exists public.account_dimension (
  account_key   integer primary key,
  account_desc  varchar(100) not null   -- e.g. 'Crestview Capital (#ACC-1008)'
);

create table if not exists public.vendor_dimension (
  vend_key     integer primary key,
  vendor_desc  varchar(100) not null
);

create table if not exists public.sales_fact (
  sales_id     integer primary key,    -- degenerate identifier of the sales line
  time_key     integer not null references public.time_dimension,
  prod_key     integer not null references public.product_dimension,
  region_key   integer not null references public.region_dimension,
  account_key  integer not null references public.account_dimension,
  vend_key     integer not null references public.vendor_dimension,
  net_sales    numeric(12,2) not null,
  gross_sales  numeric(12,2) not null
);

create index if not exists sales_fact_time_idx    on public.sales_fact (time_key);
create index if not exists sales_fact_prod_idx    on public.sales_fact (prod_key);
create index if not exists sales_fact_region_idx  on public.sales_fact (region_key);
create index if not exists sales_fact_account_idx on public.sales_fact (account_key);
create index if not exists sales_fact_vend_idx    on public.sales_fact (vend_key);
