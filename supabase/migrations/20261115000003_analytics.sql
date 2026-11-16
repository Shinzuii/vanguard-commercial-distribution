-- Vanguard Commercial Distribution — analytics views and RPCs
--
-- Reporting definitions used everywhere:
--   Booked revenue     = total_amount of orders in status confirmed / processing / shipped / delivered,
--                        dated by order_date. Pending and cancelled orders are excluded.
--   Net paid           = completed payments minus completed refunds for an order.
--   Outstanding        = max(order total - net paid, 0) for booked orders (all-time snapshot).
--   Pending shipments  = shipments in status pending / in_transit / delayed (current snapshot).
--   Inventory value    = sum(max(stock, 0) * unit_cost) (current snapshot).
-- Period metrics use [from, to] inclusive, UTC dates. Snapshot metrics ignore the period.
-- All views are security_invoker and all functions are SECURITY INVOKER, so RLS always applies.

-- ───────────────────────────── views ─────────────────────────────
-- Names only: lets analysts and viewers show reviewer/assignee names without reading profiles.
create view public.v_profile_names with (security_invoker = false) as
  select p.id, p.full_name, p.role
    from public.profiles p
   where p.is_active and (select private.is_member());

create view public.v_orders_list with (security_invoker = true) as
select o.id, o.order_number, o.status, o.order_date, o.required_date,
       o.subtotal_amount, o.discount_amount, o.tax_amount, o.shipping_amount, o.total_amount,
       o.customer_id, c.company_name as customer_name, c.region as customer_region,
       c.segment as customer_segment, o.assigned_to,
       coalesce(p.paid, 0) as paid_amount,
       case
         when o.status = 'cancelled'                         then 'not_applicable'
         when coalesce(p.paid, 0) <= 0                       then 'unpaid'
         when p.paid < o.total_amount - 0.005                then 'partial'
         when p.paid > o.total_amount + 0.005                then 'overpaid'
         else 'paid'
       end as payment_status,
       s.shipment_status, coalesce(s.shipment_count, 0) as shipment_count,
       (select count(*) from public.order_items i where i.order_id = o.id) as item_count
  from public.orders o
  join public.customers c on c.id = o.customer_id
  left join lateral (
    select sum(case when t.type = 'payment' then t.amount else -t.amount end) as paid
      from public.transactions t where t.order_id = o.id and t.status = 'completed') p on true
  left join lateral (
    select (array_agg(sh.status order by sh.created_at desc))[1]::text as shipment_status, count(*) as shipment_count
      from public.shipments sh where sh.order_id = o.id) s on true;

create view public.v_products_inventory with (security_invoker = true) as
select p.id, p.sku, p.name, p.category, p.supplier_id, s.name as supplier_name,
       p.unit_price, p.unit_cost, p.stock_quantity, p.reorder_level, p.is_active, p.created_at,
       greatest(p.stock_quantity, 0) * p.unit_cost as stock_value,
       (p.stock_quantity <= p.reorder_level) as is_low_stock,
       round((p.unit_price - p.unit_cost) / p.unit_price * 100, 1) as margin_pct
  from public.products p
  left join public.suppliers s on s.id = p.supplier_id;

create view public.v_customers_summary with (security_invoker = true) as
select c.id, c.customer_code, c.company_name, c.contact_name, c.contact_email, c.phone, c.region,
       c.country, c.city, c.segment, c.credit_limit, c.is_active, c.created_at,
       coalesce(s.order_count, 0) as order_count, coalesce(s.revenue, 0) as revenue, s.last_order_date
  from public.customers c
  left join lateral (
    select count(*) filter (where o.status <> 'cancelled') as order_count,
           sum(o.total_amount) filter (where o.status in ('confirmed','processing','shipped','delivered')) as revenue,
           max(o.order_date) as last_order_date
      from public.orders o where o.customer_id = c.id) s on true;

create view public.v_suppliers_summary with (security_invoker = true) as
select s.id, s.supplier_code, s.name, s.contact_name, s.contact_email, s.phone, s.country, s.city,
       s.status, s.lead_time_days, s.created_at,
       count(p.id) as product_count,
       coalesce(sum(greatest(p.stock_quantity, 0)), 0) as stock_units,
       coalesce(sum(greatest(p.stock_quantity, 0) * p.unit_cost), 0) as stock_value,
       count(p.id) filter (where p.stock_quantity <= p.reorder_level) as low_stock_count
  from public.suppliers s
  left join public.products p on p.supplier_id = s.id
 group by s.id;

