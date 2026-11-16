-- Vanguard Commercial Distribution — anomaly detection engine
--
-- Every rule is a stand-alone, side-effect-free function private.cand_rNN() that returns the
-- records it considers anomalous ("candidates"), so each rule can be dry-run and unit-tested
-- (select * from private.cand_r05()). public.run_anomaly_scan() feeds the candidates of every
-- enabled rule through private.emit_candidates(), which inserts idempotently:
--   * a rule never opens a second live detection for the same record (partial unique index),
--   * dismissed detections stay suppressed,
--   * a resolved issue that appears again creates a new row linked via recurrence_of.
-- Thresholds come from public.system_settings (anomaly.*), so they are tunable without code changes.

create type private.anomaly_candidate as (
  severity       public.anomaly_severity,
  entity_type    text,
  entity_id      text,
  entity_label   text,
  title          text,
  description    text,
  expected_value text,
  actual_value   text,
  evidence       jsonb,
  occurred_at    timestamptz
);

create or replace function private.setting_num(p_key text, p_default numeric) returns numeric
language sql stable set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::numeric from public.system_settings s where s.key = p_key), p_default)
$$;

create or replace function private.fmt_money(p_amount numeric) returns text
language sql immutable set search_path = '' as $$
  select '$' || to_char(p_amount, 'FM999,999,999,990.00')
$$;

insert into public.anomaly_rules (rule_id, name, category, classification, description) values
  ('R01', 'Unusually large transaction',        'Transaction outlier',     'statistical_outlier', 'Completed payment far above the median and 99th percentile for its customer segment'),
  ('R02', 'Duplicate transaction reference',    'Duplicate reference',     'integrity_violation', 'Several transactions share the same payment reference'),
  ('R03', 'Abnormally high order quantity',     'Order quantity',          'statistical_outlier', 'Line quantity far above the median quantity ordered for that product'),
  ('R04', 'Negative or impossible stock',       'Inventory integrity',     'integrity_violation', 'Negative stock level, or a movement whose sign contradicts its type'),
  ('R05', 'Payment inconsistent with order',    'Payment reconciliation',  'integrity_violation', 'Net payments exceed the order total, or a cancelled order still carries net payments'),
  ('R06', 'Significantly overdue shipment',     'Shipment delay',          'business_rule',       'Open shipment well past its expected delivery date'),
  ('R07', 'Missing or inconsistent relationship','Data relationships',     'integrity_violation', 'Orders without items or shipments, subtotal not matching line items, shipments on pending/cancelled orders, stock not matching ledger'),
  ('R08', 'Unusual change in sales volume',     'Sales volume',            'statistical_outlier', 'Weekly category revenue deviating sharply from its trailing 8-week baseline'),
  ('R09', 'Deviation from product pricing',     'Pricing deviation',       'business_rule',       'Line unit price differs from the product list price by more than the allowed percentage'),
  ('R10', 'Repeated failed payment attempts',   'Failed payments',         'business_rule',       'Several failed payment attempts recorded against one order'),
  ('R11', 'Repeated line items',                'Repeated line items',     'integrity_violation', 'The same product appears on more than one line of an order'),
  ('R12', 'Unexpected inventory adjustment',    'Inventory adjustment',    'statistical_outlier', 'Large manual stock adjustment, or an adjustment recorded without a reason'),
  ('R13', 'Concentrated transaction burst',     'Transaction burst',       'statistical_outlier', 'Many transactions by one customer inside a short time window'),
  ('R14', 'Missing required business information','Missing information',  'integrity_violation', 'Customers, suppliers or products missing required fields')
on conflict (rule_id) do nothing;

