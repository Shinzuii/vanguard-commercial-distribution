import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, PageHeader, Section, Skeleton, Badge } from '@/components/ui';
import { EditDialog } from '@/components/EditDialog';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useAuth } from '@/contexts/AuthContext';
import { friendlyError } from '@/lib/errors';
import { dateTime } from '@/lib/format';

interface S { key: string; value: unknown; description: string | null; is_public: boolean; updated_at: string }
interface Rule { rule_id: string; name: string; category: string; description: string; enabled: boolean }

export default function Settings() {
  const toast = useToast(); const qc = useQueryClient(); const { profile } = useAuth(); const [edit, setEdit] = useState<S | null>(null);
  const q = useQuery({ queryKey: ['settings'], queryFn: async () => {
    const [s, r] = await Promise.all([supabase.from('system_settings').select('*').order('key'), supabase.from('anomaly_rules').select('rule_id,name,category,description,enabled').order('rule_id')]);
    if (s.error) throw s.error; if (r.error) throw r.error; return { s: s.data as S[], r: r.data as Rule[] };
  } });
  async function toggleRule(r: Rule) {
    const { data, error } = await supabase.from('anomaly_rules').update({ enabled: !r.enabled }).eq('rule_id', r.rule_id).select();
    if (error || !data?.length) return toast.error(error ? friendlyError(error) : 'You do not have permission to change this rule.');
    toast.success(`${r.rule_id} ${r.enabled ? 'disabled' : 'enabled'}.`); await qc.invalidateQueries({ queryKey: ['settings'] });
  }
  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  if (q.error) return <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />;
  const editable = (s: S) => !s.key.startsWith('seed.');
  return (
    <>
      <PageHeader title="System settings" description="Detection thresholds and company-wide values. Changes take effect on the next scan." />
      <div className="space-y-4">
        <Section title="Settings">
          {q.data!.s.length === 0 ? <EmptyState title="No settings" /> : (
            <table className="w-full"><thead><tr><th className="th">Key</th><th className="th">Value</th><th className="th">Description</th><th className="th">Updated</th><th className="th" /></tr></thead>
              <tbody className="divide-y divide-line">{q.data!.s.map((s) => (
                <tr key={s.key}><td className="td font-mono text-xs">{s.key}</td><td className="td font-medium">{JSON.stringify(s.value)}</td><td className="td text-muted">{s.description}</td><td className="td">{dateTime(s.updated_at)}</td>
                  <td className="td">{editable(s) ? <Button size="sm" onClick={() => setEdit(s)}>Edit</Button> : <Badge>Read-only</Badge>}</td></tr>))}</tbody></table>)}
        </Section>
        <Section title="Detection rules" description="Disabled rules are skipped by the scan; existing findings are kept.">
          <ul className="divide-y divide-line">{q.data!.r.map((r) => (
            <li key={r.rule_id} className="py-2 flex items-center justify-between gap-3"><div className="min-w-0"><div className="text-sm font-medium">{r.rule_id} · {r.name}</div><div className="text-xs text-muted">{r.description}</div></div>
              <Button size="sm" aria-pressed={r.enabled} onClick={() => toggleRule(r)}>{r.enabled ? 'Enabled' : 'Disabled'}</Button></li>))}</ul>
        </Section>
      </div>
      {edit && <EditDialog open onClose={() => setEdit(null)} title={`Edit ${edit.key}`} initial={{ value: typeof edit.value === 'string' ? edit.value : JSON.stringify(edit.value) }}
        fields={[{ name: 'value', label: 'Value (number, text, or JSON)', type: 'text', required: true, max: 200 }]}
        onSave={async (v) => {
          const raw = String(v.value); let parsed: unknown; try { parsed = JSON.parse(raw); } catch { parsed = raw; }
          if (edit.key.startsWith('anomaly.') && (typeof parsed !== 'number' || !(parsed > 0))) throw new Error('Detection thresholds must be positive numbers.');
          const { data, error } = await supabase.from('system_settings').update({ value: parsed, updated_by: profile?.id }).eq('key', edit.key).select();
          if (error) throw error; if (!data?.length) throw new Error('You do not have permission to change this setting.');
          toast.success('Setting saved.'); await qc.invalidateQueries({ queryKey: ['settings'] });
        }} />}
    </>
  );
}
