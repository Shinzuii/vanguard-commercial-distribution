import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle, CircleDashed } from 'lucide-react';
import { Button, ErrorState, PageHeader, Section, Skeleton, Badge } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/mutations';
import { useToast } from '@/contexts/ToastContext';
import { friendlyError } from '@/lib/errors';
import { dateTime, int } from '@/lib/format';

interface Check { key: string; label: string; status: 'healthy' | 'warning' | 'failed' | 'not_checked'; value?: unknown; detail?: string }
interface Report { generated_at: string; total_records: number; table_counts: Record<string, number>; checks: Check[] }
const UI = {
  healthy: { tone: 'success', label: 'Healthy', icon: <CheckCircle2 className="h-3 w-3" aria-hidden /> },
  warning: { tone: 'warning', label: 'Warning', icon: <AlertTriangle className="h-3 w-3" aria-hidden /> },
  failed: { tone: 'danger', label: 'Failed', icon: <XCircle className="h-3 w-3" aria-hidden /> },
  not_checked: { tone: 'neutral', label: 'Not checked', icon: <CircleDashed className="h-3 w-3" aria-hidden /> },
} as const;

export default function Health() {
  const toast = useToast(); const qc = useQueryClient(); const [running, setRunning] = useState(false);
  const rep = useQuery({ queryKey: ['health-report'], enabled: false, queryFn: () => rpc<Report>('admin_health_report') });
  const jobs = useQuery({ queryKey: ['job-runs'], queryFn: async () => { const { data, error } = await supabase.from('job_runs').select('id,job_name,status,details,started_at').order('started_at', { ascending: false }).limit(10); if (error) throw error; return data as { id: number; job_name: string; status: string; details: unknown; started_at: string }[]; } });
  const audit = useQuery({ queryKey: ['audit'], queryFn: async () => { const { data, error } = await supabase.from('audit_logs').select('id,action,entity_type,entity_id,actor_role,created_at').order('created_at', { ascending: false }).limit(15); if (error) throw error; return data as { id: number; action: string; entity_type: string; entity_id: string | null; actor_role: string | null; created_at: string }[]; } });

  async function run() {
    setRunning(true);
    try { await rep.refetch({ throwOnError: true }); await qc.invalidateQueries({ queryKey: ['job-runs'] }); toast.success('Health checks completed.'); }
    catch (e) { toast.error(friendlyError(e)); } finally { setRunning(false); }
  }
  const r = rep.data;
  return (
    <>
      <PageHeader title="System health" description="Checks run on demand against the live database. Until you run them, every check shows as Not checked."
        actions={<Button variant="primary" onClick={run} loading={running}><RefreshCw className="h-4 w-4" aria-hidden />Run health checks</Button>} />
      <div className="space-y-4">
        <Section title="Data-quality checks" description={r ? `Run ${dateTime(r.generated_at)} · ${int(r.total_records)} persisted records` : undefined}>
          {!r ? <p className="text-sm text-muted flex items-center gap-2"><Badge icon={UI.not_checked.icon}>Not checked</Badge>Select “Run health checks”.</p> : (
            <ul className="divide-y divide-line">{r.checks.map((c) => { const u = UI[c.status] ?? UI.not_checked; return (
              <li key={c.key} className="py-2 flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-sm font-medium">{c.label}</div><div className="text-xs text-muted">{c.detail}</div></div>
                <Badge tone={u.tone} icon={u.icon}>{u.label}</Badge></li>); })}</ul>)}
        </Section>
        {r && <Section title="Table row counts"><dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-sm">{Object.entries(r.table_counts).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium tabular-nums">{int(v)}</dd></div>)}</dl></Section>}
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Recent job runs">{jobs.isLoading ? <Skeleton className="h-24" /> : jobs.error ? <ErrorState message={friendlyError(jobs.error)} onRetry={() => jobs.refetch()} /> :
            <ul className="divide-y divide-line text-sm">{jobs.data!.map((j) => <li key={j.id} className="py-2 flex justify-between"><span>{j.job_name}<span className="block text-xs text-muted">{dateTime(j.started_at)}</span></span><Badge tone={j.status === 'success' ? 'success' : j.status === 'failed' ? 'danger' : 'neutral'}>{j.status}</Badge></li>)}</ul>}</Section>
          <Section title="Recent audit log">{audit.isLoading ? <Skeleton className="h-24" /> : audit.error ? <ErrorState message={friendlyError(audit.error)} onRetry={() => audit.refetch()} /> :
            <ul className="divide-y divide-line text-sm">{audit.data!.map((a) => <li key={a.id} className="py-2"><span className="font-medium">{a.action}</span> · {a.entity_type}<span className="block text-xs text-muted">{dateTime(a.created_at)} · {a.actor_role ?? 'system'}</span></li>)}</ul>}</Section>
        </div>
      </div>
    </>
  );
}
