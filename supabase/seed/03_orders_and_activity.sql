-- Seed phase 3 — orders, line items, inventory ledger, shipments, transactions.
-- Idempotent: every row has a deterministic id / business key and ON CONFLICT DO NOTHING.
select set_config('app.skip_audit', 'on', false);

-- ───────────── orders (2,500) — totals are derived from the line items ─────────────
insert into public.orders (id, order_number, customer_id, status, order_date, required_date,
                           subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount, created_at)
select private.seed_uuid('order:' || b.order_number), b.order_number, b.customer_id, b.status, b.order_ts,
       (b.order_ts::date + 14),
       t.sub, d.disc, tx.tax, sh.ship, t.sub - d.disc + tx.tax + sh.ship,
       b.order_ts
  from private.seed_order_base() b
  join (select order_idx, sum(quantity * unit_price) as sub from private.seed_items() group by order_idx) t on t.order_idx = b.idx
  cross join lateral (
    select case when b.segment in ('enterprise', 'mid_market') and private.seed_rand('dc:' || b.idx) < 0.5
                then round((t.sub * (0.03 + 0.03 * private.seed_rand('dp:' || b.idx)))::numeric, 2) else 0::numeric end as disc) d
  cross join lateral (select round(((t.sub - d.disc) * 0.08)::numeric, 2) as tax) tx
  cross join lateral (select case when t.sub > 500 then 0::numeric else 25::numeric end as ship) sh
on conflict (order_number) do nothing;

-- customers cannot be created after their first order
update public.customers c
   set created_at = least(c.created_at, f.first_order - interval '1 day')
  from (select customer_id, min(order_date) as first_order from public.orders group by customer_id) f
 where f.customer_id = c.id and c.created_at > f.first_order - interval '1 day';

-- ───────────── order items ─────────────
insert into public.order_items (id, order_id, product_id, quantity, unit_price, created_at)
select private.seed_uuid('item:' || i.order_idx || ':' || i.product_idx),
       o.id, i.product_id, i.quantity, i.unit_price, o.order_date
  from private.seed_items() i
  join public.orders o on o.order_number = 'ORD-' || lpad(i.order_idx::text, 6, '0')
on conflict (id) do nothing;

-- ───────────── inventory ledger ─────────────
-- Sales: stock is allocated once an order is processing, shipped or delivered.
insert into public.inventory_movements (id, product_id, movement_type, quantity_delta, location, order_id, reason, created_at)
select private.seed_uuid('mov:sale:' || i.order_idx || ':' || i.product_idx), i.product_id, 'sale', -i.quantity, 'MAIN', o.id,
       'Order allocation', least(o.order_date + interval '1 day', now() - interval '10 minutes')
  from private.seed_items() i
  join public.orders o on o.order_number = 'ORD-' || lpad(i.order_idx::text, 6, '0')
 where o.status in ('processing', 'shipped', 'delivered')
on conflict (id) do nothing;

-- Receipts: three supplier deliveries per product. Each delivery is sized to cover the sales that
-- happen before the next one, so the running ledger balance never goes negative, and the last
-- delivery lands final stock on a per-product target (about 9% of products end up at or below
-- their reorder level).
insert into public.inventory_movements (id, product_id, movement_type, quantity_delta, location, supplier_id, reason, created_at)
select private.seed_uuid('mov:receipt:' || p.sku || ':' || r.n), p.id, 'receipt', r.qty, 'MAIN', p.supplier_id,
       'Supplier delivery', r.at
  from public.products p
  cross join lateral (
    select ((private.seed_anchor() - 545)::timestamp at time zone 'UTC' + interval '9 hours') as d1,
           ((private.seed_anchor() - 360)::timestamp at time zone 'UTC' + interval '9 hours') as d2,
           ((private.seed_anchor() - 170)::timestamp at time zone 'UTC' + interval '9 hours') as d3) d
  cross join lateral (
    select coalesce(sum(-m.quantity_delta) filter (where m.created_at < d.d2), 0) as s1,
           coalesce(sum(-m.quantity_delta) filter (where m.created_at >= d.d2 and m.created_at < d.d3), 0) as s2,
           coalesce(sum(-m.quantity_delta) filter (where m.created_at >= d.d3), 0) as s3
      from public.inventory_movements m where m.product_id = p.id and m.movement_type = 'sale') s
  cross join lateral (
    select case when private.seed_rand('low:' || p.sku) < 0.09
                then 3 + floor(private.seed_rand('lowq:' || p.sku) * greatest(p.reorder_level - 2, 1))::int
                else p.reorder_level * (2 + floor(private.seed_rand('hiq:' || p.sku) * 6)::int)
                     + floor(private.seed_rand('hiq2:' || p.sku) * 20)::int end as target) t
  cross join lateral (
    values (1, ceil(s.s1 * 1.1)::int + 10, d.d1),
           (2, ceil(s.s2 * 1.1)::int + 10, d.d2),
           (3, greatest(s.s3 + t.target - ceil((s.s1 + s.s2) * 0.1)::int - 20, 0)::int, d.d3)) as r(n, qty, at)
 where r.qty > 0
