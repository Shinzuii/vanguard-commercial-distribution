-- Report RPCs. SECURITY INVOKER: RLS applies, members only. Never executable by anon.

create or replace function public.report_customer_activity(p_from date, p_to date, p_limit integer default 200)
returns table (customer_id uuid, customer_code text, company_name text, region text, segment public.customer_segment,
               orders bigint, revenue numeric, avg_order_value numeric, last_order_date timestamptz, outstanding numeric)
language sql stable set search_path = public as $$
  with w as (select (p_from::timestamp at time zone 'UTC') as f, ((p_to + 1)::timestamp at time zone 'UTC') as t),
  b as (
    select o.customer_id, count(*) as n, sum(o.total_amount) as rev, max(o.order_date) as last_dt
      from public.orders o cross join w
     where o.status in ('confirmed','processing','shipped','delivered') and o.order_date >= w.f and o.order_date < w.t
     group by o.customer_id),
  out as (
    select o.customer_id, sum(greatest(o.total_amount - coalesce(p.paid, 0), 0)) as owed
      from public.orders o
      left join lateral (select sum(case when t.type = 'payment' then t.amount else -t.amount end) as paid
                           from public.transactions t where t.order_id = o.id and t.status = 'completed') p on true
     where o.status in ('confirmed','processing','shipped','delivered')
     group by o.customer_id)
  select c.id, c.customer_code, c.company_name, c.region, c.segment, b.n, b.rev,
         round(b.rev / nullif(b.n, 0), 2), b.last_dt, coalesce(out.owed, 0)
    from b join public.customers c on c.id = b.customer_id
    left join out on out.customer_id = c.id
   where (select private.is_member())
   order by b.rev desc nulls last
   limit least(greatest(coalesce(p_limit, 200), 1), 1000)
$$;

create or replace function public.report_payment_reconciliation(p_from date, p_to date)
returns table (order_id uuid, order_number text, customer_name text, order_date timestamptz, status text,
               total_amount numeric, net_paid numeric, balance numeric, reconciliation text)
language sql stable set search_path = public as $$
  with w as (select (p_from::timestamp at time zone 'UTC') as f, ((p_to + 1)::timestamp at time zone 'UTC') as t)
  select o.id, o.order_number, c.company_name, o.order_date, o.status::text, o.total_amount,
         coalesce(p.paid, 0), o.total_amount - coalesce(p.paid, 0),
         case when coalesce(p.paid, 0) > o.total_amount + 0.005 then 'overpaid'
              when coalesce(p.paid, 0) < o.total_amount - 0.005 and coalesce(p.paid, 0) > 0 then 'partial'
              when coalesce(p.paid, 0) <= 0 then 'unpaid' else 'paid' end
    from public.orders o cross join w
    join public.customers c on c.id = o.customer_id
    left join lateral (select sum(case when t.type = 'payment' then t.amount else -t.amount end) as paid
                         from public.transactions t where t.order_id = o.id and t.status = 'completed') p on true
   where (select private.is_member())
     and o.status in ('confirmed','processing','shipped','delivered')
     and o.order_date >= w.f and o.order_date < w.t
     and abs(o.total_amount - coalesce(p.paid, 0)) > 0.005
   order by abs(o.total_amount - coalesce(p.paid, 0)) desc, o.order_number
   limit 2000
$$;

create or replace function public.report_carrier_performance(p_from date, p_to date)
returns table (carrier text, shipments bigint, delivered bigint, on_time_rate numeric, avg_transit_days numeric,
               delayed bigint, overdue_open bigint)
language sql stable set search_path = public as $$
  with w as (select (p_from::timestamp at time zone 'UTC') as f, ((p_to + 1)::timestamp at time zone 'UTC') as t)
  select s.carrier, count(*),
         count(*) filter (where s.status = 'delivered'),
         round(100.0 * count(*) filter (where s.status = 'delivered' and s.delivered_at::date <= s.expected_delivery_date)
               / nullif(count(*) filter (where s.status = 'delivered'), 0), 1),
         round(avg(s.delivered_at::date - s.dispatched_at::date) filter (where s.status = 'delivered')::numeric, 1),
         count(*) filter (where s.status = 'delayed'),
         count(*) filter (where s.status in ('pending','in_transit','delayed') and s.expected_delivery_date < current_date)
    from public.shipments s, w
   where (select private.is_member()) and s.created_at >= w.f and s.created_at < w.t
   group by s.carrier
   order by count(*) desc
$$;

revoke execute on function public.report_customer_activity(date, date, integer), public.report_payment_reconciliation(date, date),
  public.report_carrier_performance(date, date) from public, anon;
grant execute on function public.report_customer_activity(date, date, integer), public.report_payment_reconciliation(date, date),
  public.report_carrier_performance(date, date) to authenticated;
