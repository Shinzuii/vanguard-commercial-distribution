import { supabase } from '@/lib/supabase';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Play } from 'lucide-react';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { Button, ErrorState, PageHeader, Section, SeverityBadge, Skeleton, StatusBadge } from '@/components/ui';
import { AXIS, C, GRID, tooltipStyle } from '@/components/charts/ChartCard';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { useAuth } from '@/contexts/AuthContext';
import { useDateRange } from '@/contexts/DateRangeContext';
import { useToast } from '@/contexts/ToastContext';
import { rpc } from '@/lib/mutations';
import { friendlyError } from '@/lib/errors';
import { dateTime, int, shortDate } from '@/lib/format';
import { bucketFor } from '@/lib/dates';

interface Row { id: string; code: string; rule_id: string; category: string; classification: string; severity: string; entity_type: string; entity_label: string | null; title: string; status: string; assignee_name: string | null; occurred_at: string; detected_at: string }
interface Stats { by_severity: { severity: string; count: number }[]; open: number; resolved: number; top_categories: { category: string; count: number }[]; trend: { bucket: string; count: number }[]; avg_resolution_hours: number | null; resolved_sample: number }
const spec: TableSpec = { from: 'v_anomalies_list', select: 'id,code,rule_id,category,classification,severity,entity_type,entity_label,title,status,assignee_name,occurred_at,detected_at', searchCols: ['code', 'title', 'entity_label', 'category'], defaultSort: { col: 'detected_at', asc: false }, tiebreak: 'id' };
const SEV_ORDER = ['critical', 'high', 'medium', 'low'];

