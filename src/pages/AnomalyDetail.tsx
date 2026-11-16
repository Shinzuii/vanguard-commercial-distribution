import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/mutations';
import { Button, EmptyState, ErrorState, Field, KeyValue, PageHeader, Section, Select, SeverityBadge, Skeleton, StatusBadge } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { friendlyError } from '@/lib/errors';
import { dateTime } from '@/lib/format';

const ENTITY_PATH: Record<string, (id: string) => string> = { order: (id) => `/orders/${id}`, product: () => '/products', customer: () => '/customers', supplier: () => '/suppliers', transaction: () => '/transactions', shipment: () => '/shipments' };
type A = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export default function AnomalyDetail() {
  const { id = '' } = useParams(); const { canReview, isAdmin, profile } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [note, setNote] = useState(''); const [resolution, setResolution] = useState(''); const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ['anomaly', id],
    queryFn: async () => {
      const [a, h, rule, users] = await Promise.all([
        supabase.from('v_anomalies_list').select('*').eq('id', id).maybeSingle(),
        supabase.from('anomaly_reviews').select('id,action,from_status,to_status,assigned_to,note,created_at,reviewer_id').eq('anomaly_id', id).order('created_at', { ascending: false }),
        supabase.from('anomaly_rules').select('rule_id,name,description').limit(20),
        canReview ? rpc<{ id: string; full_name: string | null; role: string }[]>('list_assignable_users') : Promise.resolve([]),
      ]);
      if (a.error) throw a.error; if (h.error) throw h.error;
      return { a: a.data as A | null, history: (h.data ?? []) as A[], rules: (rule.data ?? []) as A[], users };
    },
  });

  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  if (q.error) return <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />;
  const a = q.data?.a;
  if (!a) return <EmptyState title="Anomaly not found" hint="It may not exist or you may not have access." />;
  const names = new Map((q.data!.users ?? []).map((u) => [u.id, u.full_name ?? 'User']));
  const rule = q.data!.rules.find((r) => r.rule_id === a.rule_id);
  const closed = a.status === 'resolved' || a.status === 'dismissed';

  async function act(args: Record<string, unknown>, ok: string) {
    setBusy(true);
    try { await rpc('review_anomaly', { p_id: id, ...args }); toast.success(ok); setNote(''); setResolution(''); await qc.invalidateQueries(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  const evidence = a.evidence && typeof a.evidence === 'object' ? Object.entries(a.evidence as Record<string, unknown>) : [];
  const link = ENTITY_PATH[a.entity_type]?.(a.entity_id);

  return (
    <>
      <PageHeader title={`${a.code} — ${a.title}`} crumbs={[{ label: 'Anomaly Center', to: '/anomalies' }, { label: a.code }]}
        actions={<><SeverityBadge severity={a.severity} /><StatusBadge status={a.status} /></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <Section title="Why this was flagged">
            <p className="text-sm mb-4">{a.description}</p>
            <KeyValue items={[
              { k: 'Rule', v: `${a.rule_id} — ${rule?.name ?? ''}` }, { k: 'Category', v: a.category }, { k: 'Classification', v: String(a.classification).replace(/_/g, ' ') },
              { k: 'Expected', v: a.expected_value }, { k: 'Actual', v: a.actual_value }, { k: 'Occurred', v: dateTime(a.occurred_at) },
              { k: 'Detected', v: dateTime(a.detected_at) },
              { k: 'Affected record', v: link ? <Link className="text-primary hover:underline" to={link}>{a.entity_type}: {a.entity_label}</Link> : a.entity_label },
              ...(a.recurrence_of ? [{ k: 'Recurrence', v: <Link className="text-primary hover:underline" to={`/anomalies/${a.recurrence_of}`}>Recurs a previously resolved finding</Link> }] : []),
            ]} />
            {rule?.description && <p className="text-xs text-muted mt-4">Rule logic: {rule.description}</p>}
          </Section>
          <Section title="Evidence">
            {evidence.length === 0 ? <p className="text-sm text-muted">No structured evidence recorded.</p> : (
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">{evidence.map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="text-xs text-muted">{k.replace(/_/g, ' ')}</dt><dd className="font-mono text-xs break-words">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>))}</dl>)}
          </Section>
          <Section title="History">
            {q.data!.history.length === 0 ? <p className="text-sm text-muted">No activity yet.</p> : (
              <ol className="space-y-3">{q.data!.history.map((h) => (
                <li key={h.id} className="text-sm border-l-2 border-line pl-3">
                  <div className="text-xs text-muted">{dateTime(h.created_at)} · {names.get(h.reviewer_id) ?? 'System'}</div>
                  {h.action === 'status_change' && <div>Status: <StatusBadge status={h.from_status} /> → <StatusBadge status={h.to_status} /></div>}
                  {h.action === 'assignment' && <div>Assigned to {h.assigned_to ? names.get(h.assigned_to) ?? 'a user' : 'nobody (unassigned)'}</div>}
                  {h.note && <div className="mt-1 whitespace-pre-wrap">{h.note}</div>}
                </li>))}</ol>)}
          </Section>
        </div>
        <div className="space-y-4">
          <Section title="Investigation">
            {closed && a.resolution_notes && <div className="mb-3 text-sm"><div className="text-xs text-muted">Resolution</div>{a.resolution_notes}</div>}
            <div className="text-sm mb-3"><span className="text-xs text-muted block">Assignee</span>{a.assignee_name ?? 'Unassigned'}</div>
            {!canReview ? <p className="text-xs text-muted">Your role is read-only. Analysts and administrators can investigate anomalies.</p> : (
              <div className="space-y-3">
                {!isAdmin && <p className="text-xs text-muted">Analysts can investigate, assign to themselves and add notes. Only administrators resolve, dismiss or reopen.</p>}
                <Field label="Assign to" htmlFor="assign">
                  <Select id="assign" value={a.assigned_to ?? ''} disabled={busy} onChange={(e) => act({ p_set_assignee: true, p_assigned_to: e.target.value || null }, 'Assignment updated.')}>
                    <option value="">Unassigned</option>{(q.data!.users ?? []).filter((u) => isAdmin || u.id === profile?.id).map((u) => <option key={u.id} value={u.id}>{u.full_name ?? 'User'} ({u.role})</option>)}
                  </Select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  {a.status === 'new' && <Button size="sm" disabled={busy} onClick={() => act({ p_status: 'investigating' }, 'Marked as investigating.')}>Start investigating</Button>}
                  {closed && isAdmin && <Button size="sm" disabled={busy} onClick={() => act({ p_status: 'investigating' }, 'Reopened.')}>Reopen</Button>}
                </div>
                {!closed && isAdmin && (
                  <Field label="Resolution explanation" htmlFor="res" hint="Required to resolve or dismiss.">
                    <textarea id="res" className="ctl min-h-[70px]" value={resolution} maxLength={1000} onChange={(e) => setResolution(e.target.value)} />
                    <div className="flex gap-2 mt-2">
                      <Button size="sm" variant="primary" disabled={busy || !resolution.trim()} onClick={() => act({ p_status: 'resolved', p_resolution: resolution }, 'Marked as resolved.')}>Resolve</Button>
                      <Button size="sm" disabled={busy || !resolution.trim()} onClick={() => act({ p_status: 'dismissed', p_resolution: resolution }, 'Dismissed.')}>Dismiss</Button>
                    </div>
                  </Field>)}
                <Field label="Add a note" htmlFor="note">
                  <textarea id="note" className="ctl min-h-[70px]" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                  <Button size="sm" className="mt-2" disabled={busy || !note.trim()} onClick={() => act({ p_note: note }, 'Note added.')}>Add note</Button>
                </Field>
              </div>)}
          </Section>
        </div>
      </div>
    </>
  );
}