on conflict (id) do nothing;

-- Customer returns on about 1.5% of delivered lines.
insert into public.inventory_movements (id, product_id, movement_type, quantity_delta, location, order_id, reason, created_at)
select private.seed_uuid('mov:return:' || i.order_idx || ':' || i.product_idx), i.product_id, 'return',
       greatest(1, ceil(i.quantity * 0.3)::int), 'MAIN', o.id, 'Customer return', least(o.order_date + interval '12 days', now() - interval '5 minutes')
  from private.seed_items() i
  join public.orders o on o.order_number = 'ORD-' || lpad(i.order_idx::text, 6, '0')
 where o.status = 'delivered' and o.order_date < now() - interval '20 days'
   and private.seed_rand('ret:' || i.order_idx || ':' || i.product_idx) < 0.015
on conflict (id) do nothing;

-- Warehouse transfers (paired movements; net zero).
insert into public.inventory_movements (id, product_id, movement_type, quantity_delta, location, reason, created_at)
select private.seed_uuid('mov:transfer:' || k || ':' || side), p.id, 'transfer', case side when 'out' then -q.qty else q.qty end,
       case side when 'out' then 'MAIN' else 'WH-EAST' end, 'Rebalance to east warehouse',
       (private.seed_anchor() - (20 + floor(private.seed_rand('trd:' || k) * 280)::int))::timestamp at time zone 'UTC' + interval '10 hours'
  from generate_series(1, 30) k
  cross join (values ('out'), ('in')) as s(side)
  join public.products p on p.sku = private.seed_sku(1 + (k * 9) % 300)
  cross join lateral (select 5 + floor(private.seed_rand('trq:' || k) * 20)::int as qty) q
on conflict (id) do nothing;

-- Routine adjustments (small, always with a reason).
insert into public.inventory_movements (id, product_id, movement_type, quantity_delta, location, reason, created_at)
select private.seed_uuid('mov:adjust:' || k), p.id, 'adjustment',
       case when private.seed_rand('adj:' || k) < 0.6 then 1 + floor(private.seed_rand('adjq:' || k) * 12)::int
            else -(1 + floor(private.seed_rand('adjq:' || k) * 2)::int) end,
       'MAIN',
       case when private.seed_rand('adj:' || k) < 0.6 then 'Cycle count correction - found stock' else 'Damaged goods write-off' end,
       (private.seed_anchor() - (5 + floor(private.seed_rand('adjd:' || k) * 330)::int))::timestamp at time zone 'UTC' + interval '15 hours'
  from generate_series(1, 40) k
  join public.products p on p.sku = private.seed_sku(1 + (k * 7) % 300)
on conflict (id) do nothing;

-- ───────────── shipments ─────────────
insert into public.shipments (id, shipment_number, order_id, carrier, tracking_number, status, dispatched_at,
                              expected_delivery_date, delivered_at, created_at)
select private.seed_uuid('shipment:' || b.order_number), 'SHP-' || lpad(b.idx::text, 6, '0'), o.id,
       private.seed_pick('car:' || b.idx, array['DHL Freight','FedEx Ground','UPS Freight','Maersk Logistics','Kuehne+Nagel','XPO Logistics','DB Schenker']),
       case when b.status = 'processing' then null else 'TRK' || upper(substr(md5('trk:' || b.idx), 1, 10)) end,
       (case b.status when 'delivered' then 'delivered'
                      when 'shipped' then (case when private.seed_rand('dly:' || b.idx) < 0.12 then 'delayed' else 'in_transit' end)
                      else 'pending' end)::public.shipment_status,
       disp.at,
       case b.status
         when 'processing' then (b.order_ts::date + 7)
         -- carriers revise ETAs: a shipment still moving is never more than a few days behind
         when 'shipped' then case when private.seed_rand('dly:' || b.idx) < 0.12
                                  then greatest(disp.at::date + t.est, private.seed_anchor() - 1 - floor(private.seed_rand('dlyd:' || b.idx) * 4)::int)
                                  else greatest(disp.at::date + t.est, private.seed_anchor() + 1 + floor(private.seed_rand('eta:' || b.idx) * 4)::int) end
         else (disp.at::date + t.est) end,
       case when b.status = 'delivered'
            then least(disp.at + make_interval(days => t.actual), now() - interval '2 hours') end,
       b.order_ts + interval '2 hours'
  from private.seed_order_base() b
  join public.orders o on o.order_number = b.order_number
  cross join lateral (select case when b.status = 'processing' then null
                                  else b.order_ts + make_interval(days => 1 + floor(private.seed_rand('dsp:' || b.idx) * 2)::int, hours => 2) end as at) disp
  cross join lateral (
    select e.est,
           case when private.seed_rand('late:' || b.idx) < 0.14 then e.est + 1 + floor(private.seed_rand('lated:' || b.idx) * 4)::int
                else greatest(1, e.est - floor(private.seed_rand('early:' || b.idx) * 2)::int) end as actual
      from (select 3 + floor(private.seed_rand('est:' || b.idx) * 6)::int as est) e) t
 where b.status in ('shipped', 'delivered') or (b.status = 'processing' and private.seed_rand('shp:' || b.idx) < 0.5)
