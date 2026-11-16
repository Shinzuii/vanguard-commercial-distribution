-- The seed scripts suppress audit rows for bulk data via the app.skip_audit setting. Only honour
-- that switch for trusted server contexts (SQL editor, migrations, service role), never for a
-- signed-in end user.
create or replace function private.write_audit(p_action text, p_entity_type text, p_entity_id text, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.skip_audit', true), '') = 'on' and private.is_service_context() then
    return;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, details)
  values ((select auth.uid()), private.current_app_role(), p_action, p_entity_type, p_entity_id,
          coalesce(p_details, '{}'::jsonb));
end $$;