-- ───────────────────────────── R01 unusually large transaction ─────────────────────────────
create or replace function private.cand_r01() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with base as (
    select t.id, t.reference, t.amount, t.created_at, t.method, o.id as order_id, o.order_number, c.segment
      from transactions t
      join orders o on o.id = t.order_id
      join customers c on c.id = o.customer_id
     where t.status = 'completed' and t.type = 'payment'),
  stats as (
    select segment, (percentile_cont(0.5)  within group (order by amount))::numeric as med,
                    (percentile_cont(0.99) within group (order by amount))::numeric as p99, count(*) as n
      from base group by segment)
  select (case when b.amount / s.med >= private.setting_num('anomaly.large_txn_multiple', 8) * 2.5 then 'high' else 'medium' end)::anomaly_severity,
         'transaction', b.id::text, b.reference,
         'Unusually large payment',
         format('Payment %s of %s is %sx the median %s payment (%s).', b.reference, private.fmt_money(b.amount),
                round(b.amount / s.med, 1), replace(b.segment::text, '_', ' '), private.fmt_money(s.med)),
         private.fmt_money(s.med) || ' (segment median)', private.fmt_money(b.amount),
         jsonb_build_object('segment', b.segment, 'segment_median', round(s.med, 2), 'segment_p99', round(s.p99, 2),
                            'ratio_to_median', round(b.amount / s.med, 2), 'order_id', b.order_id,
                            'order_number', b.order_number, 'method', b.method),
         b.created_at
    from base b join stats s on s.segment = b.segment
   where s.n >= 30
     and b.amount > s.med * private.setting_num('anomaly.large_txn_multiple', 8)
     and b.amount > s.p99 * 1.25
$$;

-- ───────────────────────────── R02 duplicate transaction reference ─────────────────────────────
create or replace function private.cand_r02() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with d as (
    select reference, count(*) as n, array_agg(id order by created_at, id) as ids, sum(amount) as total,
           count(distinct order_id) as order_count, min(created_at) as first_at, max(created_at) as last_at,
           count(*) filter (where status = 'completed' and type = 'payment') as completed
      from transactions group by reference having count(*) > 1)
  select (case when d.order_count = 1 and d.completed > 1 then 'critical' else 'high' end)::anomaly_severity,
         'transaction', d.ids[1]::text, d.reference,
         'Duplicate transaction reference',
         format('%s transactions share reference %s across %s order(s), totalling %s.', d.n, d.reference, d.order_count, private.fmt_money(d.total)),
         '1 transaction per reference', d.n || ' transactions',
         jsonb_build_object('reference', d.reference, 'transaction_ids', d.ids, 'count', d.n,
                            'total_amount', d.total, 'distinct_orders', d.order_count,
                            'completed_payments', d.completed, 'first_at', d.first_at, 'last_at', d.last_at),
         d.last_at
    from d
$$;

-- ───────────────────────────── R03 abnormally high quantity ─────────────────────────────
create or replace function private.cand_r03() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with med as (
    select product_id, (percentile_cont(0.5) within group (order by quantity))::numeric as m
      from order_items group by product_id),
  lim as (
    select m.product_id, m.m,
           greatest(m.m * private.setting_num('anomaly.high_qty_multiple', 6),
                    private.setting_num('anomaly.high_qty_min_units', 50)) as threshold
      from med m),
  cand as (
    select distinct on (i.order_id) i.order_id, o.order_number, o.order_date, i.quantity, p.sku, p.name, l.m, l.threshold
      from order_items i
      join lim l on l.product_id = i.product_id
      join orders o on o.id = i.order_id
      join products p on p.id = i.product_id
     where i.quantity > l.threshold
     order by i.order_id, i.quantity desc)
  select (case when c.quantity >= c.threshold * 3 then 'high' else 'medium' end)::anomaly_severity,
         'order', c.order_id::text, c.order_number,
         'Abnormally high order quantity',
         format('Order %s has %s units of %s; the typical line for this product is %s units.', c.order_number, c.quantity, c.sku, round(c.m)),
         round(c.m) || ' units (median)', c.quantity || ' units',
         jsonb_build_object('sku', c.sku, 'product_name', c.name, 'quantity', c.quantity,
                            'median_quantity', c.m, 'threshold', c.threshold),
         c.order_date
    from cand c
$$;