export default function Anomalies() {
  const nav = useNavigate(); const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const { range } = useDateRange();
  const [sev, setSev] = useState(''); const [status, setStatus] = useState(''); const [rule, setRule] = useState(''); const [cls, setCls] = useState(''); const [ent, setEnt] = useState('');
  const [scanning, setScanning] = useState(false);
  const filters: Filter[] = [{ col: 'severity', op: 'eq', value: sev }, { col: 'status', op: 'eq', value: status }, { col: 'rule_id', op: 'eq', value: rule }, { col: 'classification', op: 'eq', value: cls }, { col: 'entity_type', op: 'eq', value: ent }];
  const table = useTable<Row>(spec, filters);
  const stats = useQuery({ queryKey: ['anomaly-stats', range.from, range.to], queryFn: () => rpc<Stats>('anomaly_stats', { p_from: range.from, p_to: range.to, p_bucket: bucketFor(range) }) });
  const rules = useQuery({ queryKey: ['anomaly-rules'], queryFn: async () => { const { data, error } = await supabase.from('anomaly_rules').select('rule_id,name,enabled').order('rule_id'); if (error) throw error; return data as { rule_id: string; name: string; enabled: boolean }[]; } });

  async function scan() {
    setScanning(true);
    try {
      const r = await rpc<{ out_rule_id: string; out_inserted: number }[]>('run_anomaly_scan');
      const n = r.reduce((a, b) => a + Number(b.out_inserted), 0);
      toast.success(n === 0 ? 'Scan complete. No new anomalies (existing open items are not duplicated).' : `Scan complete. ${n} new anomalies recorded.`);
      await qc.invalidateQueries();
    } catch (e) { toast.error(friendlyError(e)); } finally { setScanning(false); }
  }

  const cols: Column<Row>[] = [
    { key: 'c', header: 'ID', sort: 'code', cell: (r) => <span className="font-medium text-primary">{r.code}</span>, csv: (r) => r.code },
    { key: 'sv', header: 'Severity', sort: 'severity', cell: (r) => <SeverityBadge severity={r.severity} />, csv: (r) => r.severity },
    { key: 't', header: 'Finding', sort: 'title', cell: (r) => <><span className="font-medium">{r.title}</span><div className="text-xs text-muted">{r.rule_id} · {r.category} · {r.entity_type}: {r.entity_label}</div></>, csv: (r) => r.title },
    { key: 'cl', header: 'Type', sort: 'classification', cell: (r) => r.classification.replace(/_/g, ' '), csv: (r) => r.classification },
    { key: 's', header: 'Status', sort: 'status', cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: 'a', header: 'Assignee', sort: 'assignee_name', cell: (r) => r.assignee_name ?? 'Unassigned', csv: (r) => r.assignee_name },
    { key: 'd', header: 'Detected', sort: 'detected_at', cell: (r) => dateTime(r.detected_at), csv: (r) => r.detected_at },
  ];
  const s = stats.data;
  const sevData = SEV_ORDER.map((k) => ({ severity: k, count: Number(s?.by_severity.find((x) => x.severity === k)?.count ?? 0) }));

  return (
    <>
      <PageHeader title="Anomaly Center" description="Fourteen explainable rules. Every finding shows the expected value, the actual value and the evidence behind it. Statistics follow the global date range of the dashboard."
        actions={isAdmin ? <Button variant="primary" onClick={scan} loading={scanning}><Play className="h-4 w-4" aria-hidden />Run detection scan</Button> : undefined} />
      {stats.error ? <ErrorState message={friendlyError(stats.error)} onRetry={() => stats.refetch()} /> : (
        <div className="grid gap-3 lg:grid-cols-4 mb-4">
          {!s ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />) : <>
            <Section title="Open"><p className="text-3xl font-semibold tabular-nums">{int(s.open)}</p><p className="text-xs text-muted">New or investigating, occurred in range</p></Section>
            <Section title="Closed"><p className="text-3xl font-semibold tabular-nums">{int(s.resolved)}</p><p className="text-xs text-muted">Resolved or dismissed</p></Section>
            <Section title="Avg. time to resolve"><p className="text-3xl font-semibold tabular-nums">{s.avg_resolution_hours != null ? `${s.avg_resolution_hours} h` : '—'}</p><p className="text-xs text-muted">Based on {int(s.resolved_sample)} resolved</p></Section>
            <Section title="By severity"><div className="h-20"><ResponsiveContainer><BarChart data={sevData}><XAxis dataKey="severity" {...AXIS} tickFormatter={(v: string) => v[0].toUpperCase() + v.slice(1)} /><Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Anomalies']} />
              <Bar dataKey="count" radius={[3, 3, 0, 0]}>{sevData.map((d) => <Cell key={d.severity} fill={d.severity === 'critical' || d.severity === 'high' ? C(5) : d.severity === 'medium' ? C(3) : C(1)} />)}</Bar></BarChart></ResponsiveContainer></div></Section>
          </>}
        </div>)}
      {s && s.trend.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2 mb-4">
          <Section title="Detections over time"><div className="h-48" role="img" aria-label="Anomalies over time"><ResponsiveContainer><LineChart data={s.trend}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="bucket" tickFormatter={shortDate} {...AXIS} /><YAxis {...AXIS} width={32} allowDecimals={false} />
            <Tooltip {...tooltipStyle} labelFormatter={(l) => shortDate(String(l))} formatter={(v: number) => [int(v), 'Anomalies']} /><Line dataKey="count" stroke={C(1)} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div></Section>
          <Section title="Top categories"><div className="h-48" role="img" aria-label="Top anomaly categories"><ResponsiveContainer><BarChart data={s.top_categories} layout="vertical" margin={{ left: 40 }}><CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" {...AXIS} allowDecimals={false} /><YAxis type="category" dataKey="category" {...AXIS} width={130} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Anomalies']} /><Bar dataKey="count" fill={C(4)} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div></Section>
        </div>)}
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} onRowClick={(r) => nav(`/anomalies/${r.id}`)} exportName="anomalies" searchPlaceholder="Search ID, title, entity, category…"
        hasActiveFilters={!!(sev || status || rule || cls || ent)} onClear={() => { setSev(''); setStatus(''); setRule(''); setCls(''); setEnt(''); }}
        filters={<>
          <FilterSelect label="Severity" value={sev} onChange={setSev} options={opts(SEV_ORDER)} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={opts(['new', 'investigating', 'resolved', 'dismissed'])} />
          <FilterSelect label="Rule" value={rule} onChange={setRule} options={(rules.data ?? []).map((r) => ({ value: r.rule_id, label: `${r.rule_id} ${r.name}` }))} />
          <FilterSelect label="Type" value={cls} onChange={setCls} options={opts(['integrity_violation', 'business_rule', 'statistical_outlier'])} />
          <FilterSelect label="Entity" value={ent} onChange={setEnt} options={opts(['order', 'product', 'customer', 'supplier', 'transaction', 'shipment'])} />
        </>}
        emptyTitle="No anomalies found" emptyHint="Run a detection scan to evaluate all rules against current data." />
    </>
  );
}
