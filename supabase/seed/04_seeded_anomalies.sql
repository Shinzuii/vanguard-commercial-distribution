-- Seed phase 4 — deliberately seeded anomalies for validating every detection rule.
-- Each case is a complete, internally consistent record set (order, items, ledger, shipment, payments)
-- that violates exactly one rule. Idempotent: special orders use fixed numbers (ORD-Sxxxx) and are
-- skipped if they already exist. The list of targets is stored in system_settings 'seed.anomaly_targets'.
select set_config('app.skip_audit', 'on', false);

create or replace function private.seed_make_order(
  p_num text, p_customer_code text, p_date timestamptz, p_status public.order_status,
  p_lines jsonb, p_pay text default 'full', p_pay_ref text default null, p_ship jsonb default null,
  p_pay_offset_min integer default 2
) returns uuid
language plpgsql set search_path = public as $$
declare
  v_order uuid := private.seed_uuid('order:' || p_num);
  v_cust uuid; v_seg public.customer_segment;
  v_sub numeric := 0; v_tax numeric; v_ship numeric; v_total numeric;
  l record; v_price numeric; v_pid uuid; v_sup uuid; v_stock integer;
  v_fails integer := 0; v_ref text; v_disp timestamptz;
  v_anchor date := private.seed_anchor();
begin
  if exists (select 1 from orders where id = v_order) then
    return v_order;
  end if;
  select id, segment into v_cust, v_seg from customers where customer_code = p_customer_code;
  if v_cust is null then
    raise exception 'seed: unknown customer %', p_customer_code;
  end if;

  for l in select e ->> 'sku' as sku, (e ->> 'qty')::int as qty, (e ->> 'price')::numeric as price
             from jsonb_array_elements(p_lines) e loop
    select unit_price into v_price from products where sku = l.sku;
    if v_price is null then raise exception 'seed: unknown sku %', l.sku; end if;
    v_sub := v_sub + l.qty * coalesce(l.price, v_price);
  end loop;
  v_tax := round(v_sub * 0.08, 2);
  v_ship := case when v_sub > 500 then 0 else 25 end;
  v_total := v_sub + v_tax + v_ship;

  insert into orders (id, order_number, customer_id, status, order_date, required_date,
                      subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount, created_at)
  values (v_order, p_num, v_cust, p_status, p_date, p_date::date + 14, v_sub, 0, v_tax, v_ship, v_total, p_date);

  for l in select e ->> 'sku' as sku, (e ->> 'qty')::int as qty, (e ->> 'price')::numeric as price, n
             from jsonb_array_elements(p_lines) with ordinality as t(e, n) loop
    select id, unit_price, supplier_id into v_pid, v_price, v_sup from products where sku = l.sku;
    insert into order_items (id, order_id, product_id, quantity, unit_price, created_at)
    values (private.seed_uuid('item:' || p_num || ':' || l.n), v_order, v_pid, l.qty, coalesce(l.price, v_price), p_date);
    if p_status in ('processing', 'shipped', 'delivered') then
      select stock_quantity into v_stock from products where id = v_pid;
      if v_stock < l.qty + 10 then
        insert into inventory_movements (id, product_id, movement_type, quantity_delta, location, supplier_id, reason, created_at)
        values (private.seed_uuid('mov:rcpt:' || p_num || ':' || l.n), v_pid, 'receipt', l.qty + 30 - v_stock, 'MAIN', v_sup,
                'Supplier delivery', p_date - interval '1 day');
      end if;
      insert into inventory_movements (id, product_id, movement_type, quantity_delta, location, order_id, reason, created_at)
      values (private.seed_uuid('mov:sale:' || p_num || ':' || l.n), v_pid, 'sale', -l.qty, 'MAIN', v_order, 'Order allocation',
              least(p_date + interval '1 day', now() - interval '10 minutes'));
    end if;
  end loop;

  -- shipment
  if p_ship is not null and not (p_ship ? 'none') then
    insert into shipments (id, shipment_number, order_id, carrier, tracking_number, status, dispatched_at, expected_delivery_date, created_at)
    values (private.seed_uuid('shipment:' || p_num), 'SHP-' || substr(p_num, 5), v_order, 'XPO Logistics',
            'TRK' || upper(substr(md5('trk:' || p_num), 1, 10)), (p_ship ->> 'status')::shipment_status,
            ((v_anchor - (p_ship ->> 'dispatched_days_ago')::int)::timestamp at time zone 'UTC') + interval '10 hours',
            v_anchor - (p_ship ->> 'expected_days_ago')::int, p_date + interval '2 hours');
  elsif p_ship is null and p_status in ('shipped', 'delivered') then
    v_disp := p_date + interval '1 day 2 hours';
    insert into shipments (id, shipment_number, order_id, carrier, tracking_number, status, dispatched_at, expected_delivery_date, delivered_at, created_at)
    values (private.seed_uuid('shipment:' || p_num), 'SHP-' || substr(p_num, 5), v_order, 'FedEx Ground',
            'TRK' || upper(substr(md5('trk:' || p_num), 1, 10)),
            case p_status when 'delivered' then 'delivered' else 'in_transit' end::shipment_status,
            v_disp, v_disp::date + 6,
            case when p_status = 'delivered' then least(v_disp + interval '5 days', now() - interval '2 hours') end,
            p_date + interval '2 hours');
  end if;

  -- payments
  if p_pay like 'failed:%' then
    v_fails := split_part(split_part(p_pay, ':', 2), '+', 1)::int;
    for i in 1 .. v_fails loop
      v_ref := 'PAY-' || p_num || '-F' || i;
      insert into transactions (id, reference, order_id, type, amount, method, status, attempt_number, failure_reason, created_at, processed_at)
      values (private.seed_uuid('txn:' || p_num || ':' || v_ref || ':failed'), v_ref, v_order, 'payment', v_total,
              private.seed_method(v_seg, v_ref), 'failed', i,
              (array['Card declined', 'Insufficient funds', 'Gateway timeout'])[1 + i % 3],
              p_date + make_interval(mins => 3 * i), p_date + make_interval(mins => 3 * i + 1));
    end loop;
  end if;
  if p_pay = 'full' or p_pay like '%+full' then
    v_ref := coalesce(p_pay_ref, 'PAY-' || p_num || '-1');
    insert into transactions (id, reference, order_id, type, amount, method, status, attempt_number, created_at, processed_at)
    values (private.seed_uuid('txn:' || p_num || ':' || v_ref || ':completed'), v_ref, v_order, 'payment', v_total,
            private.seed_method(v_seg, v_ref), 'completed', v_fails + 1,
            p_date + make_interval(mins => p_pay_offset_min), p_date + make_interval(mins => p_pay_offset_min + 1));
  end if;
  return v_order;