-- ───────────────────────────── R04 negative or impossible stock ─────────────────────────────
create or replace function private.cand_r04() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  select 'critical'::anomaly_severity, 'product', p.id::text, p.sku,
         'Negative stock level',
         format('%s (%s) shows %s units on hand.', p.sku, p.name, p.stock_quantity),
         '0 or more units', p.stock_quantity || ' units',
         jsonb_build_object('sku', p.sku, 'stock_quantity', p.stock_quantity, 'reorder_level', p.reorder_level),
         coalesce((select max(m.created_at) from inventory_movements m where m.product_id = p.id), p.updated_at)
    from products p where p.stock_quantity < 0
  union all
  select 'high'::anomaly_severity, 'inventory_movement', m.id::text, p.sku,
         'Impossible stock movement',
         format('A %s movement of %s units was posted for %s.', m.movement_type, m.quantity_delta, p.sku),
         case when m.movement_type = 'sale' then 'negative quantity' else 'positive quantity' end,
         m.quantity_delta || ' units',
         jsonb_build_object('product_id', m.product_id, 'sku', p.sku, 'movement_type', m.movement_type,
                            'quantity_delta', m.quantity_delta, 'location', m.location),
         m.created_at
    from inventory_movements m join products p on p.id = m.product_id
   where (m.movement_type = 'sale' and m.quantity_delta > 0)
      or (m.movement_type in ('receipt', 'return') and m.quantity_delta < 0)
$$;

-- ───────────────────────────── R05 payment inconsistent with order total ─────────────────────────────
create or replace function private.cand_r05() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with paid as (
    select o.id, o.order_number, o.status, o.total_amount, o.order_date,
           coalesce(sum(case when t.type = 'payment' then t.amount else -t.amount end) filter (where t.status = 'completed'), 0) as net,
           max(t.created_at) filter (where t.status = 'completed') as last_tx
      from orders o join transactions t on t.order_id = o.id group by o.id)
  select (case when p.status = 'cancelled' then 'medium'
               when p.net >= p.total_amount * 1.5 then 'critical' else 'high' end)::anomaly_severity,
         'order', p.id::text, p.order_number,
         case when p.status = 'cancelled' then 'Payment received on cancelled order' else 'Payments exceed order total' end,
         case when p.status = 'cancelled'
              then format('Cancelled order %s still carries %s in net completed payments.', p.order_number, private.fmt_money(p.net))
              else format('Order %s total is %s but net completed payments are %s.', p.order_number, private.fmt_money(p.total_amount), private.fmt_money(p.net)) end,
         case when p.status = 'cancelled' then '$0.00' else private.fmt_money(p.total_amount) end, private.fmt_money(p.net),
         jsonb_build_object('order_total', p.total_amount, 'net_paid', p.net, 'difference', round(p.net - p.total_amount, 2),
                            'order_status', p.status),
         coalesce(p.last_tx, p.order_date)
    from paid p
   where (p.status <> 'cancelled' and p.net > p.total_amount + 0.01) or (p.status = 'cancelled' and p.net > 0)
$$;

-- ───────────────────────────── R06 significantly overdue shipment ─────────────────────────────
create or replace function private.cand_r06() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  select (case when d.days > 30 then 'critical' when d.days > 14 then 'high' else 'medium' end)::anomaly_severity,
         'shipment', d.id::text, d.shipment_number,
         'Significantly overdue shipment',
         format('Shipment %s (order %s) is %s days past its expected delivery date of %s and is still %s.',
                d.shipment_number, d.order_number, d.days, d.expected_delivery_date, replace(d.status::text, '_', ' ')),
         'delivered by ' || d.expected_delivery_date, 'not delivered (' || d.days || ' days late)',
         jsonb_build_object('carrier', d.carrier, 'status', d.status, 'expected_delivery_date', d.expected_delivery_date,
                            'days_overdue', d.days, 'order_id', d.order_id, 'order_number', d.order_number,
                            'dispatched_at', d.dispatched_at),
         ((d.expected_delivery_date + 1)::timestamp at time zone 'UTC')
    from (select s.*, o.order_number, current_date - s.expected_delivery_date as days
            from shipments s join orders o on o.id = s.order_id
           where s.status in ('pending', 'in_transit', 'delayed')
             and s.expected_delivery_date < current_date - private.setting_num('anomaly.overdue_days', 7)::integer) d
$$;

