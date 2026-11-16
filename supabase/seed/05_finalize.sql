-- Seed phase 5 — run the detection scan, give a realistic mix of review states, record the run.
-- Idempotent: the scan never duplicates open detections, and the workflow updates only touch rows
-- that are still untouched ('new' with no review history).
select set_config('app.skip_audit', 'on', false);

select * from public.run_anomaly_scan();

-- Detection happens shortly after the underlying event, not at seed time.
update public.anomalies a
   set detected_at = least(a.occurred_at + interval '3 hours', now() - interval '1 minute')
 where a.detected_at > now() - interval '1 day' and a.created_at > now() - interval '1 day'
   and not exists (select 1 from public.anomaly_reviews r where r.anomaly_id = a.id);

-- Workflow states: ~25% investigating, ~20% resolved, ~8% dismissed (deterministic by anomaly id).
with pick as (
  select a.id, a.occurred_at, a.detected_at, a.title, a.severity,
         private.seed_rand('wf:' || a.id) as r, private.seed_rand('wfh:' || a.id) as h
    from public.anomalies a
   where a.status = 'new' and a.created_at > now() - interval '1 day'
     and not exists (select 1 from public.anomaly_reviews x where x.anomaly_id = a.id)
     and a.occurred_at < now() - interval '2 days')
update public.anomalies a
   set status = (case when p.r < 0.25 then 'investigating' when p.r < 0.45 then 'resolved' when p.r < 0.53 then 'dismissed' else 'new' end)::public.anomaly_status,
       resolution_notes = case when p.r >= 0.25 and p.r < 0.45 then
                                 (array['Confirmed with the customer and corrected the record.',
                                        'Root cause was a keying error; corrective entry posted.',
                                        'Supplier and carrier notified; issue closed after follow-up.'])[1 + floor(p.h * 3)::int]
                               when p.r >= 0.45 and p.r < 0.53 then
                                 (array['Reviewed: expected seasonal / contractual behaviour, no action needed.',
                                        'Known exception approved by operations.'])[1 + floor(p.h * 2)::int] end,
       resolved_at = case when p.r >= 0.25 and p.r < 0.53 then least(p.detected_at + make_interval(hours => 4 + floor(p.h * 120)::int), now() - interval '1 minute') end
  from pick p where a.id = p.id and p.r < 0.53;

-- Align auto-generated history rows with the backdated resolution times, and add investigation notes.
update public.anomaly_reviews r
   set created_at = coalesce(a.resolved_at, a.detected_at + interval '2 hours')
  from public.anomalies a
 where r.anomaly_id = a.id and r.action = 'status_change' and r.created_at > now() - interval '1 day';

insert into public.anomaly_reviews (id, anomaly_id, reviewer_id, action, note, created_at)
select private.seed_uuid('review:note:' || a.id), a.id, null, 'note',
       (array['Pulled the source documents; comparing against the customer account history.',
              'Contacted the account owner for context. Waiting on a reply.',
              'Cross-checked with warehouse and carrier records.'])[1 + floor(private.seed_rand('rn:' || a.id) * 3)::int],
       a.detected_at + interval '5 hours'
  from public.anomalies a
 where a.status in ('investigating', 'resolved') and a.created_at > now() - interval '1 day'
on conflict (id) do nothing;

insert into public.job_runs (job_name, status, details, started_at, finished_at)
select 'seed', 'success',
       jsonb_build_object('suppliers', (select count(*) from public.suppliers), 'products', (select count(*) from public.products),
                          'customers', (select count(*) from public.customers), 'orders', (select count(*) from public.orders),
                          'order_items', (select count(*) from public.order_items), 'inventory_movements', (select count(*) from public.inventory_movements),
                          'shipments', (select count(*) from public.shipments), 'transactions', (select count(*) from public.transactions),
                          'anomalies', (select count(*) from public.anomalies)),
       now(), now();

select set_config('app.skip_audit', 'off', false);
