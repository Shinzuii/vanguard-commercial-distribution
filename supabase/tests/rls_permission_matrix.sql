-- RLS, permission-matrix, anomaly and data-verification tests.
-- Runs entirely inside one DO block that creates throw-away users and ALWAYS ends by raising an
-- exception, so nothing it does is ever committed. The exception text is the test report:
--   "TESTS PASSED ..." or "TESTS FAILED ..." followed by one line per check.
-- Run as the postgres role (SQL editor / psql / MCP execute_sql). It never touches real accounts.

create or replace function pg_temp.rec(acc text, name text, ok boolean, detail text default '') returns text
language sql as $$ select acc || case when ok then E'  PASS  ' else E'  FAIL  ' end || name ||
                  case when detail <> '' then ' — ' || detail else '' end || E'\n' $$;

do $$
declare
  r text := ''; cnt bigint; cnt2 bigint; err text; ok boolean; n int;
  u_admin   uuid := 'a0000000-0000-4000-8000-000000000001';
  u_analyst uuid := 'a0000000-0000-4000-8000-000000000002';
  u_viewer  uuid := 'a0000000-0000-4000-8000-000000000003';
  u_pending uuid := 'a0000000-0000-4000-8000-000000000004';
  an_id uuid; prod_id uuid; stock0 int; stock1 int; before_total bigint; ins1 bigint; ins2 bigint;
