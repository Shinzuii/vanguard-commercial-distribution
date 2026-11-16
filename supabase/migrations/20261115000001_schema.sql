-- Vanguard Commercial Distribution — core schema
-- Creates extensions, enums, tables, constraints and indexes.
-- Does not touch any pre-existing objects in the project.

create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;

-- ───────────────────────────── enums ─────────────────────────────
create type public.app_role           as enum ('admin', 'analyst', 'viewer');
create type public.customer_segment   as enum ('enterprise', 'mid_market', 'small_business', 'retail');
create type public.supplier_status    as enum ('active', 'on_hold', 'inactive');
create type public.order_status       as enum ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled');
create type public.shipment_status    as enum ('pending', 'in_transit', 'delayed', 'delivered', 'returned');
create type public.transaction_type   as enum ('payment', 'refund');
create type public.transaction_status as enum ('pending', 'completed', 'failed');
create type public.payment_method     as enum ('credit_card', 'bank_transfer', 'ach', 'wire', 'check', 'cash');
create type public.movement_type      as enum ('receipt', 'sale', 'transfer', 'adjustment', 'return');
create type public.anomaly_severity   as enum ('low', 'medium', 'high', 'critical');
create type public.anomaly_status     as enum ('new', 'investigating', 'resolved', 'dismissed');
create type public.anomaly_class      as enum ('integrity_violation', 'business_rule', 'statistical_outlier');

-- ─────────────────────── generic updated_at trigger ───────────────────────
create or replace function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────────── profiles ─────────────────────────────
-- One row per auth user. New users start as inactive viewers: an administrator must
-- activate them, so open sign-ups never expose business data.
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  role       public.app_role not null default 'viewer',
  is_active  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role) where is_active;