-- ───────────────────────────── R07 missing or inconsistent relationships ─────────────────────────────
create or replace function private.cand_r07() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with x as (
    select o.id, o.order_number, o.status, o.order_date, o.subtotal_amount,
           coalesce(i.s, 0) as items_sum, coalesce(i.n, 0) as item_count,
           exists (select 1 from shipments s where s.order_id = o.id) as has_shipment
      from orders o
      left join lateral (select sum(line_total) as s, count(*) as n from order_items where order_id = o.id) i on true)
  select (case when x.item_count > 0 and abs(x.subtotal_amount - x.items_sum) > 0.005 then 'high'
               when x.status in ('shipped', 'delivered') and not x.has_shipment then 'high' else 'medium' end)::anomaly_severity,
         'order', x.id::text, x.order_number,
         case when x.item_count > 0 and abs(x.subtotal_amount - x.items_sum) > 0.005 then 'Order subtotal does not match line items'
              when x.status in ('shipped', 'delivered') and not x.has_shipment then 'Shipped order has no shipment record'
              else 'Order has no line items' end,
         case when x.item_count > 0 and abs(x.subtotal_amount - x.items_sum) > 0.005
                then format('Order %s stores a subtotal of %s but its line items add up to %s.', x.order_number, private.fmt_money(x.subtotal_amount), private.fmt_money(x.items_sum))
              when x.status in ('shipped', 'delivered') and not x.has_shipment
                then format('Order %s is %s but has no shipment record.', x.order_number, x.status)
              else format('Order %s (%s) has no line items.', x.order_number, x.status) end,
         case when x.item_count > 0 then private.fmt_money(x.items_sum) else 'at least 1 line item' end,
         case when x.item_count > 0 then private.fmt_money(x.subtotal_amount) else '0 line items' end,
         jsonb_build_object('order_status', x.status, 'item_count', x.item_count, 'stored_subtotal', x.subtotal_amount,
                            'line_items_total', x.items_sum, 'has_shipment', x.has_shipment),
         x.order_date
    from x
   where (x.item_count = 0 and x.status <> 'cancelled')
      or (x.item_count > 0 and abs(x.subtotal_amount - x.items_sum) > 0.005)
      or (x.status in ('shipped', 'delivered') and not x.has_shipment)
  union all
  select 'medium'::anomaly_severity, 'shipment', s.id::text, s.shipment_number,
         'Shipment inconsistent with order status',
         format('Shipment %s is %s but order %s is %s.', s.shipment_number, replace(s.status::text, '_', ' '), o.order_number, o.status),
         'order shipped, delivered or processing', 'order ' || o.status,
         jsonb_build_object('shipment_status', s.status, 'order_status', o.status, 'order_id', o.id, 'order_number', o.order_number),
         coalesce(s.dispatched_at, s.created_at)
    from shipments s join orders o on o.id = s.order_id
   where s.status in ('in_transit', 'delivered', 'delayed') and o.status in ('pending', 'cancelled')
  union all
  select 'high'::anomaly_severity, 'product', p.id::text, p.sku,
         'Stock does not match movement ledger',
         format('%s shows %s units but its movement ledger adds up to %s.', p.sku, p.stock_quantity, l.s),
         l.s || ' units (ledger)', p.stock_quantity || ' units',
         jsonb_build_object('sku', p.sku, 'stock_quantity', p.stock_quantity, 'ledger_total', l.s),
         p.updated_at
    from products p
    cross join lateral (select coalesce(sum(m.quantity_delta), 0) as s from inventory_movements m where m.product_id = p.id) l
   where p.stock_quantity <> l.s
$$;