begin
  -- ── setup (service context: no JWT, postgres) ──
  perform set_config('request.jwt.claims', '', true);
  insert into auth.users (id, email) values
    (u_admin,'t-admin@test.invalid'), (u_analyst,'t-analyst@test.invalid'), (u_viewer,'t-viewer@test.invalid'), (u_pending,'t-pending@test.invalid');
  r := pg_temp.rec(r, 'new sign-up defaults to viewer and inactive', exists (select 1 from public.profiles where id = u_pending and role = 'viewer' and not is_active));
  update public.profiles set role = 'admin',   is_active = true where id = u_admin;
  update public.profiles set role = 'analyst', is_active = true where id = u_analyst;
  update public.profiles set role = 'viewer',  is_active = true where id = u_viewer;

  select id into an_id from public.anomalies where status = 'new' limit 1;
  select id, stock_quantity into prod_id, stock0 from public.products where stock_quantity > 10 limit 1;

  -- ── anon ──
  set local role anon;
  begin perform 1 from public.orders limit 1; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'anon cannot read orders', err is not null, coalesce(err, 'READ SUCCEEDED'));
  begin perform 1 from public.v_orders_list limit 1; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'anon cannot read v_orders_list', err is not null, coalesce(err, 'READ SUCCEEDED'));
  begin perform public.dashboard_kpis(current_date - 30, current_date); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'anon cannot call dashboard_kpis', err is not null, coalesce(err, 'CALL SUCCEEDED'));
  begin perform public.global_search('ORD'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'anon cannot call global_search', err is not null, coalesce(err, 'CALL SUCCEEDED'));
  reset role;

  -- ── pending (inactive) user ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_pending, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into cnt from public.orders;
  r := pg_temp.rec(r, 'inactive user sees zero orders', cnt = 0, cnt::text || ' rows');
  select count(*) into cnt from public.customers;
  r := pg_temp.rec(r, 'inactive user sees zero customers', cnt = 0, cnt::text || ' rows');
  select count(*) into cnt from public.profiles;
  r := pg_temp.rec(r, 'inactive user can read only own profile', cnt = 1, cnt::text || ' rows');
  begin update public.profiles set role = 'admin', is_active = true where id = u_pending; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'self-promotion to admin is blocked', err is not null, coalesce(err, 'UPDATE SUCCEEDED'));
  reset role;
  r := pg_temp.rec(r, 'profile unchanged after self-promotion attempt', exists (select 1 from public.profiles where id = u_pending and role = 'viewer' and not is_active));

  -- ── viewer ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_viewer, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into cnt from public.orders;
  r := pg_temp.rec(r, 'viewer can read orders', cnt > 2000, cnt::text || ' rows');
  select count(*) into cnt from public.v_orders_list;
  r := pg_temp.rec(r, 'viewer can read v_orders_list (security_invoker)', cnt > 2000, cnt::text || ' rows');
  select count(*) into cnt from public.audit_logs;
  r := pg_temp.rec(r, 'viewer cannot read audit logs', cnt = 0, cnt::text || ' rows');
  select count(*) into cnt from public.system_settings where not is_public;
  r := pg_temp.rec(r, 'viewer cannot read non-public settings', cnt = 0, cnt::text || ' rows');
  select count(*) into cnt from public.profiles;
  r := pg_temp.rec(r, 'viewer can read only own profile', cnt = 1, cnt::text || ' rows');
  update public.products set unit_price = unit_price + 1 where id = prod_id; get diagnostics n = row_count;
  r := pg_temp.rec(r, 'viewer cannot update products', n = 0, n::text || ' rows changed');
  begin insert into public.products (sku, name, category, unit_price, unit_cost) values ('T-VIEW', 'x', 'x', 1, 1); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot insert products', err is not null, coalesce(err, 'INSERT SUCCEEDED'));
  begin delete from public.orders; get diagnostics n = row_count; err := null; exception when others then err := sqlerrm; n := -1; end;
  r := pg_temp.rec(r, 'viewer cannot delete orders', n <= 0, coalesce(err, n::text || ' rows deleted'));
  begin perform public.review_anomaly(an_id, 'investigating'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot review anomalies', err is not null, coalesce(err, 'REVIEW SUCCEEDED'));
  begin perform public.run_anomaly_scan(); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot run detection scan', err is not null, coalesce(err, 'SCAN SUCCEEDED'));
  begin perform public.adjust_inventory(prod_id, 1, 'viewer attempt'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot adjust inventory', err is not null, coalesce(err, 'ADJUST SUCCEEDED'));
  begin perform public.admin_health_report(); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot run health report', err is not null, coalesce(err, 'REPORT SUCCEEDED'));
  begin insert into public.audit_logs (action, entity_type) values ('forged', 'x'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot forge audit log rows', err is not null, coalesce(err, 'INSERT SUCCEEDED'));
  begin update public.profiles set role = 'admin' where id = u_viewer; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'viewer cannot self-promote', err is not null, coalesce(err, 'UPDATE SUCCEEDED'));
  select count(*) into cnt from public.global_search('ORD-0000');
  r := pg_temp.rec(r, 'viewer can use global search', cnt > 0, cnt::text || ' hits');
  reset role;

  -- ── analyst ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_analyst, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.review_anomaly(an_id, 'investigating', true, u_analyst, 'analyst test note'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'analyst can assign + investigate anomaly', err is null, coalesce(err, 'ok'));
  begin perform public.review_anomaly(an_id, 'resolved'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'resolving without an explanation is rejected', err is not null, coalesce(err, 'RESOLVE SUCCEEDED'));
  begin perform public.review_anomaly(an_id, 'resolved', false, null, null, 'verified with customer'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'analyst cannot resolve anomalies (admin-only)', err is not null, coalesce(err, 'RESOLVE SUCCEEDED'));
  begin perform public.review_anomaly(an_id, null, true, u_admin); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'analyst cannot assign anomalies to someone else', err is not null, coalesce(err, 'ASSIGN SUCCEEDED'));
  select count(*) into cnt from public.anomaly_reviews where anomaly_id = an_id;
  r := pg_temp.rec(r, 'review history recorded (note + status/assignment changes)', cnt >= 3, cnt::text || ' history rows');
  update public.products set unit_price = unit_price + 1 where id = prod_id; get diagnostics n = row_count;
  r := pg_temp.rec(r, 'analyst cannot update products', n = 0, n::text || ' rows changed');
  begin perform public.run_anomaly_scan(); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'analyst cannot run detection scan', err is not null, coalesce(err, 'SCAN SUCCEEDED'));
  begin perform public.adjust_inventory(prod_id, 1, 'analyst attempt'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'analyst cannot adjust inventory', err is not null, coalesce(err, 'ADJUST SUCCEEDED'));
  select count(*) into cnt from public.audit_logs;
  r := pg_temp.rec(r, 'analyst cannot read audit logs', cnt = 0, cnt::text || ' rows');
  select count(*) into cnt from public.profiles;
  r := pg_temp.rec(r, 'analyst can read only own profile', cnt = 1, cnt::text || ' rows');
  select count(*) into cnt from public.report_carrier_performance(current_date - 400, current_date);
  r := pg_temp.rec(r, 'analyst can run reports', cnt > 0, cnt::text || ' carriers');
  reset role;

  -- ── admin ──
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into cnt from public.profiles;
  r := pg_temp.rec(r, 'admin can read all profiles', cnt >= 4, cnt::text || ' rows');
  update public.products set unit_price = unit_price + 1 where id = prod_id; get diagnostics n = row_count;
  r := pg_temp.rec(r, 'admin can update products', n = 1, n::text || ' rows changed');
  begin perform public.adjust_inventory(prod_id, 5, 'admin test adjustment'); err := null; exception when others then err := sqlerrm; end;
  select stock_quantity into stock1 from public.products where id = prod_id;
  r := pg_temp.rec(r, 'admin adjustment moves stock through the ledger', err is null and stock1 = stock0 + 5, coalesce(err, stock0 || ' -> ' || stock1));
  begin perform public.adjust_inventory(prod_id, -1000000, 'impossible removal'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'adjustment that would make stock negative is rejected', err is not null, coalesce(err, 'ADJUST SUCCEEDED'));
  begin update public.inventory_movements set quantity_delta = 0 where product_id = prod_id; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'inventory ledger is append-only (even for admin)', err is not null, coalesce(err, 'UPDATE SUCCEEDED'));
  begin update public.profiles set role = 'viewer' where id = u_admin; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'admin cannot change own role', err is not null, coalesce(err, 'UPDATE SUCCEEDED'));
  begin update public.profiles set is_active = true, role = 'analyst' where id = u_pending; err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'admin can activate a pending user', err is null and exists (select 1 from public.profiles where id = u_pending and is_active and role = 'analyst'), coalesce(err, 'ok'));
  begin perform public.review_anomaly(an_id, 'resolved', false, null, null, 'verified with customer'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'admin can resolve an anomaly with an explanation', err is null and exists (select 1 from public.anomalies where id = an_id and status = 'resolved' and resolved_at is not null), coalesce(err, 'ok'));
  begin perform public.review_anomaly(an_id, 'investigating'); err := null; exception when others then err := sqlerrm; end;
  r := pg_temp.rec(r, 'admin can reopen a resolved anomaly', err is null and exists (select 1 from public.anomalies where id = an_id and status = 'investigating'), coalesce(err, 'ok'));
  select count(*) into cnt from public.audit_logs where entity_type = 'profiles';
  r := pg_temp.rec(r, 'admin can read audit logs (role change was audited)', cnt > 0, cnt::text || ' profile audit rows');

  -- idempotent detection
  select count(*) into before_total from public.anomalies;
  select coalesce(sum(out_inserted), 0) into ins1 from public.run_anomaly_scan();
  select coalesce(sum(out_inserted), 0) into ins2 from public.run_anomaly_scan();
  select count(*) into cnt from public.anomalies;
  r := pg_temp.rec(r, 'scan is idempotent: second consecutive scan inserts nothing', ins2 = 0, 'first scan +' || ins1 || ', second +' || ins2);
  r := pg_temp.rec(r, 'anomaly total equals before + first-scan inserts', cnt = before_total + ins1, before_total || ' + ' || ins1 || ' = ' || cnt);

  select (admin_health.total_records)::bigint into cnt from (select (public.admin_health_report() ->> 'total_records')::bigint as total_records) admin_health;
  r := pg_temp.rec(r, 'persisted record count is at least 15,000', cnt >= 15000, cnt::text || ' records');
  reset role;

  -- ── data verification (postgres) ──
  perform set_config('request.jwt.claims', '', true);
  select count(*) into cnt from (select rule_id, entity_type, entity_id from public.anomalies where status <> 'resolved'
                                 group by 1, 2, 3 having count(*) > 1) d;
  r := pg_temp.rec(r, 'no duplicate open anomalies per (rule, entity)', cnt = 0, cnt::text || ' duplicate groups');
  select count(*) into cnt from public.anomaly_rules ar where not exists (select 1 from public.anomalies a where a.rule_id = ar.rule_id);
  r := pg_temp.rec(r, 'every one of the 14 rules has at least one detected case', cnt = 0 and (select count(*) from public.anomaly_rules) = 14, cnt::text || ' rules with no cases');
  select count(*) into cnt from public.products p where p.stock_quantity <> coalesce((select sum(quantity_delta) from public.inventory_movements m where m.product_id = p.id), 0);
  r := pg_temp.rec(r, 'stock levels equal the movement ledger for every product', cnt = 0, cnt::text || ' mismatches');
  select count(*) into cnt from public.orders where total_amount <> subtotal_amount - discount_amount + tax_amount + shipping_amount;
  r := pg_temp.rec(r, 'order totals obey the total formula', cnt = 0, cnt::text || ' violations');
  select count(*) into cnt from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  r := pg_temp.rec(r, 'RLS is enabled on every public table', cnt = 0, cnt::text || ' tables without RLS');
  select count(*) into cnt from information_schema.table_privileges where grantee = 'anon' and table_schema = 'public';
  r := pg_temp.rec(r, 'anon holds no table privileges in public', cnt = 0, cnt::text || ' grants');

  if position('  FAIL  ' in r) > 0 then
    raise exception E'TESTS FAILED\n%', r;
  end if;
  raise exception E'TESTS PASSED (%/% checks) — rolled back by design\n%', (length(r) - length(replace(r, '  PASS  ', ''))) / 8, (length(r) - length(replace(r, E'\n', ''))), r;
end $$;