-- ───────────────────────────── suppliers ─────────────────────────────
create table public.suppliers (
  id             uuid primary key default gen_random_uuid(),
  supplier_code  text not null unique,
  name           text not null,
  contact_name   text,
  contact_email  text,
  phone          text,
  country        text not null,
  city           text,
  status         public.supplier_status not null default 'active',
  lead_time_days integer not null default 7 check (lead_time_days between 0 and 365),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index suppliers_status_idx on public.suppliers (status);
create index suppliers_name_trgm  on public.suppliers using gin (name extensions.gin_trgm_ops);

-- ───────────────────────────── products ─────────────────────────────
-- stock_quantity is maintained exclusively by the inventory_movements ledger
-- (see trigger in the security migration); it is never edited directly.
create table public.products (
  id             uuid primary key default gen_random_uuid(),
  sku            text not null unique,
  name           text not null,
  category       text not null,
  supplier_id    uuid references public.suppliers (id) on delete restrict,
  unit_price     numeric(12,2) not null check (unit_price > 0),
  unit_cost      numeric(12,2) not null check (unit_cost >= 0),
  stock_quantity integer not null default 0,
  reorder_level  integer not null default 10 check (reorder_level >= 0),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index products_category_idx on public.products (category);
create index products_supplier_idx on public.products (supplier_id);
create index products_stock_idx    on public.products (stock_quantity);
create index products_name_trgm    on public.products using gin (name extensions.gin_trgm_ops);
create index products_sku_trgm     on public.products using gin (sku extensions.gin_trgm_ops);

-- ───────────────────────────── customers ─────────────────────────────
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  customer_code text not null unique,
  company_name  text not null,
  contact_name  text,
  contact_email text,
  phone         text,
  region        text,
  country       text,
  city          text,
  segment       public.customer_segment not null default 'small_business',
  credit_limit  numeric(14,2) not null default 0 check (credit_limit >= 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index customers_region_idx  on public.customers (region);
create index customers_segment_idx on public.customers (segment);
create index customers_name_trgm   on public.customers using gin (company_name extensions.gin_trgm_ops);
create index customers_code_trgm   on public.customers using gin (customer_code extensions.gin_trgm_ops);

-- ───────────────────────────── orders ─────────────────────────────
-- subtotal_amount is stored and verified against order_items by the anomaly engine and the
-- health report; public.recalculate_order_totals() is the supported way to resync it.
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_number    text not null unique,
  customer_id     uuid not null references public.customers (id) on delete restrict,
  assigned_to     uuid references public.profiles (id) on delete set null,
  status          public.order_status not null default 'pending',
  order_date      timestamptz not null default now(),
  required_date   date,
  subtotal_amount numeric(14,2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  tax_amount      numeric(14,2) not null default 0 check (tax_amount >= 0),
  shipping_amount numeric(14,2) not null default 0 check (shipping_amount >= 0),
  total_amount    numeric(14,2) not null,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint orders_discount_lte_subtotal check (discount_amount <= subtotal_amount),
  constraint orders_total_matches_components
    check (total_amount = subtotal_amount - discount_amount + tax_amount + shipping_amount)
);
create index orders_customer_idx    on public.orders (customer_id, order_date desc);
create index orders_date_idx        on public.orders (order_date desc);
create index orders_status_date_idx on public.orders (status, order_date desc);
create index orders_assigned_idx    on public.orders (assigned_to) where assigned_to is not null;
create index orders_number_trgm     on public.orders using gin (order_number extensions.gin_trgm_ops);

-- ───────────────────────────── order_items ─────────────────────────────
create table public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  quantity   integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (quantity * unit_price) stored,
  created_at timestamptz not null default now()
);
create index order_items_order_idx   on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

-- ───────────────────────────── inventory_movements ─────────────────────────────
create table public.inventory_movements (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products (id) on delete restrict,
  movement_type  public.movement_type not null,
  quantity_delta integer not null check (quantity_delta <> 0),
  location       text not null default 'MAIN',
  order_id       uuid references public.orders (id) on delete set null,
  supplier_id    uuid references public.suppliers (id) on delete set null,
  reason         text,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index inv_mov_product_idx on public.inventory_movements (product_id, created_at desc);
create index inv_mov_created_idx on public.inventory_movements (created_at desc);
create index inv_mov_type_idx    on public.inventory_movements (movement_type, created_at desc);
create index inv_mov_order_idx   on public.inventory_movements (order_id) where order_id is not null;

-- ───────────────────────────── shipments ─────────────────────────────
create table public.shipments (
  id                     uuid primary key default gen_random_uuid(),
  shipment_number        text not null unique,
  order_id               uuid not null references public.orders (id) on delete cascade,
  carrier                text not null,
  tracking_number        text,
  status                 public.shipment_status not null default 'pending',
  dispatched_at          timestamptz,
  expected_delivery_date date,
  delivered_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index shipments_order_idx    on public.shipments (order_id);
create index shipments_status_idx   on public.shipments (status, expected_delivery_date);
create index shipments_dispatch_idx on public.shipments (dispatched_at desc);
create index shipments_number_trgm  on public.shipments using gin (shipment_number extensions.gin_trgm_ops);

-- ───────────────────────────── transactions ─────────────────────────────
-- `reference` is deliberately NOT unique: gateway replays and double postings are real-world
-- failure modes, so they must be storable and detectable (rule R02) rather than rejected.
create table public.transactions (
  id             uuid primary key default gen_random_uuid(),
  reference      text not null,
  order_id       uuid not null references public.orders (id) on delete restrict,
  type           public.transaction_type not null default 'payment',
  amount         numeric(14,2) not null check (amount > 0),
  method         public.payment_method not null,
  status         public.transaction_status not null default 'pending',
  attempt_number integer not null default 1 check (attempt_number >= 1),
  failure_reason text,
  created_at     timestamptz not null default now(),
  processed_at   timestamptz
);
create index transactions_reference_idx on public.transactions (reference);
create index transactions_order_idx     on public.transactions (order_id);
create index transactions_created_idx   on public.transactions (created_at desc);
create index transactions_status_idx    on public.transactions (status, created_at desc);
create index transactions_ref_trgm      on public.transactions using gin (reference extensions.gin_trgm_ops);

-- ───────────────────────────── anomaly rules ─────────────────────────────
create table public.anomaly_rules (
  rule_id        text primary key check (rule_id ~ '^R[0-9]{2}$'),
  name           text not null,
  category       text not null,
  classification public.anomaly_class not null,
  description    text not null,
  enabled        boolean not null default true,
  updated_at     timestamptz not null default now()
);

-- ───────────────────────────── anomalies ─────────────────────────────
create table public.anomalies (
  id               uuid primary key default gen_random_uuid(),
  anomaly_number   bigint generated always as identity unique,
  rule_id          text not null references public.anomaly_rules (rule_id),
  category         text not null,
  classification   public.anomaly_class not null,
  severity         public.anomaly_severity not null,
  entity_type      text not null check (entity_type in
                     ('order','product','customer','shipment','transaction','inventory_movement','category')),
  entity_id        text not null,
  entity_label     text,
  title            text not null,
  description      text not null,
  expected_value   text,
  actual_value     text,
  evidence         jsonb not null default '{}'::jsonb,
  status           public.anomaly_status not null default 'new',
  assigned_to      uuid references public.profiles (id) on delete set null,
  resolution_notes text,
  recurrence_of    uuid references public.anomalies (id) on delete set null,
  occurred_at      timestamptz not null,
  detected_at      timestamptz not null default now(),
  resolved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint anomalies_resolution_requires_notes
    check (status not in ('resolved','dismissed') or length(btrim(coalesce(resolution_notes, ''))) > 0)
);
-- A rule fires at most once per underlying record until that detection is resolved. Dismissed
-- detections stay suppressed (accepted/false positive). A resolved issue that appears again
-- produces a NEW row (linked through recurrence_of), preserving the earlier history.
create unique index anomalies_one_live_per_entity
  on public.anomalies (rule_id, entity_type, entity_id) where status <> 'resolved';
create index anomalies_status_sev_idx on public.anomalies (status, severity);
create index anomalies_occurred_idx   on public.anomalies (occurred_at desc);
create index anomalies_detected_idx   on public.anomalies (detected_at desc);
create index anomalies_assigned_idx   on public.anomalies (assigned_to) where assigned_to is not null;
create index anomalies_category_idx   on public.anomalies (category);
create index anomalies_entity_idx     on public.anomalies (entity_type, entity_id);

-- ───────────────────────────── anomaly_reviews ─────────────────────────────
create table public.anomaly_reviews (
  id          uuid primary key default gen_random_uuid(),
  anomaly_id  uuid not null references public.anomalies (id) on delete cascade,
  reviewer_id uuid references public.profiles (id) on delete set null,
  action      text not null check (action in ('note', 'status_change', 'assignment')),
  from_status public.anomaly_status,
  to_status   public.anomaly_status,
  assigned_to uuid references public.profiles (id) on delete set null,
  note        text,
  created_at  timestamptz not null default now(),
  constraint anomaly_reviews_note_present check (action <> 'note' or length(btrim(coalesce(note, ''))) > 0)
);
create index anomaly_reviews_anomaly_idx on public.anomaly_reviews (anomaly_id, created_at);

-- ───────────────────────────── audit_logs ─────────────────────────────
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  actor_role  public.app_role,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx  on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx   on public.audit_logs (actor_id) where actor_id is not null;

-- ───────────────────────────── system_settings ─────────────────────────────
create table public.system_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  is_public   boolean not null default false,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);

-- ───────────────────────────── job_runs (setup / health tracking) ─────────────────────────────
create table public.job_runs (
  id           bigint generated always as identity primary key,
  job_name     text not null check (job_name in ('seed', 'validation', 'anomaly_scan')),
  status       text not null check (status in ('running', 'success', 'failed')),
  details      jsonb not null default '{}'::jsonb,
  triggered_by uuid references public.profiles (id) on delete set null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index job_runs_job_idx on public.job_runs (job_name, started_at desc);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','suppliers','products','customers','orders','shipments','anomaly_rules','anomalies'] loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