-- ───────────────────────────── R08 unusual change in sales volume ─────────────────────────────
create or replace function private.cand_r08() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with this_week as (select date_trunc('week', now()) as w0),
  weeks as (
    select generate_series(t.w0 - interval '20 weeks', t.w0 - interval '1 week', interval '1 week') as w from this_week t),
  cats as (select distinct category from products),
  rev as (
    select p.category, date_trunc('week', o.order_date) as w, sum(i.line_total) as revenue
      from orders o
      join order_items i on i.order_id = o.id
      join products p on p.id = i.product_id, this_week t
     where o.status in ('confirmed', 'processing', 'shipped', 'delivered')
       and o.order_date >= t.w0 - interval '20 weeks' and o.order_date < t.w0
     group by 1, 2),
  grid as (
    select c.category, k.w, coalesce(r.revenue, 0) as revenue
      from cats c cross join weeks k left join rev r on r.category = c.category and r.w = k.w),
  roll as (
    select g.*, avg(g.revenue) over rw as mean, stddev_samp(g.revenue) over rw as sd, count(*) over rw as n
      from grid g
    window rw as (partition by g.category order by g.w rows between 8 preceding and 1 preceding))
  select (case when abs(r.revenue - r.mean) / r.sd >= 5 then 'high' else 'medium' end)::anomaly_severity,
         'category', r.category || ' @ ' || to_char(r.w, 'YYYY-MM-DD'), r.category,
         case when r.revenue > r.mean then 'Unusual sales spike' else 'Unusual sales drop' end,
         format('%s revenue for the week of %s was %s versus a trailing 8-week average of %s (%s%%, %s standard deviations).',
                r.category, to_char(r.w, 'YYYY-MM-DD'), private.fmt_money(r.revenue), private.fmt_money(r.mean),
                round((r.revenue - r.mean) / r.mean * 100), round(((r.revenue - r.mean) / r.sd)::numeric, 1)),
         private.fmt_money(r.mean) || ' (8-week avg)', private.fmt_money(r.revenue),
         jsonb_build_object('category', r.category, 'week_start', r.w::date, 'revenue', r.revenue,
                            'trailing_mean', round(r.mean, 2), 'trailing_stddev', round(r.sd, 2),
                            'z_score', round(((r.revenue - r.mean) / r.sd)::numeric, 2),
                            'change_pct', round((r.revenue - r.mean) / r.mean * 100, 1)),
         r.w + interval '7 days'
    from roll r, this_week t
   where r.w >= t.w0 - interval '6 weeks' and r.n >= 8 and r.sd > 0 and r.mean > 0
     and abs(r.revenue - r.mean) / r.sd >= private.setting_num('anomaly.volume_zscore', 3)
     and abs(r.revenue - r.mean) / r.mean * 100 >= private.setting_num('anomaly.volume_min_change_pct', 60)
$$;

-- ───────────────────────────── R09 deviation from product pricing ─────────────────────────────
create or replace function private.cand_r09() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with cand as (
    select distinct on (i.order_id) i.order_id, o.order_number, o.order_date, p.sku, i.unit_price, p.unit_price as list_price,
           (i.unit_price / p.unit_price - 1) * 100 as dev_pct
      from order_items i
      join products p on p.id = i.product_id
      join orders o on o.id = i.order_id
     where abs(i.unit_price / p.unit_price - 1) * 100 > private.setting_num('anomaly.price_deviation_pct', 20)
     order by i.order_id, abs(i.unit_price / p.unit_price - 1) desc)
  select (case when abs(c.dev_pct) >= 50 then 'high' else 'medium' end)::anomaly_severity,
         'order', c.order_id::text, c.order_number,
         'Unit price deviates from list price',
         format('Order %s bills %s at %s versus a list price of %s (%s%%).', c.order_number, c.sku,
                private.fmt_money(c.unit_price), private.fmt_money(c.list_price), round(c.dev_pct)),
         private.fmt_money(c.list_price) || ' (list)', private.fmt_money(c.unit_price),
         jsonb_build_object('sku', c.sku, 'unit_price', c.unit_price, 'list_price', c.list_price, 'deviation_pct', round(c.dev_pct, 1)),
         c.order_date
    from cand c
$$;

-- ───────────────────────────── R10 repeated failed payment attempts ─────────────────────────────
create or replace function private.cand_r10() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  select (case when f.n >= 6 then 'critical' else 'high' end)::anomaly_severity,
         'order', f.order_id::text, o.order_number,
         'Repeated failed payment attempts',
         format('%s failed payment attempts were recorded for order %s between %s and %s.', f.n, o.order_number,
                to_char(f.first_at, 'YYYY-MM-DD HH24:MI'), to_char(f.last_at, 'YYYY-MM-DD HH24:MI')),
         'fewer than ' || private.setting_num('anomaly.failed_payment_count', 3)::integer || ' failures', f.n || ' failures',
         jsonb_build_object('failed_attempts', f.n, 'reasons', f.reasons, 'attempted_amount', f.amount,
                            'first_failure', f.first_at, 'last_failure', f.last_at, 'order_number', o.order_number),
         f.last_at
    from (select t.order_id, count(*) as n, min(t.created_at) as first_at, max(t.created_at) as last_at,
                 max(t.amount) as amount, array_agg(distinct t.failure_reason) filter (where t.failure_reason is not null) as reasons
            from transactions t
           where t.status = 'failed' and t.type = 'payment'
           group by t.order_id
          having count(*) >= private.setting_num('anomaly.failed_payment_count', 3)) f
    join orders o on o.id = f.order_id