end $$;

do $$
declare
  anchor   date := private.seed_anchor();
  ts       timestamptz;
  retail   text[]; ent text[]; small text[]; mid text[];
  v        record;
  k        integer;
  p        numeric;
  targets  jsonb := '{}'::jsonb;
  mean_wk  numeric; n_orders integer; pe_sku text; pe_price numeric;
  wk_start date;
begin
  -- Customers used by special orders come from the high end of the code range; R14 uses the low end.
  select array_agg(customer_code order by customer_code desc) into retail from (select customer_code from customers where segment = 'retail' and customer_code > 'CUS-00200' order by customer_code desc limit 40) x;
  select array_agg(customer_code order by customer_code desc) into ent   from (select customer_code from customers where segment = 'enterprise' and customer_code > 'CUS-00200' order by customer_code desc limit 40) x;
  select array_agg(customer_code order by customer_code desc) into small from (select customer_code from customers where segment = 'small_business' and customer_code > 'CUS-00200' order by customer_code desc limit 40) x;
  select array_agg(customer_code order by customer_code desc) into mid   from (select customer_code from customers where segment = 'mid_market' and customer_code > 'CUS-00200' order by customer_code desc limit 40) x;

  -- R01 — three very large payments by retail customers (qty stays under the R03 minimum)
  k := 0;
  for v in select sku, unit_price from products where category = 'Industrial Equipment' order by unit_price desc limit 3 loop
    k := k + 1;
    perform private.seed_make_order('ORD-S01' || lpad(k::text, 2, '0'), retail[k], (anchor - (90 + 20 * k))::timestamp at time zone 'UTC' + interval '11 hours',
                                    'delivered', jsonb_build_array(jsonb_build_object('sku', v.sku, 'qty', 46 + k)));
  end loop;

  -- R02 — duplicate references: two special orders re-using the reference of an existing payment,
  --       and two pending double-postings of an existing payment on the same order.
  k := 0;
  for v in select reference from transactions where status = 'completed' and type = 'payment' and reference like 'PAY-%-1'
            order by reference offset 300 limit 2 loop
    k := k + 1;
    perform private.seed_make_order('ORD-S02' || lpad(k::text, 2, '0'), small[k], (anchor - (60 + 9 * k))::timestamp at time zone 'UTC' + interval '10 hours',
                                    'delivered', jsonb_build_array(jsonb_build_object('sku', 'VCD-06-000' || k, 'qty', 5)), 'full', v.reference);
  end loop;
  insert into transactions (id, reference, order_id, type, amount, method, status, attempt_number, created_at)
  select private.seed_uuid('txn:dup:' || t.reference), t.reference, t.order_id, t.type, t.amount, t.method, 'pending', 2, t.created_at + interval '6 minutes'
    from (select * from transactions where status = 'completed' and type = 'payment' and reference like 'PAY-%-1'
           order by reference offset 700 limit 2) t
  on conflict (id) do nothing;

  -- R03 — abnormally high quantities of inexpensive goods
  perform private.seed_make_order('ORD-S0301', ent[1], (anchor - 45)::timestamp at time zone 'UTC' + interval '9 hours', 'delivered', jsonb_build_array(jsonb_build_object('sku', 'VCD-01-0005', 'qty', 450)));
  perform private.seed_make_order('ORD-S0302', ent[2], (anchor - 52)::timestamp at time zone 'UTC' + interval '9 hours', 'delivered', jsonb_build_array(jsonb_build_object('sku', 'VCD-02-0005', 'qty', 650)));
  perform private.seed_make_order('ORD-S0303', mid[1], (anchor - 63)::timestamp at time zone 'UTC' + interval '9 hours', 'delivered', jsonb_build_array(jsonb_build_object('sku', 'VCD-05-0005', 'qty', 900)));

  -- R04 — three negative stock levels (physical count discrepancies) and two impossible movements
  for v in select id, sku, stock_quantity from products where sku not in ('VCD-06-0001', 'VCD-06-0002') order by stock_quantity, sku limit 3 loop
    insert into inventory_movements (id, product_id, movement_type, quantity_delta, location, reason, created_at)
    values (private.seed_uuid('mov:neg:' || v.sku), v.id, 'adjustment', -(v.stock_quantity + 5), 'MAIN',
            'Physical count discrepancy - shrinkage', (anchor - 9)::timestamp at time zone 'UTC' + interval '14 hours')
    on conflict (id) do nothing;
  end loop;
  insert into inventory_movements (id, product_id, movement_type, quantity_delta, location, reason, created_at)
  select private.seed_uuid('mov:badsale:' || x.sku), x.id, 'sale', 30, 'MAIN', 'Sale reversal keyed as a sale',
         (anchor - 18)::timestamp at time zone 'UTC' + interval '12 hours'
    from (select id, sku from products where sku in ('VCD-08-0020', 'VCD-09-0020')) x
  on conflict (id) do nothing;

  -- R05 — payments inconsistent with order totals
  k := 0;
  for v in select o.id, o.order_number, o.total_amount, t.method from orders o
             join transactions t on t.order_id = o.id and t.status = 'completed' and t.reference like 'PAY-%-1'
            where o.status = 'delivered' and o.order_date < now() - interval '80 days'
              and t.amount = o.total_amount
              and (select count(*) from transactions x where x.order_id = o.id) = 1
            order by o.order_number offset 400 limit 3 loop
    k := k + 1;
    insert into transactions (id, reference, order_id, type, amount, method, status, attempt_number, created_at, processed_at)
    values (private.seed_uuid('txn:over:' || v.order_number), 'PAY-ADJ-' || substr(v.order_number, 5), v.id, 'payment',
            round(v.total_amount * (case k when 3 then 0.12 else 0.6 end), 2), v.method, 'completed', 1,
            now() - interval '30 days', now() - interval '30 days' + interval '1 minute')
    on conflict (id) do nothing;
  end loop;
  insert into transactions (id, reference, order_id, type, amount, method, status, attempt_number, created_at, processed_at)
  select private.seed_uuid('txn:cancelled:' || o.order_number), 'PAY-LATE-' || substr(o.order_number, 5), o.id, 'payment', o.total_amount,
         'bank_transfer', 'completed', 1, o.order_date + interval '3 days', o.order_date + interval '3 days 1 minute'
    from orders o
   where o.status = 'cancelled' and o.order_date < now() - interval '30 days'
     and not exists (select 1 from transactions t where t.order_id = o.id)
   order by o.order_number limit 1
  on conflict (id) do nothing;

  -- R06 — significantly overdue shipments (10 / 20 / 35 / 48 days past ETA)
  k := 0;
  foreach p in array array[10, 20, 35, 48] loop
    k := k + 1;
    perform private.seed_make_order('ORD-S06' || lpad(k::text, 2, '0'), small[10 + k], (anchor - (p::int + 12))::timestamp at time zone 'UTC' + interval '9 hours',
                                    'shipped', jsonb_build_array(jsonb_build_object('sku', 'VCD-07-000' || k, 'qty', 6)), 'full', null,
                                    jsonb_build_object('status', case when k % 2 = 0 then 'delayed' else 'in_transit' end,
                                                       'dispatched_days_ago', p::int + 9, 'expected_days_ago', p::int));
  end loop;

  -- R07 — relationship problems: orders without lines, subtotal drift, shipped without shipment, shipment on pending order
  perform private.seed_make_order('ORD-S0701', small[20], (anchor - 12)::timestamp at time zone 'UTC' + interval '9 hours', 'confirmed', '[]'::jsonb, 'none');
  perform private.seed_make_order('ORD-S0702', small[21], (anchor - 15)::timestamp at time zone 'UTC' + interval '9 hours', 'confirmed', '[]'::jsonb, 'none');
  update orders o set subtotal_amount = subtotal_amount + 100, total_amount = total_amount + 100
   where o.order_number in ('ORD-000300', 'ORD-000900') and o.subtotal_amount = (select sum(line_total) from order_items i where i.order_id = o.id);
  perform private.seed_make_order('ORD-S0703', mid[3], (anchor - 33)::timestamp at time zone 'UTC' + interval '9 hours', 'delivered',
                                  jsonb_build_array(jsonb_build_object('sku', 'VCD-04-0004', 'qty', 12)), 'full', null, '{"none": true}'::jsonb);
  perform private.seed_make_order('ORD-S0704', mid[4], (anchor - 2)::timestamp at time zone 'UTC' + interval '9 hours', 'pending',
                                  jsonb_build_array(jsonb_build_object('sku', 'VCD-04-0005', 'qty', 8)), 'none', null,
                                  jsonb_build_object('status', 'in_transit', 'dispatched_days_ago', 1, 'expected_days_ago', -4));

  -- R08 — a category sales spike three weeks ago (about 6x its trailing weekly average)
  wk_start := (date_trunc('week', anchor::timestamp) - interval '3 weeks')::date;
  select coalesce(sum(i.line_total), 0) / 8.0 into mean_wk
    from orders o join order_items i on i.order_id = o.id join products pr on pr.id = i.product_id
   where pr.category = 'Electronics Accessories' and o.status in ('confirmed', 'processing', 'shipped', 'delivered')
     and o.order_date >= wk_start - 56 and o.order_date < wk_start and o.order_number not like 'ORD-S%';
  select sku, unit_price into pe_sku, pe_price from products where category = 'Electronics Accessories' order by unit_price desc limit 1;
  n_orders := greatest(3, ceil(6 * mean_wk / (46 * pe_price * 1.08)));
  for k in 1 .. n_orders loop
    perform private.seed_make_order('ORD-S08' || lpad(k::text, 2, '0'), ent[2 + k], (wk_start + 1 + (k % 4))::timestamp at time zone 'UTC' + interval '10 hours',
                                    'delivered', jsonb_build_array(jsonb_build_object('sku', pe_sku, 'qty', 46)));
  end loop;

  -- R09 — unit prices far from list (-38%, +45%, -55%, +30%)
  k := 0;
  foreach p in array array[0.62, 1.45, 0.45, 1.30] loop
    k := k + 1;
    select unit_price into pe_price from products where sku = 'VCD-06-001' || k;
    perform private.seed_make_order('ORD-S09' || lpad(k::text, 2, '0'), mid[4 + k], (anchor - (25 + 6 * k))::timestamp at time zone 'UTC' + interval '10 hours', 'delivered',
                                    jsonb_build_array(jsonb_build_object('sku', 'VCD-06-001' || k, 'qty', 10, 'price', round(pe_price * p, 2))));
  end loop;

  -- R10 — repeated failed payment attempts (3, 4 and 6 failures)
  perform private.seed_make_order('ORD-S1001', small[30], (anchor - 5)::timestamp at time zone 'UTC' + interval '9 hours', 'confirmed', jsonb_build_array(jsonb_build_object('sku', 'VCD-09-0001', 'qty', 4)), 'failed:3');
  perform private.seed_make_order('ORD-S1002', small[31], (anchor - 9)::timestamp at time zone 'UTC' + interval '9 hours', 'confirmed', jsonb_build_array(jsonb_build_object('sku', 'VCD-09-0002', 'qty', 3)), 'failed:4');
  perform private.seed_make_order('ORD-S1003', small[32], (anchor - 14)::timestamp at time zone 'UTC' + interval '9 hours', 'confirmed', jsonb_build_array(jsonb_build_object('sku', 'VCD-09-0003', 'qty', 5)), 'failed:6');

  -- R11 — the same product repeated on several lines
  perform private.seed_make_order('ORD-S1101', mid[10], (anchor - 40)::timestamp at time zone 'UTC' + interval '10 hours', 'delivered', '[{"sku":"VCD-03-0001","qty":10},{"sku":"VCD-03-0001","qty":15}]'::jsonb);
  perform private.seed_make_order('ORD-S1102', mid[11], (anchor - 47)::timestamp at time zone 'UTC' + interval '10 hours', 'delivered', '[{"sku":"VCD-03-0002","qty":5},{"sku":"VCD-03-0002","qty":5},{"sku":"VCD-03-0002","qty":8}]'::jsonb);
  perform private.seed_make_order('ORD-S1103', mid[12], (anchor - 55)::timestamp at time zone 'UTC' + interval '10 hours', 'delivered', '[{"sku":"VCD-03-0003","qty":4},{"sku":"VCD-03-0003","qty":4},{"sku":"VCD-03-0003","qty":4},{"sku":"VCD-03-0003","qty":4}]'::jsonb);
  perform private.seed_make_order('ORD-S1104', mid[13], (anchor - 66)::timestamp at time zone 'UTC' + interval '10 hours', 'delivered', '[{"sku":"VCD-03-0004","qty":6},{"sku":"VCD-03-0004","qty":9}]'::jsonb);

  -- R12 — unexpected inventory adjustments (two large, two without a reason)
  insert into inventory_movements (id, product_id, movement_type, quantity_delta, location, reason, created_at)
  select private.seed_uuid('mov:adjx:' || x.n), x.id, 'adjustment', x.delta, 'MAIN', x.reason, (anchor - x.d)::timestamp at time zone 'UTC' + interval '16 hours'
    from (select pr.id, w.n, w.delta, w.reason, w.d
            from (values (1, 450, 'Pallet found in overflow rack', 21), (2, -180, 'Water damage write-off', 33), (3, 4, null, 14), (4, -2, null, 27)) w(n, delta, reason, d)
            join (select id, row_number() over (order by stock_quantity desc, sku) as rn from products where sku not in ('VCD-04-0004', 'VCD-04-0005')) pr
              on pr.rn = case when w.n = 2 then 1 else w.n + 5 end) x
  on conflict (id) do nothing;

  -- R13 — bursts of transactions by one customer (6 and 10 payments within minutes)
  for k in 1 .. 6 loop
    perform private.seed_make_order('ORD-S130' || k, small[35], (anchor - 70)::timestamp at time zone 'UTC' + interval '13 hours' + make_interval(mins => k), 'delivered',
                                    jsonb_build_array(jsonb_build_object('sku', 'VCD-02-0010', 'qty', 3)), 'full', null, null, 1);
  end loop;
  for k in 1 .. 10 loop
    perform private.seed_make_order('ORD-S131' || lpad(k::text, 2, '0'), mid[20], (anchor - 90)::timestamp at time zone 'UTC' + interval '15 hours' + make_interval(mins => k), 'delivered',
                                    jsonb_build_array(jsonb_build_object('sku', 'VCD-02-0011', 'qty', 3)), 'full', null, null, 1);
  end loop;

  -- R14 — missing required business information
  update customers set contact_email = null where customer_code in ('CUS-00041', 'CUS-00123', 'CUS-00240');
  update customers set contact_name = null  where customer_code in ('CUS-00333', 'CUS-00412');
  update customers set region = null        where customer_code = 'CUS-00480';
  update products  set supplier_id = null   where sku in ('VCD-04-0007', 'VCD-05-0009', 'VCD-08-0011');
end $$;

select set_config('app.skip_audit', 'off', false);