create view public.v_transactions_list with (security_invoker = true) as
select t.id, t.reference, t.order_id, o.order_number, o.customer_id, c.company_name as customer_name,
       t.type, t.amount, t.method, t.status, t.attempt_number, t.failure_reason,
       t.created_at, t.processed_at, coalesce(d.n, 1) as reference_count
  from public.transactions t
  join public.orders o on o.id = t.order_id
  join public.customers c on c.id = o.customer_id
  left join (select reference, count(*) as n from public.transactions group by reference having count(*) > 1) d
         on d.reference = t.reference;

create view public.v_shipments_list with (security_invoker = true) as
select s.id, s.shipment_number, s.order_id, o.order_number, o.customer_id, c.company_name as customer_name,
       c.region as customer_region, s.carrier, s.tracking_number, s.status, s.dispatched_at,
       s.expected_delivery_date, s.delivered_at, s.created_at,
       case when s.status in ('pending', 'in_transit', 'delayed') and s.expected_delivery_date < current_date
            then current_date - s.expected_delivery_date else 0 end as days_overdue,
       case when s.delivered_at is not null and s.dispatched_at is not null
            then (s.delivered_at::date - s.dispatched_at::date) end as transit_days,
       case when s.delivered_at is not null and s.expected_delivery_date is not null
            then s.delivered_at::date <= s.expected_delivery_date end as delivered_on_time
  from public.shipments s
  join public.orders o on o.id = s.order_id
  join public.customers c on c.id = o.customer_id;

create view public.v_inventory_movements_list with (security_invoker = true) as
select m.id, m.product_id, p.sku, p.name as product_name, p.category, m.movement_type, m.quantity_delta,
       m.location, m.order_id, m.supplier_id, m.reason, m.created_by, m.created_at
  from public.inventory_movements m
  join public.products p on p.id = m.product_id;

create view public.v_anomalies_list with (security_invoker = true) as
select a.id, a.anomaly_number, 'ANM-' || lpad(a.anomaly_number::text, 6, '0') as code,
       a.rule_id, a.category, a.classification, a.severity, a.entity_type, a.entity_id, a.entity_label,
       a.title, a.description, a.expected_value, a.actual_value, a.evidence, a.status, a.assigned_to,
       n.full_name as assignee_name, a.resolution_notes, a.recurrence_of, a.occurred_at, a.detected_at,
       a.resolved_at, a.created_at, a.updated_at
  from public.anomalies a
  left join public.v_profile_names n on n.id = a.assigned_to;

-- ───────────────────────────── dashboard RPCs ─────────────────────────────
create or replace function public.dashboard_kpis(p_from date, p_to date) returns jsonb
language sql stable set search_path = public as $$
  with w as (
    select (p_from::timestamp at time zone 'UTC')                         as f,
           ((p_to + 1)::timestamp at time zone 'UTC')                     as t,
           ((p_from - (p_to - p_from + 1))::timestamp at time zone 'UTC') as pf
  ),
  cur as (
    select coalesce(sum(o.total_amount) filter (where o.status in ('confirmed','processing','shipped','delivered')), 0) as revenue,
           count(*) as orders, count(*) filter (where o.status = 'cancelled') as cancelled
      from public.orders o, w where o.order_date >= w.f and o.order_date < w.t),
  prv as (
    select coalesce(sum(o.total_amount) filter (where o.status in ('confirmed','processing','shipped','delivered')), 0) as revenue,
           count(*) as orders
      from public.orders o, w where o.order_date >= w.pf and o.order_date < w.f),
  paid as (
    select t.order_id, sum(case when t.type = 'payment' then t.amount else -t.amount end) as net
      from public.transactions t where t.status = 'completed' group by t.order_id),
  outstanding as (
    select coalesce(sum(greatest(o.total_amount - coalesce(p.net, 0), 0)), 0) as amount,
           count(*) filter (where o.total_amount - coalesce(p.net, 0) > 0.005) as orders
      from public.orders o left join paid p on p.order_id = o.id
     where o.status in ('confirmed','processing','shipped','delivered')),
  cust as (
    select count(*) filter (where is_active) as total,
           count(*) filter (where created_at >= w.f  and created_at < w.t) as new_cur,
           count(*) filter (where created_at >= w.pf and created_at < w.f) as new_prev
      from public.customers, w),
  prod as (
    select count(*) filter (where is_active) as total,
           count(*) filter (where is_active and stock_quantity <= reorder_level) as low_stock,
           coalesce(sum(greatest(stock_quantity, 0) * unit_cost), 0) as inventory_value
      from public.products),
  ship as (
    select count(*) filter (where status in ('pending','in_transit','delayed')) as pending,
           count(*) filter (where status in ('pending','in_transit','delayed') and expected_delivery_date < current_date) as overdue
      from public.shipments),
  anom as (
    select count(*) filter (where a.occurred_at >= w.f  and a.occurred_at < w.t)  as cur,
           count(*) filter (where a.occurred_at >= w.pf and a.occurred_at < w.f)  as prev,
           count(*) filter (where a.status in ('new','investigating')) as open_total,
           count(*) filter (where a.status in ('new','investigating') and a.severity in ('high','critical')) as open_high
      from public.anomalies a, w)
  select jsonb_build_object(
    'period',      jsonb_build_object('from', p_from, 'to', p_to,
                     'prev_from', (p_from - (p_to - p_from + 1)), 'prev_to', (p_from - 1)),
    'revenue',     jsonb_build_object('current', cur.revenue, 'previous', prv.revenue),
    'orders',      jsonb_build_object('current', cur.orders, 'previous', prv.orders, 'cancelled', cur.cancelled),
    'customers',   jsonb_build_object('total', cust.total, 'new_current', cust.new_cur, 'new_previous', cust.new_prev),
    'products',    jsonb_build_object('total', prod.total, 'low_stock', prod.low_stock),
    'inventory_value', prod.inventory_value,
    'shipments',   jsonb_build_object('pending', ship.pending, 'overdue', ship.overdue),
    'outstanding', jsonb_build_object('amount', outstanding.amount, 'orders', outstanding.orders),
    'anomalies',   jsonb_build_object('current', anom.cur, 'previous', anom.prev, 'open', anom.open_total, 'open_high', anom.open_high)
  )
  from cur, prv, outstanding, cust, prod, ship, anom
