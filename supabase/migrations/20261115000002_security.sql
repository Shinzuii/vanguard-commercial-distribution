-- Vanguard Commercial Distribution — security layer
-- Role helpers, auth hooks, guard/audit/ledger triggers, RLS policies and explicit grants.

-- ───────────────────────────── role helpers ─────────────────────────────
-- Role is always read from public.profiles (never from user-editable JWT metadata), so
-- demotions and deactivations take effect immediately, not at token refresh.
create or replace function private.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.current_app_role() is not null
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_app_role() = 'admin', false)
$$;

create or replace function private.is_analyst_or_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_app_role() in ('admin', 'analyst'), false)
$$;

-- True for trusted server-side contexts (SQL editor, migrations, cron, service role) and
-- never for a signed-in end user. Must stay SECURITY INVOKER so current_user is the caller.
create or replace function private.is_service_context() returns boolean
language sql stable set search_path = '' as $$
  select (select auth.uid()) is null and current_user in ('postgres', 'service_role', 'supabase_admin')
$$;

-- ───────────────────────────── audit helpers ─────────────────────────────
create or replace function private.write_audit(p_action text, p_entity_type text, p_entity_id text, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.skip_audit', true), '') = 'on' then
    return;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, details)
  values ((select auth.uid()), private.current_app_role(), p_action, p_entity_type, p_entity_id,
          coalesce(p_details, '{}'::jsonb));
end $$;

-- Generic row audit trigger. Pass the primary-key column name as the first trigger argument
-- when it is not "id".
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pk   text := coalesce(tg_argv[0], 'id');
  v_old  jsonb;
  v_new  jsonb;
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    perform private.write_audit(tg_table_name || '.insert', tg_table_name, v_new ->> v_pk,
                                jsonb_build_object('new', v_new));
    return new;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('old', v_old -> n.key, 'new', n.value)), '{}'::jsonb)
      into v_diff
      from jsonb_each(v_new) n
     where n.value is distinct from v_old -> n.key and n.key <> 'updated_at';
    if v_diff <> '{}'::jsonb then
      perform private.write_audit(tg_table_name || '.update', tg_table_name, v_new ->> v_pk,
                                  jsonb_build_object('changes', v_diff));
    end if;
    return new;
  else
    v_old := to_jsonb(old);
    perform private.write_audit(tg_table_name || '.delete', tg_table_name, v_old ->> v_pk,
                                jsonb_build_object('old', v_old));
    return old;
  end if;
end $$;

create trigger audit_profiles  after update on public.profiles  for each row execute function private.audit_row();
create trigger audit_products  after insert or update or delete on public.products for each row execute function private.audit_row();
create trigger audit_customers after update on public.customers for each row execute function private.audit_row();
create trigger audit_suppliers after update on public.suppliers for each row execute function private.audit_row();
create trigger audit_orders    after update on public.orders    for each row execute function private.audit_row();
create trigger audit_shipments after update on public.shipments for each row execute function private.audit_row();
create trigger audit_anomalies after update on public.anomalies for each row execute function private.audit_row();
create trigger audit_rules     after update on public.anomaly_rules for each row execute function private.audit_row('rule_id');
create trigger audit_settings  after insert or update or delete on public.system_settings
  for each row execute function private.audit_row('key');

-- ───────────────────────────── auth.users hooks ─────────────────────────────
-- New accounts always start as inactive viewers; role/metadata supplied at sign-up is ignored.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''),
          nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function private.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function private.sync_user_email();

-- ───────────────────────────── profile guard ─────────────────────────────
-- Only administrators may change role or activation, and never their own (no self-promotion,
-- no self-lockout). Column grants additionally keep email/id out of client reach.
create or replace function private.profiles_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_service_context() then
    return new;
  end if;
  if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
    if not private.is_admin() then
      raise exception 'Only administrators can change roles or account status' using errcode = '42501';
    end if;
    if old.id = (select auth.uid()) then
      raise exception 'Administrators cannot change their own role or account status' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.profiles_guard();

-- ───────────────────────────── inventory ledger ─────────────────────────────
-- products.stock_quantity is derived from the ledger by this trigger only.
create or replace function private.apply_stock_movement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.products set stock_quantity = stock_quantity + new.quantity_delta where id = new.product_id;
  return new;
end $$;
create trigger inventory_stock after insert on public.inventory_movements
  for each row execute function private.apply_stock_movement();

create or replace function private.ledger_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_service_context() then
    return coalesce(new, old);
  end if;
  raise exception 'Inventory movements are append-only; post a compensating adjustment instead' using errcode = '42501';