on conflict (shipment_number) do nothing;

-- ───────────── transactions ─────────────
-- Payment plan per order: full (single payment or two installments), partial, pending, or none.
-- Cancelled orders older than two weeks are sometimes paid and then fully refunded.
insert into public.transactions (id, reference, order_id, type, amount, method, status, attempt_number, failure_reason, created_at, processed_at)
with plan as (
  select b.idx, b.order_number, b.segment, b.status, b.age, b.order_ts, o.id as order_id, o.total_amount as total,
         (case
            when b.status in ('confirmed', 'processing', 'shipped', 'delivered') then
              case when b.age > 45 then (case when private.seed_rand('pl:' || b.idx) < .96 then 'full'
                                              when private.seed_rand('pl:' || b.idx) < .99 then 'partial' else 'none' end)
                   else (case when private.seed_rand('pl:' || b.idx) < .55 then 'full'
                              when private.seed_rand('pl:' || b.idx) < .65 then 'partial'
                              when private.seed_rand('pl:' || b.idx) < .73 then 'pending' else 'none' end) end
            when b.status = 'cancelled' and b.age > 14 and private.seed_rand('cx:' || b.idx) < 0.3 then 'refunded'
            else 'none' end) as pay_plan,
         private.seed_rand('inst:' || b.idx) < 0.15 as installments,
         private.seed_rand('fl:' || b.idx) < 0.05 as had_failure,
         least(b.order_ts + make_interval(days => floor(private.seed_rand('pd:' || b.idx) * 20)::int,
                                          mins => floor(private.seed_rand('pm:' || b.idx) * 600)::int),
               now() - interval '1 hour') as pay_ts
    from private.seed_order_base() b
    join public.orders o on o.order_number = b.order_number),
rows as (
  -- single full payment (also used for payments that are later refunded)
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-1' as ref, p.order_id, 'payment'::public.transaction_type as type,
         p.total as amount, p.segment, 'completed'::public.transaction_status as status,
         (case when p.had_failure then 2 else 1 end) as attempt, null::text as reason, p.pay_ts as ts
    from plan p where (p.pay_plan = 'full' and not p.installments) or p.pay_plan = 'refunded'
  union all
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-1', p.order_id, 'payment', round(p.total * 0.4, 2), p.segment,
         'completed', 1, null, p.pay_ts
    from plan p where p.pay_plan = 'full' and p.installments
  union all
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-2', p.order_id, 'payment', p.total - round(p.total * 0.4, 2), p.segment,
         'completed', 1, null, least(p.pay_ts + make_interval(days => 7 + floor(private.seed_rand('i2:' || p.idx) * 8)::int), now() - interval '30 minutes')
    from plan p where p.pay_plan = 'full' and p.installments
  union all
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-1', p.order_id, 'payment',
         round(p.total * (0.3 + 0.4 * private.seed_rand('pa:' || p.idx))::numeric, 2), p.segment, 'completed', 1, null, p.pay_ts
    from plan p where p.pay_plan = 'partial'
  union all
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-1', p.order_id, 'payment', p.total, p.segment,
         'pending', 1, null, p.pay_ts
    from plan p where p.pay_plan = 'pending'
  union all
  select p.order_number, 'PAY-' || lpad(p.idx::text, 6, '0') || '-F1', p.order_id, 'payment', p.total, p.segment,
         'failed', 1, private.seed_pick('fr:' || p.idx, array['Card declined','Insufficient funds','Gateway timeout','Bank rejected transfer']),
         p.pay_ts - interval '40 minutes'
    from plan p where p.had_failure and p.pay_plan in ('full', 'partial')
  union all
  select p.order_number, 'RFD-' || lpad(p.idx::text, 6, '0') || '-1', p.order_id, 'refund', p.total, p.segment,
         'completed', 1, null, least(p.pay_ts + interval '3 days', now() - interval '20 minutes')
    from plan p where p.pay_plan = 'refunded')
select private.seed_uuid('txn:' || r.order_number || ':' || r.ref || ':' || r.status), r.ref, r.order_id, r.type, r.amount,
       private.seed_method(r.segment, r.ref), r.status, r.attempt, r.reason, r.ts,
       case when r.status = 'pending' then null else r.ts + interval '2 minutes' end
  from rows r
on conflict (id) do nothing;

select set_config('app.skip_audit', 'off', false);