$$;

create or replace function public.dashboard_revenue_trend(p_from date, p_to date, p_bucket text default 'day')
returns table (bucket date, revenue numeric, orders bigint, cancelled bigint)
language plpgsql stable set search_path = public as $$
begin
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket must be day, week or month';
  end if;
  return query
  select b.d::date,
         coalesce(sum(o.total_amount) filter (where o.status in ('confirmed','processing','shipped','delivered')), 0),
         count(o.id), count(o.id) filter (where o.status = 'cancelled')
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) as b(d)
    left join public.orders o
      on o.order_date >= greatest(b.d at time zone 'UTC', p_from::timestamp at time zone 'UTC')
     and o.order_date <  least((b.d + ('1 ' || p_bucket)::interval) at time zone 'UTC', (p_to + 1)::timestamp at time zone 'UTC')
   group by b.d order by b.d;
end $$;

create or replace function public.dashboard_orders_by_status(p_from date, p_to date)
returns table (status text, orders bigint, amount numeric)
language sql stable set search_path = public as $$
  select o.status::text, count(*), coalesce(sum(o.total_amount), 0)
    from public.orders o
   where o.order_date >= (p_from::timestamp at time zone 'UTC') and o.order_date < ((p_to + 1)::timestamp at time zone 'UTC')
   group by o.status order by count(*) desc
$$;

create or replace function public.dashboard_sales_by_category(p_from date, p_to date)
returns table (category text, revenue numeric, units bigint, orders bigint)
language sql stable set search_path = public as $$
  select p.category, coalesce(sum(i.line_total), 0), coalesce(sum(i.quantity), 0), count(distinct o.id)
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join public.products p on p.id = i.product_id
   where o.status in ('confirmed','processing','shipped','delivered')
     and o.order_date >= (p_from::timestamp at time zone 'UTC') and o.order_date < ((p_to + 1)::timestamp at time zone 'UTC')
   group by p.category order by 2 desc
$$;

create or replace function public.dashboard_top_products(p_from date, p_to date, p_limit integer default 10)
returns table (product_id uuid, sku text, name text, category text, revenue numeric, units bigint)
language sql stable set search_path = public as $$
  select p.id, p.sku, p.name, p.category, sum(i.line_total), sum(i.quantity)::bigint
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join public.products p on p.id = i.product_id
   where o.status in ('confirmed','processing','shipped','delivered')
     and o.order_date >= (p_from::timestamp at time zone 'UTC') and o.order_date < ((p_to + 1)::timestamp at time zone 'UTC')
   group by p.id order by 5 desc limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;

