-- Seed phase 1 — deterministic helpers.
-- Every generated value is derived from md5(key), so re-running the seed yields identical rows
-- and ON CONFLICT DO NOTHING makes it safe to run any number of times.

create or replace function private.seed_rand(k text) returns double precision
language sql immutable set search_path = '' as $$
  select (('x' || substr(md5('vcd:' || k), 1, 8))::bit(32)::bigint)::double precision / 4294967296.0
$$;

create or replace function private.seed_uuid(k text) returns uuid
language sql immutable set search_path = '' as $$
  select md5('vcd-uuid:' || k)::uuid
$$;

create or replace function private.seed_pick(k text, arr text[]) returns text
language sql immutable set search_path = '' as $$
  select arr[1 + floor(private.seed_rand(k) * cardinality(arr))::int]
$$;

-- The reference date for all generated history; fixed on first run so re-runs stay stable.
create or replace function private.seed_anchor() returns date
language sql stable set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::date from public.system_settings s where s.key = 'seed.anchor_date'),
                  current_date)
$$;

create or replace function private.seed_sku(i integer) returns text
language sql immutable set search_path = '' as $$
  select 'VCD-' || lpad((1 + (i - 1) % 10)::text, 2, '0') || '-' || lpad((1 + (i - 1) / 10)::text, 4, '0')
$$;

create or replace function private.seed_segment(i integer) returns public.customer_segment
language sql immutable set search_path = '' as $$
  select (case when private.seed_rand('seg:' || i) < 0.08 then 'enterprise'
               when private.seed_rand('seg:' || i) < 0.30 then 'mid_market'
               when private.seed_rand('seg:' || i) < 0.70 then 'small_business'
               else 'retail' end)::public.customer_segment
$$;

create or replace function private.seed_method(seg public.customer_segment, k text) returns public.payment_method
language sql immutable set search_path = '' as $$
  select (case seg
    when 'enterprise' then case when r < .45 then 'bank_transfer' when r < .70 then 'wire' when r < .90 then 'ach' else 'check' end
    when 'mid_market' then case when r < .30 then 'bank_transfer' when r < .60 then 'ach' when r < .85 then 'credit_card' else 'check' end
    when 'small_business' then case when r < .50 then 'credit_card' when r < .70 then 'ach' when r < .90 then 'bank_transfer' else 'check' end
    else case when r < .70 then 'credit_card' when r < .80 then 'cash' when r < .90 then 'ach' else 'bank_transfer' end
  end)::public.payment_method
  from (select private.seed_rand('method:' || k) as r) x
$$;

-- One row per generated order (idx 1..2500): who, when, and its lifecycle status.
-- Volume grows toward the present and avoids weekends, like a real distributor.
create or replace function private.seed_order_base()
returns table (idx integer, order_number text, customer_idx integer, customer_id uuid,
               segment public.customer_segment, order_ts timestamptz, age integer, status public.order_status)
language sql stable set search_path = '' as $$
  with g as (
    select i as idx, private.seed_anchor() as anchor,
           floor(539 * (1 - power(private.seed_rand('od:' || i), 0.75)))::int as off0,
           private.seed_rand('hr:' || i) as hr, private.seed_rand('mn:' || i) as mn,
           private.seed_rand('st:' || i) as st,
           1 + floor(power(private.seed_rand('cu:' || i), 1.25) * 600)::int as cidx
      from generate_series(1, 2500) i),
  d as (
    select g.*, g.off0 + case
             when extract(isodow from (g.anchor - g.off0)) = 7 and private.seed_rand('we:' || g.idx) < 0.8 then 2
             when extract(isodow from (g.anchor - g.off0)) = 6 and private.seed_rand('we:' || g.idx) < 0.8 then 1
             else 0 end as off
      from g)
  select d.idx, 'ORD-' || lpad(d.idx::text, 6, '0'), d.cidx, private.seed_uuid('customer:' || d.cidx),
         private.seed_segment(d.cidx),
         least((((d.anchor - d.off)::timestamp) + make_interval(hours => 8 + floor(d.hr * 10)::int, mins => floor(d.mn * 60)::int)) at time zone 'UTC',
               now() - interval '1 hour'),
         d.off,
         (case
            when d.off > 14 then case when d.st < .92 then 'delivered' else 'cancelled' end
            when d.off > 7  then case when d.st < .60 then 'delivered' when d.st < .88 then 'shipped'
                                      when d.st < .94 then 'cancelled' else 'processing' end
            when d.off > 2  then case when d.st < .20 then 'confirmed' when d.st < .50 then 'processing'
                                      when d.st < .80 then 'shipped' when d.st < .90 then 'pending' else 'cancelled' end
            else                 case when d.st < .35 then 'pending' when d.st < .70 then 'confirmed'
                                      when d.st < .92 then 'processing' else 'cancelled' end
          end)::public.order_status
    from d
$$;

-- Line items for generated orders. Quantities are scaled to price so ordinary activity never looks
-- anomalous; segment pricing gives enterprise/mid-market a small contract discount (<=10%).
create or replace function private.seed_items()
returns table (order_idx integer, product_idx integer, sku text, product_id uuid, quantity integer, unit_price numeric)
language sql stable set search_path = '' as $$
  with n as (
    select o.idx, o.segment, 1 + floor(power(private.seed_rand('n:' || o.idx), 1.2) * 5.6)::int as cnt
      from private.seed_order_base() o),
  pick as (
    select distinct on (n.idx, pp.pidx) n.idx, n.segment, pp.pidx
      from n
      cross join lateral generate_series(1, n.cnt) as k
      cross join lateral (select 1 + floor(power(private.seed_rand('p:' || n.idx || ':' || k), 1.4) * 300)::int as pidx) pp
     order by n.idx, pp.pidx, k)
  select pick.idx, pick.pidx, p.sku, p.id, q.qty, round(p.unit_price * f.factor, 2)
    from pick
    join public.products p on p.sku = private.seed_sku(pick.pidx)
    cross join lateral (
      select 1 + floor(power(private.seed_rand('q:' || pick.idx || ':' || pick.pidx), 1.6) *
                       (case when p.unit_price < 10 then 120 when p.unit_price < 50 then 60
                             when p.unit_price < 300 then 24 else 4 end))::int as qty) q
    cross join lateral (
      select ((case pick.segment when 'enterprise' then 0.92 when 'mid_market' then 0.96 else 1.0 end)
             * (0.99 + 0.02 * private.seed_rand('pf:' || pick.idx || ':' || pick.pidx)))::numeric as factor) f
$$;