$$;

-- ───────────────────────────── R11 repeated line items ─────────────────────────────
create or replace function private.cand_r11() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with d as (
    select distinct on (i.order_id) i.order_id, i.product_id, count(*) as lines, sum(i.quantity) as qty
      from order_items i group by i.order_id, i.product_id having count(*) >= 2
     order by i.order_id, count(*) desc)
  select (case when d.lines >= 4 then 'high' else 'medium' end)::anomaly_severity,
         'order', d.order_id::text, o.order_number,
         'Repeated line items',
         format('Order %s lists %s on %s separate lines (%s units in total).', o.order_number, p.sku, d.lines, d.qty),
         '1 line per product', d.lines || ' lines',
         jsonb_build_object('sku', p.sku, 'lines', d.lines, 'total_quantity', d.qty),
         o.order_date
    from d join orders o on o.id = d.order_id join products p on p.id = d.product_id
$$;

-- ───────────────────────────── R12 unexpected inventory adjustments ─────────────────────────────
create or replace function private.cand_r12() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with st as (
    select coalesce((percentile_cont(0.5) within group (order by abs(quantity_delta)))::numeric, 0) as med
      from inventory_movements where movement_type = 'adjustment'),
  lim as (select greatest(private.setting_num('anomaly.adjustment_min_units', 100), st.med * 10) as threshold,
                 private.setting_num('anomaly.adjustment_min_units', 100) as base from st)
  select (case when abs(m.quantity_delta) >= l.base * 5 then 'high'
               when abs(m.quantity_delta) >= l.threshold then 'medium' else 'low' end)::anomaly_severity,
         'inventory_movement', m.id::text, p.sku,
         case when abs(m.quantity_delta) >= l.threshold then 'Unexpected inventory adjustment'
              else 'Inventory adjustment without a reason' end,
         case when abs(m.quantity_delta) >= l.threshold
              then format('A manual adjustment of %s units was posted for %s%s.', m.quantity_delta, p.sku,
                          case when nullif(btrim(coalesce(m.reason, '')), '') is null then ' with no reason recorded' else '' end)
              else format('A manual adjustment of %s units was posted for %s with no reason recorded.', m.quantity_delta, p.sku) end,
         'under ' || round(l.threshold) || ' units with a reason', m.quantity_delta || ' units',
         jsonb_build_object('product_id', m.product_id, 'sku', p.sku, 'quantity_delta', m.quantity_delta,
                            'reason', m.reason, 'threshold', l.threshold),
         m.created_at
    from inventory_movements m
    join products p on p.id = m.product_id
    cross join lim l
   where m.movement_type = 'adjustment'
     and (abs(m.quantity_delta) >= l.threshold or nullif(btrim(coalesce(m.reason, '')), '') is null)
$$;

-- ───────────────────────────── R13 concentrated transaction burst ─────────────────────────────
create or replace function private.cand_r13() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with e as (
    select t.id, t.reference, t.created_at, o.customer_id, c.company_name,
           count(*) over (partition by o.customer_id order by t.created_at
                          range between current row and make_interval(mins => private.setting_num('anomaly.burst_minutes', 15)::integer) following) as n_window,
           lag(t.created_at) over (partition by o.customer_id order by t.created_at) as prev_at
      from transactions t
      join orders o on o.id = t.order_id
      join customers c on c.id = o.customer_id)
  select (case when e.n_window >= private.setting_num('anomaly.burst_count', 5) * 2 then 'high' else 'medium' end)::anomaly_severity,
         'transaction', e.id::text, e.reference,
         'Burst of transactions',
         format('%s transactions by %s within %s minutes starting %s.', e.n_window, e.company_name,
                private.setting_num('anomaly.burst_minutes', 15)::integer, to_char(e.created_at, 'YYYY-MM-DD HH24:MI')),
         'under ' || private.setting_num('anomaly.burst_count', 5)::integer || ' per window', e.n_window || ' transactions',
         jsonb_build_object('customer_id', e.customer_id, 'customer', e.company_name, 'transactions_in_window', e.n_window,
                            'window_minutes', private.setting_num('anomaly.burst_minutes', 15)::integer, 'window_start', e.created_at),
         e.created_at
    from e
   where e.n_window >= private.setting_num('anomaly.burst_count', 5)
     and (e.prev_at is null or e.created_at - e.prev_at > make_interval(mins => private.setting_num('anomaly.burst_minutes', 15)::integer))