create or replace function public.dashboard_revenue_by_region(p_from date, p_to date)
returns table (region text, revenue numeric, orders bigint, customers bigint)
language sql stable set search_path = public as $$
  select coalesce(c.region, 'Unassigned'), sum(o.total_amount), count(*), count(distinct o.customer_id)
    from public.orders o join public.customers c on c.id = o.customer_id
   where o.status in ('confirmed','processing','shipped','delivered')
     and o.order_date >= (p_from::timestamp at time zone 'UTC') and o.order_date < ((p_to + 1)::timestamp at time zone 'UTC')
   group by 1 order by 2 desc
$$;

create or replace function public.dashboard_inventory_levels()
returns table (category text, units bigint, stock_value numeric, products bigint, low_stock bigint)
language sql stable set search_path = public as $$
  select p.category, coalesce(sum(greatest(p.stock_quantity, 0)), 0)::bigint,
         coalesce(sum(greatest(p.stock_quantity, 0) * p.unit_cost), 0), count(*),
         count(*) filter (where p.stock_quantity <= p.reorder_level)
    from public.products p where p.is_active group by p.category order by 3 desc
$$;

create or replace function public.dashboard_inventory_trend(p_from date, p_to date, p_bucket text default 'week')
returns table (bucket date, inbound bigint, outbound bigint, adjustments bigint)
language plpgsql stable set search_path = public as $$
begin
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket must be day, week or month';
  end if;
  return query
  select b.d::date,
         coalesce(sum(m.quantity_delta) filter (where m.movement_type in ('receipt', 'return') and m.quantity_delta > 0), 0)::bigint,
         coalesce(-sum(m.quantity_delta) filter (where m.movement_type = 'sale'), 0)::bigint,
         coalesce(sum(m.quantity_delta) filter (where m.movement_type = 'adjustment'), 0)::bigint
    from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) as b(d)
    left join public.inventory_movements m
      on m.created_at >= greatest(b.d at time zone 'UTC', p_from::timestamp at time zone 'UTC')
     and m.created_at <  least((b.d + ('1 ' || p_bucket)::interval) at time zone 'UTC', (p_to + 1)::timestamp at time zone 'UTC')
   group by b.d order by b.d;
end $$;

create or replace function public.dashboard_shipment_performance(p_from date, p_to date) returns jsonb
language sql stable set search_path = public as $$
  with w as (select (p_from::timestamp at time zone 'UTC') as f, ((p_to + 1)::timestamp at time zone 'UTC') as t),
  s as (select sh.* from public.shipments sh, w where sh.created_at >= w.f and sh.created_at < w.t),
  by_status as (select status::text, count(*) as n from s group by status),
  d as (select count(*) filter (where status = 'delivered') as delivered,
               count(*) filter (where status = 'delivered' and delivered_at::date <= expected_delivery_date) as on_time,
               avg(delivered_at::date - dispatched_at::date) filter (where status = 'delivered') as avg_transit
          from s)
  select jsonb_build_object(
    'by_status', coalesce((select jsonb_agg(jsonb_build_object('status', status, 'count', n) order by n desc) from by_status), '[]'::jsonb),
    'delivered', d.delivered, 'on_time', d.on_time,
    'on_time_rate', case when d.delivered > 0 then round(d.on_time::numeric / d.delivered * 100, 1) end,
    'avg_transit_days', round(d.avg_transit, 1),
    'overdue_open', (select count(*) from public.shipments
                      where status in ('pending','in_transit','delayed') and expected_delivery_date < current_date)
  ) from d
$$;

-- Net outstanding balance at the end of each bucket: booked order totals to date minus
-- completed net payments to date (aggregate view; per-order overpayments are not clamped).
create or replace function public.dashboard_outstanding_trend(p_from date, p_to date, p_bucket text default 'week')
returns table (bucket date, billed numeric, collected numeric, outstanding numeric)
language plpgsql stable set search_path = public as $$
begin
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket must be day, week or month';
  end if;
  return query
  with b as (
    select g.d::date as d,
           (least((g.d + ('1 ' || p_bucket)::interval), (p_to + 1)::timestamp) at time zone 'UTC') as e
      from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) as g(d)),
  x as (
    select b.d,
           (select coalesce(sum(o.total_amount), 0) from public.orders o
             where o.status in ('confirmed','processing','shipped','delivered') and o.order_date < b.e) as billed,
           (select coalesce(sum(case when t.type = 'payment' then t.amount else -t.amount end), 0)
              from public.transactions t join public.orders o on o.id = t.order_id
             where t.status = 'completed' and coalesce(t.processed_at, t.created_at) < b.e
               and o.status in ('confirmed','processing','shipped','delivered')) as collected
      from b)
  select x.d, x.billed, x.collected, x.billed - x.collected from x order by x.d;