end $$;
create trigger inventory_ledger_immutable before update or delete on public.inventory_movements
  for each row execute function private.ledger_immutable();

-- ───────────────────────────── anomaly workflow guards ─────────────────────────────
create or replace function private.anomalies_guard() returns trigger
language plpgsql set search_path = '' as $$
declare v_role public.app_role;
begin
  if private.is_service_context() then
    return new;
  end if;
  v_role := private.current_app_role();
  if v_role is null or v_role = 'viewer' then
    raise exception 'Not authorized to modify anomalies' using errcode = '42501';
  end if;
  if v_role = 'analyst' then
    if new.status in ('resolved', 'dismissed') or old.status in ('resolved', 'dismissed') then
      raise exception 'Analysts cannot resolve, dismiss or reopen anomalies' using errcode = '42501';
    end if;
    if new.assigned_to is distinct from old.assigned_to
       and new.assigned_to is not null and new.assigned_to <> (select auth.uid()) then
      raise exception 'Analysts can only assign anomalies to themselves' using errcode = '42501';
    end if;
  end if;
  if new.status in ('resolved', 'dismissed') and old.status not in ('resolved', 'dismissed') then
    new.resolved_at := now();
  elsif new.status in ('new', 'investigating') then
    new.resolved_at := null;
  end if;
  return new;
end $$;
create trigger anomalies_guard before update on public.anomalies
  for each row execute function private.anomalies_guard();

-- Automatic review history for status and assignment changes.
create or replace function private.anomalies_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.anomaly_reviews (anomaly_id, reviewer_id, action, from_status, to_status, note)
    values (new.id, (select auth.uid()), 'status_change', old.status, new.status,
            case when new.status in ('resolved', 'dismissed') then new.resolution_notes end);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.anomaly_reviews (anomaly_id, reviewer_id, action, assigned_to)
    values (new.id, (select auth.uid()), 'assignment', new.assigned_to);
  end if;
  return new;
end $$;
create trigger anomalies_history after update on public.anomalies
  for each row execute function private.anomalies_history();

-- ───────────────────────────── default settings ─────────────────────────────
insert into public.system_settings (key, value, description, is_public) values
  ('company_name',                 '"Vanguard Commercial Distribution"', 'Display name shown in the application', true),
  ('currency',                     '"USD"',  'ISO currency code used for display', true),
  ('anomaly.overdue_days',         '7',      'Shipment is flagged when this many days past its expected delivery date', false),
  ('anomaly.large_txn_multiple',   '8',      'Completed payment is flagged above this multiple of its segment median (and above the segment 99th percentile)', false),
  ('anomaly.high_qty_multiple',    '6',      'Line quantity is flagged above this multiple of the product median quantity', false),
  ('anomaly.high_qty_min_units',   '50',     'Minimum line quantity before the high-quantity rule can fire', false),
  ('anomaly.price_deviation_pct',  '20',     'Line unit price deviating from list price by more than this percentage is flagged', false),
  ('anomaly.failed_payment_count', '3',      'Failed payment attempts on one order that trigger a flag', false),
  ('anomaly.burst_count',          '5',      'Transactions by one customer within the burst window that trigger a flag', false),
  ('anomaly.burst_minutes',        '15',     'Length of the transaction burst window in minutes', false),
  ('anomaly.volume_zscore',        '3',      'Weekly category sales deviation (in standard deviations) that triggers a flag', false),
  ('anomaly.volume_min_change_pct','60',     'Minimum relative weekly change before the sales-volume rule can fire', false),
  ('anomaly.adjustment_min_units', '100',    'Absolute units above which an inventory adjustment is flagged', false)
on conflict (key) do nothing;

-- ───────────────────────────── row level security ─────────────────────────────
alter table public.profiles            enable row level security;
alter table public.suppliers           enable row level security;
alter table public.products            enable row level security;
alter table public.customers           enable row level security;
alter table public.orders              enable row level security;
alter table public.order_items         enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.shipments           enable row level security;
alter table public.transactions        enable row level security;
alter table public.anomaly_rules       enable row level security;
alter table public.anomalies           enable row level security;
alter table public.anomaly_reviews     enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.system_settings     enable row level security;
alter table public.job_runs            enable row level security;

