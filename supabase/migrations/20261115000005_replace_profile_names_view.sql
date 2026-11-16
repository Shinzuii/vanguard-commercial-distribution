-- Replaces the SECURITY DEFINER view v_profile_names (flagged by the Supabase security advisor)
-- with a narrowly scoped, membership-checked helper function and a pick-list RPC.
create or replace function private.profile_name(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.full_name from public.profiles p where p.id = p_id and p.is_active and private.is_member()
$$;

create or replace view public.v_anomalies_list with (security_invoker = true) as
select a.id, a.anomaly_number, 'ANM-' || lpad(a.anomaly_number::text, 6, '0') as code,
       a.rule_id, a.category, a.classification, a.severity, a.entity_type, a.entity_id, a.entity_label,
       a.title, a.description, a.expected_value, a.actual_value, a.evidence, a.status, a.assigned_to,
       private.profile_name(a.assigned_to) as assignee_name, a.resolution_notes, a.recurrence_of, a.occurred_at, a.detected_at,
       a.resolved_at, a.created_at, a.updated_at
  from public.anomalies a;

drop view public.v_profile_names;

-- Pick-list of people an anomaly can be assigned to. Returns names only, and only to active members.
create or replace function public.list_assignable_users()
returns table (id uuid, full_name text, role public.app_role)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.role
    from public.profiles p
   where p.is_active and p.role in ('admin', 'analyst') and private.is_member()
   order by p.full_name nulls last
$$;
revoke execute on function public.list_assignable_users() from public, anon;
grant execute on function public.list_assignable_users() to authenticated;