end $$;

create or replace function public.dashboard_anomaly_distribution(p_from date, p_to date)
returns table (severity text, category text, anomalies bigint)
language sql stable set search_path = public as $$
  select a.severity::text, a.category, count(*)
    from public.anomalies a
   where a.occurred_at >= (p_from::timestamp at time zone 'UTC') and a.occurred_at < ((p_to + 1)::timestamp at time zone 'UTC')
   group by 1, 2 order by 3 desc
$$;

create or replace function public.anomaly_stats(p_from date, p_to date, p_bucket text default 'week') returns jsonb
language plpgsql stable set search_path = public as $$
declare v jsonb;
begin
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'bucket must be day, week or month';
  end if;
  with w as (select (p_from::timestamp at time zone 'UTC') as f, ((p_to + 1)::timestamp at time zone 'UTC') as t),
  a as (select x.* from public.anomalies x, w where x.occurred_at >= w.f and x.occurred_at < w.t)
  select jsonb_build_object(
    'by_severity', coalesce((select jsonb_agg(jsonb_build_object('severity', severity, 'count', n))
                               from (select severity::text, count(*) n from a group by 1) s), '[]'::jsonb),
    'by_status',   coalesce((select jsonb_agg(jsonb_build_object('status', status, 'count', n))
                               from (select status::text, count(*) n from a group by 1) s), '[]'::jsonb),
    'open',     (select count(*) from a where status in ('new', 'investigating')),
    'resolved', (select count(*) from a where status in ('resolved', 'dismissed')),
    'top_categories', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'count', n) order by n desc)
                                  from (select category, count(*) n from a group by 1 order by 2 desc limit 8) s), '[]'::jsonb),
    'trend', coalesce((select jsonb_agg(jsonb_build_object('bucket', d::date, 'count', n) order by d)
                         from (select g.d, count(a.id) as n
                                 from generate_series(date_trunc(p_bucket, p_from::timestamp), p_to::timestamp, ('1 ' || p_bucket)::interval) g(d)
                                 left join a on a.occurred_at >= (g.d at time zone 'UTC')
                                            and a.occurred_at <  ((g.d + ('1 ' || p_bucket)::interval) at time zone 'UTC')
                                group by g.d) s), '[]'::jsonb),
    'avg_resolution_hours', (select round(avg(extract(epoch from (resolved_at - detected_at)) / 3600)::numeric, 1)
                               from a where status = 'resolved' and resolved_at is not null),
    'resolved_sample', (select count(*) from a where status = 'resolved' and resolved_at is not null)
  ) into v;
  return v;
end $$;

-- ───────────────────────────── global search ─────────────────────────────
create or replace function public.global_search(p_query text, p_limit integer default 5)
returns table (entity_type text, entity_id text, label text, sublabel text)
language plpgsql stable set search_path = public as $$
declare
  q   text := btrim(coalesce(p_query, ''));
  pat text;
  lim integer := least(greatest(coalesce(p_limit, 5), 1), 10);
  num bigint := -1;
begin
  if length(q) < 2 then
    return;
  end if;
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if q ~* '^(anm-?)?[0-9]{1,15}$' then
    num := regexp_replace(q, '\D', '', 'g')::bigint;
  end if;
  return query
  (select 'order'::text, o.id::text, o.order_number, c.company_name
     from public.orders o join public.customers c on c.id = o.customer_id
    where o.order_number ilike pat order by o.order_date desc limit lim)
  union all
  (select 'product'::text, p.id::text, p.sku, p.name
     from public.products p where p.sku ilike pat or p.name ilike pat order by p.sku limit lim)
  union all
  (select 'customer'::text, c.id::text, c.company_name, c.customer_code
     from public.customers c where c.company_name ilike pat or c.customer_code ilike pat order by c.company_name limit lim)
  union all
  (select 'transaction'::text, t.id::text, t.reference, t.status::text || ' · ' || t.amount::text
     from public.transactions t where t.reference ilike pat order by t.created_at desc limit lim)
  union all
  (select 'shipment'::text, s.id::text, s.shipment_number, s.carrier
     from public.shipments s where s.shipment_number ilike pat or s.tracking_number ilike pat order by s.created_at desc limit lim)
  union all
  (select 'anomaly'::text, a.id::text, 'ANM-' || lpad(a.anomaly_number::text, 6, '0'), a.category || ' · ' || a.severity::text
     from public.anomalies a
    where a.anomaly_number = num or a.category ilike pat or a.rule_id ilike pat
    order by a.detected_at desc limit lim);