$$;

-- ───────────────────────────── R14 missing required information ─────────────────────────────
create or replace function private.cand_r14() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  select 'low'::anomaly_severity, 'customer', c.id::text, c.customer_code,
         'Customer missing required information',
         format('Customer %s (%s) is missing: %s.', c.company_name, c.customer_code, array_to_string(c.missing, ', ')),
         'contact email, contact name and region', 'missing ' || array_to_string(c.missing, ', '),
         jsonb_build_object('missing_fields', c.missing), c.created_at
    from (select cu.*, array_remove(array[
                   case when nullif(btrim(coalesce(cu.contact_email, '')), '') is null then 'contact email' end,
                   case when nullif(btrim(coalesce(cu.contact_name, '')), '') is null then 'contact name' end,
                   case when cu.region is null then 'region' end]::text[], null) as missing
            from customers cu) c
   where cardinality(c.missing) > 0
  union all
  select 'low'::anomaly_severity, 'product', p.id::text, p.sku,
         'Product missing supplier',
         format('Product %s (%s) has no supplier assigned.', p.sku, p.name),
         'supplier assigned', 'missing supplier', jsonb_build_object('missing_fields', array['supplier']), p.created_at
    from products p where p.supplier_id is null
$$;

-- ───────────────────────────── emitter and scan ─────────────────────────────
create or replace function private.emit_candidates(p_rule text) returns integer
language plpgsql set search_path = public as $$
declare n integer;
begin
  if p_rule !~ '^R[0-9]{2}$' then
    raise exception 'Invalid rule id %', p_rule;
  end if;
  execute format($sql$
    insert into public.anomalies (rule_id, category, classification, severity, entity_type, entity_id, entity_label,
                                  title, description, expected_value, actual_value, evidence, occurred_at, recurrence_of)
    select r.rule_id, r.category, r.classification, q.severity, q.entity_type, q.entity_id, q.entity_label,
           q.title, q.description, q.expected_value, q.actual_value, q.evidence, q.occurred_at,
           (select a.id from public.anomalies a
             where a.rule_id = r.rule_id and a.entity_type = q.entity_type and a.entity_id = q.entity_id
               and a.status = 'resolved' order by a.detected_at desc limit 1)
      from private.%I() q
      cross join public.anomaly_rules r
     where r.rule_id = %L
    on conflict do nothing$sql$, 'cand_' || lower(p_rule), p_rule);
  get diagnostics n = row_count;
  return n;
end $$;

-- Runs every enabled rule (or the listed ones). Administrators, or trusted server contexts such
-- as pg_cron, only. Safe to run repeatedly.
create or replace function public.run_anomaly_scan(p_rules text[] default null)
returns table (out_rule_id text, out_inserted integer, out_ms integer)
language plpgsql set search_path = public as $$
declare
  r        record;
  v_run    bigint;
  v_n      integer;
  v_t0     timestamptz;
  v_total  integer := 0;
begin
  if not (private.is_service_context() or (select private.is_admin())) then
    raise exception 'Only administrators can run anomaly scans' using errcode = '42501';
  end if;
  insert into public.job_runs (job_name, status, triggered_by) values ('anomaly_scan', 'running', (select auth.uid()))
  returning id into v_run;
  for r in select ar.rule_id from public.anomaly_rules ar
            where ar.enabled and (p_rules is null or ar.rule_id = any (p_rules)) order by ar.rule_id loop
    v_t0 := clock_timestamp();
    v_n  := private.emit_candidates(r.rule_id);
    v_total := v_total + v_n;
    out_rule_id := r.rule_id; out_inserted := v_n;
    out_ms := (extract(epoch from clock_timestamp() - v_t0) * 1000)::integer;
    return next;
  end loop;
  update public.job_runs set status = 'success', finished_at = now(), details = jsonb_build_object('new_anomalies', v_total)
   where id = v_run;
end $$;

-- ───────────────────────────── grants ─────────────────────────────
grant execute on all functions in schema private to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.run_anomaly_scan(text[]) to authenticated;