-- Any active member (admin / analyst / viewer) can read business data.
do $$
declare t text;
begin
  foreach t in array array['suppliers','products','customers','orders','order_items','inventory_movements',
                           'shipments','transactions','anomaly_rules','anomalies','anomaly_reviews'] loop
    execute format('create policy "members read" on public.%I for select to authenticated
                    using ((select private.is_member()))', t);
  end loop;
end $$;

-- Administrator-only writes to business records.
create policy "admin insert" on public.products for insert to authenticated with check ((select private.is_admin()));
create policy "admin update" on public.products  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin update" on public.customers for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin update" on public.suppliers for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin update" on public.orders    for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin update" on public.shipments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin insert" on public.inventory_movements for insert to authenticated with check ((select private.is_admin()));
create policy "admin update" on public.anomaly_rules for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Anomalies: only administrators (or trusted server jobs) create them; analysts and admins work them.
create policy "admin insert" on public.anomalies for insert to authenticated with check ((select private.is_admin()));
create policy "analyst admin update" on public.anomalies for update to authenticated
  using ((select private.is_analyst_or_admin())) with check ((select private.is_analyst_or_admin()));

-- Investigation notes: analysts/admins may add notes as themselves; history rows come from triggers.
create policy "analyst admin add notes" on public.anomaly_reviews for insert to authenticated
  with check ((select private.is_analyst_or_admin()) and reviewer_id = (select auth.uid()) and action = 'note');

-- Profiles: read your own (even while pending activation) or all as admin; update own name or any as admin.
create policy "read own or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "update own or admin" on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));

-- Audit log, job history: administrators only. Rows are written by triggers / admin RPCs.
create policy "admin read" on public.audit_logs for select to authenticated using ((select private.is_admin()));
create policy "admin read"   on public.job_runs for select to authenticated using ((select private.is_admin()));
create policy "admin insert" on public.job_runs for insert to authenticated with check ((select private.is_admin()));
create policy "admin update" on public.job_runs for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Settings: public keys visible to members, everything to admins; admins write.
create policy "read public or admin" on public.system_settings for select to authenticated
  using (((select private.is_member()) and is_public) or (select private.is_admin()));
create policy "admin insert" on public.system_settings for insert to authenticated with check ((select private.is_admin()));
create policy "admin update" on public.system_settings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ───────────────────────────── explicit table grants ─────────────────────────────
-- Nothing is exposed to anon. authenticated gets only what the policies above can then narrow.
-- Scoped to this application's tables only: pre-existing objects in the project are left untouched.
do $$
declare t text;
begin
  foreach t in array array['profiles','suppliers','products','customers','orders','order_items','inventory_movements',
                           'shipments','transactions','anomaly_rules','anomalies','anomaly_reviews','audit_logs',
                           'system_settings','job_runs'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.anomalies_anomaly_number_seq, public.audit_logs_id_seq, public.job_runs_id_seq from anon, authenticated;

grant select on
  public.profiles, public.suppliers, public.products, public.customers, public.orders, public.order_items,
  public.inventory_movements, public.shipments, public.transactions, public.anomaly_rules, public.anomalies,
  public.anomaly_reviews, public.audit_logs, public.system_settings, public.job_runs
to authenticated;

grant update (full_name, role, is_active) on public.profiles to authenticated;
grant update (name, contact_name, contact_email, phone, country, city, status, lead_time_days) on public.suppliers to authenticated;
grant insert (sku, name, category, supplier_id, unit_price, unit_cost, reorder_level, is_active) on public.products to authenticated;
grant update (name, category, supplier_id, unit_price, unit_cost, reorder_level, is_active) on public.products to authenticated;
grant update (company_name, contact_name, contact_email, phone, region, country, city, segment, credit_limit, is_active) on public.customers to authenticated;
grant update (status, required_date, assigned_to, notes, subtotal_amount, discount_amount, tax_amount, shipping_amount, total_amount) on public.orders to authenticated;
grant update (carrier, tracking_number, status, dispatched_at, expected_delivery_date, delivered_at) on public.shipments to authenticated;
grant insert (product_id, movement_type, quantity_delta, location, reason, created_by, order_id, supplier_id) on public.inventory_movements to authenticated;
grant update (enabled) on public.anomaly_rules to authenticated;
grant insert on public.anomalies to authenticated;
grant update (status, assigned_to, resolution_notes) on public.anomalies to authenticated;
grant insert (anomaly_id, reviewer_id, action, note) on public.anomaly_reviews to authenticated;
grant insert, update (value, description, is_public, updated_by) on public.system_settings to authenticated;
grant insert, update on public.job_runs to authenticated;

grant usage on schema private to authenticated;
grant execute on function private.current_app_role(), private.is_member(), private.is_admin(),
  private.is_analyst_or_admin(), private.is_service_context() to authenticated;
-- write_audit is invoked by admin RPCs running as the caller; the private schema is not exposed
-- through the Data API, so this is not reachable directly from clients.
grant execute on function private.write_audit(text, text, text, jsonb) to authenticated;