end $$;

-- ───────────────────────────── admin operations ─────────────────────────────
-- Posts an adjustment to the inventory ledger (the stock trigger updates products) and audits it.
create or replace function public.adjust_inventory(p_product_id uuid, p_delta integer, p_reason text)
returns uuid language plpgsql set search_path = public as $$
declare
  v_stock integer;
  v_id    uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only administrators can adjust inventory' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'Adjustment quantity must be non-zero';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'A reason of at least 5 characters is required';
  end if;
  select stock_quantity into v_stock from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found';
  end if;
  if v_stock + p_delta < 0 then
    raise exception 'Adjustment would leave negative stock (current %, change %)', v_stock, p_delta;
  end if;
  insert into public.inventory_movements (product_id, movement_type, quantity_delta, reason, created_by)
  values (p_product_id, 'adjustment', p_delta, btrim(p_reason), (select auth.uid()))
  returning id into v_id;
  perform private.write_audit('inventory.adjust', 'products', p_product_id::text,
          jsonb_build_object('delta', p_delta, 'reason', btrim(p_reason), 'previous_stock', v_stock, 'movement_id', v_id));
  return v_id;
end $$;

-- Resyncs an order's stored subtotal/total from its line items.
create or replace function public.recalculate_order_totals(p_order_id uuid)
returns public.orders language plpgsql set search_path = public as $$
declare v public.orders;
begin
  if not (select private.is_admin()) then
    raise exception 'Only administrators can recalculate order totals' using errcode = '42501';
  end if;
  update public.orders o
     set subtotal_amount = coalesce((select sum(i.line_total) from public.order_items i where i.order_id = o.id), 0),
         total_amount = coalesce((select sum(i.line_total) from public.order_items i where i.order_id = o.id), 0)
                        - o.discount_amount + o.tax_amount + o.shipping_amount
   where o.id = p_order_id
   returning o.* into v;
  if not found then
    raise exception 'Order not found';
  end if;
  return v;
end $$;

-- Atomic status / assignment / note update for an anomaly (history rows come from triggers).
create or replace function public.review_anomaly(
  p_id uuid,
  p_status public.anomaly_status default null,
  p_set_assignee boolean default false,
  p_assigned_to uuid default null,
  p_note text default null,
  p_resolution text default null
) returns public.anomalies language plpgsql set search_path = public as $$
declare v public.anomalies;
begin
  if not (select private.is_analyst_or_admin()) then
    raise exception 'Not authorized to review anomalies' using errcode = '42501';
  end if;
  if p_status in ('resolved', 'dismissed') and length(btrim(coalesce(p_resolution, ''))) = 0 then
    raise exception 'A resolution explanation is required to resolve or dismiss an anomaly';
  end if;
  update public.anomalies a
     set status = coalesce(p_status, a.status),
         assigned_to = case when p_set_assignee then p_assigned_to else a.assigned_to end,
         resolution_notes = case when p_status in ('resolved', 'dismissed') then btrim(p_resolution) else a.resolution_notes end
   where a.id = p_id
   returning a.* into v;
  if not found then
    raise exception 'Anomaly not found';
  end if;
  if length(btrim(coalesce(p_note, ''))) > 0 then
    insert into public.anomaly_reviews (anomaly_id, reviewer_id, action, note)
    values (p_id, (select auth.uid()), 'note', btrim(p_note));
  end if;
  return v;
end $$;

-- Measured data-quality report for the System Health page. Structural problems (broken
-- references, formula mismatches, ledger drift, disabled RLS) are failures; business-data
-- inconsistencies that the anomaly engine tracks are warnings.
create or replace function public.admin_health_report() returns jsonb
language plpgsql set search_path = public as $$
declare
  v_counts   jsonb;
  v_total    bigint;
  v_checks   jsonb := '[]'::jsonb;
  v_n        bigint;
  v_n2       bigint;
  v_last     record;
