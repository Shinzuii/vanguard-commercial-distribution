-- Detection tuning after running the engine against ordinary (non-seeded) activity:
--  * large-transaction multiple 8 -> 12 and volume z-score 3 -> 5 remove natural tail noise,
--  * R03 now baselines on each product's own 90th percentile (bulk goods legitimately vary a lot).
update public.system_settings set value = '12', description = 'Completed payment is flagged above this multiple of its segment median (and above 1.25x the segment 99th percentile)'
 where key = 'anomaly.large_txn_multiple';
update public.system_settings set value = '5'  where key = 'anomaly.volume_zscore';
update public.system_settings set description = 'Line quantity is flagged above this multiple of the product''s 90th-percentile quantity (and above the minimum units)'
 where key = 'anomaly.high_qty_multiple';
update public.system_settings set value = '3' where key = 'anomaly.high_qty_multiple';

create or replace function private.cand_r03() returns setof private.anomaly_candidate
language sql stable set search_path = public as $$
  with med as (
    select product_id,
           (percentile_cont(0.5) within group (order by quantity))::numeric as m,
           (percentile_cont(0.9) within group (order by quantity))::numeric as p90
      from order_items group by product_id),
  lim as (
    select m.product_id, m.m, m.p90,
           greatest(m.p90 * private.setting_num('anomaly.high_qty_multiple', 3),
                    m.m * 6,
                    private.setting_num('anomaly.high_qty_min_units', 50)) as threshold
      from med m),
  cand as (
    select distinct on (i.order_id) i.order_id, o.order_number, o.order_date, i.quantity, p.sku, p.name, l.m, l.p90, l.threshold
      from order_items i
      join lim l on l.product_id = i.product_id
      join orders o on o.id = i.order_id
      join products p on p.id = i.product_id
     where i.quantity > l.threshold
     order by i.order_id, i.quantity desc)
  select (case when c.quantity >= c.threshold * 2 then 'high' else 'medium' end)::anomaly_severity,
         'order', c.order_id::text, c.order_number,
         'Abnormally high order quantity',
         format('Order %s has %s units of %s; the typical line for this product is %s units (90th percentile %s).',
                c.order_number, c.quantity, c.sku, round(c.m), round(c.p90)),
         round(c.m) || ' units (median)', c.quantity || ' units',
         jsonb_build_object('sku', c.sku, 'product_name', c.name, 'quantity', c.quantity,
                            'median_quantity', c.m, 'p90_quantity', c.p90, 'threshold', round(c.threshold)),
         c.order_date
    from cand c
$$;