begin
  if not (select private.is_admin()) then
    raise exception 'Only administrators can run the health report' using errcode = '42501';
  end if;

  select jsonb_object_agg(t, c) into v_counts from (
    select 'profiles' t, count(*) c from public.profiles union all
    select 'products', count(*) from public.products union all
    select 'customers', count(*) from public.customers union all
    select 'suppliers', count(*) from public.suppliers union all
    select 'orders', count(*) from public.orders union all
    select 'order_items', count(*) from public.order_items union all
    select 'inventory_movements', count(*) from public.inventory_movements union all
    select 'shipments', count(*) from public.shipments union all
    select 'transactions', count(*) from public.transactions union all
    select 'anomalies', count(*) from public.anomalies union all
    select 'anomaly_reviews', count(*) from public.anomaly_reviews union all
    select 'audit_logs', count(*) from public.audit_logs union all
    select 'system_settings', count(*) from public.system_settings) x;
  select coalesce(sum(value::bigint), 0) into v_total from jsonb_each_text(v_counts);

  -- dataset size target
  v_checks := v_checks || jsonb_build_object('key', 'record_target', 'label', 'Record count ≥ 15,000',
    'status', case when v_total >= 15000 then 'healthy' else 'failed' end,
    'value', v_total, 'detail', 'Total persisted rows across application tables');

  -- orphaned references
  select (select count(*) from public.order_items i where not exists (select 1 from public.orders o where o.id = i.order_id))
       + (select count(*) from public.order_items i where not exists (select 1 from public.products p where p.id = i.product_id))
       + (select count(*) from public.shipments s where not exists (select 1 from public.orders o where o.id = s.order_id))
       + (select count(*) from public.transactions t where not exists (select 1 from public.orders o where o.id = t.order_id))
       + (select count(*) from public.orders o where not exists (select 1 from public.customers c where c.id = o.customer_id))
       + (select count(*) from public.inventory_movements m where not exists (select 1 from public.products p where p.id = m.product_id))
    into v_n;
  v_checks := v_checks || jsonb_build_object('key', 'fk_integrity', 'label', 'Foreign-key integrity',
    'status', case when v_n = 0 then 'healthy' else 'failed' end, 'value', v_n, 'detail', 'Rows referencing a missing parent');

  -- duplicate business identifiers
  select (select count(*) from (select order_number from public.orders group by 1 having count(*) > 1) a)
       + (select count(*) from (select sku from public.products group by 1 having count(*) > 1) b)
       + (select count(*) from (select customer_code from public.customers group by 1 having count(*) > 1) c)
       + (select count(*) from (select supplier_code from public.suppliers group by 1 having count(*) > 1) d)
       + (select count(*) from (select shipment_number from public.shipments group by 1 having count(*) > 1) e)
    into v_n;
  v_checks := v_checks || jsonb_build_object('key', 'duplicate_ids', 'label', 'Duplicate business identifiers',
    'status', case when v_n = 0 then 'healthy' else 'failed' end, 'value', v_n,
    'detail', 'Order numbers, SKUs, customer/supplier codes and shipment numbers');

  select count(*) into v_n from (select reference from public.transactions group by 1 having count(*) > 1) x;
  v_checks := v_checks || jsonb_build_object('key', 'duplicate_references', 'label', 'Duplicate transaction references',
    'status', case when v_n = 0 then 'healthy' else 'warning' end, 'value', v_n,
    'detail', 'Reference values used by more than one transaction (tracked by rule R02)');

  select (select count(*) from public.customers where nullif(btrim(contact_email), '') is null or nullif(btrim(contact_name), '') is null or region is null)
       + (select count(*) from public.suppliers where nullif(btrim(contact_email), '') is null)
       + (select count(*) from public.products where supplier_id is null)
    into v_n;
  v_checks := v_checks || jsonb_build_object('key', 'missing_fields', 'label', 'Required business fields',
    'status', case when v_n = 0 then 'healthy' else 'warning' end, 'value', v_n,
    'detail', 'Customers without contact/region, suppliers without email, products without supplier');

  select count(*) into v_n from public.orders o
   where o.subtotal_amount <> coalesce((select sum(i.line_total) from public.order_items i where i.order_id = o.id), 0);
  v_checks := v_checks || jsonb_build_object('key', 'order_totals', 'label', 'Order subtotals match line items',
    'status', case when v_n = 0 then 'healthy' else 'warning' end, 'value', v_n,
    'detail', 'Orders whose stored subtotal differs from the sum of their line items');

  with paid as (
    select t.order_id, sum(case when t.type = 'payment' then t.amount else -t.amount end) as net
      from public.transactions t where t.status = 'completed' group by t.order_id)
  select count(*) filter (where o.status <> 'cancelled' and p.net > o.total_amount + 0.01),
         count(*) filter (where o.status = 'cancelled' and p.net > 0)
    into v_n, v_n2
    from public.orders o join paid p on p.order_id = o.id;
  v_checks := v_checks || jsonb_build_object('key', 'payment_reconciliation', 'label', 'Order-to-payment reconciliation',
    'status', case when v_n + v_n2 = 0 then 'healthy' else 'warning' end, 'value', v_n + v_n2,
    'detail', format('%s overpaid orders, %s cancelled orders still carrying net payments', v_n, v_n2));

  select count(*) into v_n from public.products p
   where p.stock_quantity <> coalesce((select sum(m.quantity_delta) from public.inventory_movements m where m.product_id = p.id), 0);
  v_checks := v_checks || jsonb_build_object('key', 'stock_ledger', 'label', 'Stock levels match movement ledger',
    'status', case when v_n = 0 then 'healthy' else 'failed' end, 'value', v_n,
    'detail', 'Products whose stock_quantity differs from the sum of their inventory movements');

  select count(*) into v_n from public.products where stock_quantity < 0;
  v_checks := v_checks || jsonb_build_object('key', 'negative_stock', 'label', 'Negative stock levels',
    'status', case when v_n = 0 then 'healthy' else 'warning' end, 'value', v_n, 'detail', 'Products with stock below zero (rule R04)');

  select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
     and c.relname in ('profiles','products','customers','suppliers','orders','order_items','inventory_movements','shipments',
                       'transactions','anomalies','anomaly_reviews','anomaly_rules','audit_logs','system_settings','job_runs');
  v_checks := v_checks || jsonb_build_object('key', 'rls_enabled', 'label', 'Row Level Security enabled',
    'status', case when v_n = 0 then 'healthy' else 'failed' end, 'value', v_n, 'detail', 'Application tables without RLS');

  -- tracked runs
  select * into v_last from public.job_runs where job_name = 'seed' and status = 'success' order by started_at desc limit 1;
  v_checks := v_checks || jsonb_build_object('key', 'last_seed', 'label', 'Last successful seed run',
    'status', case when v_last.id is null then 'not_checked' else 'healthy' end,
    'value', v_last.finished_at, 'detail', coalesce(v_last.details::text, 'No seed run has been recorded'));

  select * into v_last from public.job_runs where job_name = 'anomaly_scan' and status = 'success' order by started_at desc limit 1;
  v_checks := v_checks || jsonb_build_object('key', 'last_scan', 'label', 'Last successful anomaly scan',
    'status', case when v_last.id is null then 'not_checked'
                   when v_last.finished_at < now() - interval '7 days' then 'warning' else 'healthy' end,
    'value', v_last.finished_at, 'detail', coalesce(v_last.details::text, 'No scan has been recorded'));

  v_checks := v_checks || jsonb_build_object('key', 'app_errors', 'label', 'Recent application errors',
    'status', 'not_checked', 'value', null, 'detail', 'Client error collection is not configured');

  insert into public.job_runs (job_name, status, details, triggered_by, finished_at)
  values ('validation', 'success', jsonb_build_object('total_records', v_total), (select auth.uid()), now());

  return jsonb_build_object('generated_at', now(), 'total_records', v_total, 'table_counts', v_counts, 'checks', v_checks);
end $$;

-- ───────────────────────────── function grants ─────────────────────────────
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.dashboard_kpis(date, date), public.dashboard_revenue_trend(date, date, text),
  public.dashboard_orders_by_status(date, date), public.dashboard_sales_by_category(date, date),
  public.dashboard_top_products(date, date, integer), public.dashboard_revenue_by_region(date, date),
  public.dashboard_inventory_levels(), public.dashboard_inventory_trend(date, date, text),
  public.dashboard_shipment_performance(date, date), public.dashboard_outstanding_trend(date, date, text),
  public.dashboard_anomaly_distribution(date, date), public.anomaly_stats(date, date, text),
  public.global_search(text, integer), public.adjust_inventory(uuid, integer, text),
  public.recalculate_order_totals(uuid),
  public.review_anomaly(uuid, public.anomaly_status, boolean, uuid, text, text),
  public.admin_health_report()
to authenticated;

grant select on public.v_profile_names, public.v_orders_list, public.v_products_inventory,
  public.v_customers_summary, public.v_suppliers_summary, public.v_transactions_list,
  public.v_shipments_list, public.v_inventory_movements_list, public.v_anomalies_list to authenticated;
