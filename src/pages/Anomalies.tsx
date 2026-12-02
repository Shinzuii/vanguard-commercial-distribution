import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Info } from 'lucide-react';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRangePicker } from '@/components/DateRangePicker';
import { FilterSelect } from '@/components/FilterSelect';
import { AXIS, C, ChartPanel, tooltipStyle } from '@/components/Panel';
import { CategoryBadge, Priority } from '@/components/Severity';
import { ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { monthLabel, useDateRange } from '@/contexts/DateRangeContext';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { change, int, money } from '@/lib/format';

export interface AnomalyRow {
  sales_id: number; time_key: number; month_year: string; prod_desc: string; prod_grp_desc: string; region_desc: string; account_desc: string; vendor_desc: string;
  net_sales: number; gross_sales: number; rule_code: string; rule_label: string; category: string; severity: string; severity_rank: number; explanation: string;
}
interface Sum { rule_code: string; rule_label: string; category: string; severity: string; n: number }

const RULES = [
  { value: 'NET_GT_GROSS', label: 'Net above gross' }, { value: 'NONPOS_GROSS', label: 'Gross ≤ 0' }, { value: 'ORPHAN_KEY', label: 'Missing dimension' },
  { value: 'NONPOS_NET', label: 'Net ≤ 0' }, { value: 'DUP_LINE', label: 'Possible duplicate' }, { value: 'OUTLIER_NET', label: 'Large outlier' },
];

interface Mo { time_key: number; month_year: string; month_name: string; transactions: number; net_sales: number }

/** Month-over-month swings in net sales / transaction count. A month is flagged when its change is more than 2 standard deviations from the typical change. */
function ActivityShifts() {
  const { range, months } = useDateRange();
  const last = months[months.length - 1]?.time_key ?? 36;
  const q = useQuery({ queryKey: ['rpc', 'bi_monthly', 'all', last], enabled: months.length > 0, queryFn: () => rpc<Mo[]>('bi_monthly', { p_from: 1, p_to: last }) });
  const rows = useMemo(() => {
    const d = [...(q.data ?? [])].sort((a, b) => a.time_key - b.time_key);
    const ch = d.map((m, i) => ({ m, net: i ? change(m.net_sales, d[i - 1].net_sales) : null, tx: i ? change(m.transactions, d[i - 1].transactions) : null }));
    const stat = (k: 'net' | 'tx') => { const v = ch.map((c) => c[k]).filter((x): x is number => x != null); const mu = v.reduce((a, b) => a + b, 0) / (v.length || 1); const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length || 1)) || 1; return { mu, sd }; };
    const sn = stat('net'), st = stat('tx');
    return ch.filter((c) => c.m.time_key >= range.from && c.m.time_key <= range.to).map((c) => ({
      ...c, netFlag: c.net != null && Math.abs(c.net - sn.mu) > 2 * sn.sd, txFlag: c.tx != null && Math.abs(c.tx - st.mu) > 2 * st.sd,
    })).filter((c) => c.netFlag || c.txFlag);
  }, [q.data, range]);
  return (
    <Section title="Unusual activity shifts" description="Months whose change from the previous month is unusually large (more than 2 standard deviations). These need review, they are not errors." className="mb-4">
      {q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} /> : q.isLoading ? <Skeleton className="h-20 w-full" /> : rows.length === 0
        ? <p className="text-sm text-muted py-4 text-center">No unusual month-over-month shifts in this period.</p> : (
        <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Month</th><th className="th text-right">Net sales</th><th className="th text-right">Net change</th><th className="th text-right">Transactions</th><th className="th text-right">Txn change</th><th className="th">Flag</th></tr></thead>
          <tbody className="divide-y divide-line">{rows.map((r) => (
            <tr key={r.m.time_key}><td className="td">{monthLabel(r.m)}</td><td className="td text-right tabular-nums">{money(r.m.net_sales, true)}</td>
              <td className={`td text-right tabular-nums ${r.netFlag ? 'font-semibold text-warning' : ''}`}>{r.net == null ? '—' : `${r.net > 0 ? '+' : ''}${r.net.toFixed(1)}%`}</td>
              <td className="td text-right tabular-nums">{int(r.m.transactions)}</td>
              <td className={`td text-right tabular-nums ${r.txFlag ? 'font-semibold text-warning' : ''}`}>{r.tx == null ? '—' : `${r.tx > 0 ? '+' : ''}${r.tx.toFixed(1)}%`}</td>
              <td className="td"><CategoryBadge category="needs_review" /></td></tr>))}</tbody></table></div>)}
    </Section>
  );
}

export default function Anomalies() {
  const { range, label } = useDateRange();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const args = { p_from: range.from, p_to: range.to };
  const sum = useQuery({ queryKey: ['rpc', 'bi_anomaly_summary', args], queryFn: () => rpc<Sum[]>('bi_anomaly_summary', args) });

  const filters = useMemo<Filter[]>(() => [
    { col: 'category', op: 'eq', value: sp.get('category') ?? '' },
    { col: 'severity', op: 'eq', value: sp.get('severity') ?? '' },
    { col: 'rule_code', op: 'eq', value: sp.get('rule') ?? '' },
  ], [sp]);
  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_anomalies', rpc: { fn: 'bi_anomalies', args: { p_from: range.from, p_to: range.to } }, select: '*',
    searchCols: ['account_desc', 'prod_desc', 'vendor_desc', 'region_desc', 'rule_label', 'explanation'], idCol: 'sales_id',
    defaultSort: { col: 'severity_rank', asc: false }, tiebreak: 'sales_id',
  }), [range.from, range.to]);
  const table = useTable<AnomalyRow>(spec, filters);

  const total = (sum.data ?? []).reduce((a, r) => a + r.n, 0);
  const by = (f: (r: Sum) => boolean) => (sum.data ?? []).filter(f).reduce((a, r) => a + r.n, 0);

  const cols: Column<AnomalyRow>[] = [
    { key: 'p', header: 'Priority', sort: 'severity_rank', cell: (r) => <Priority severity={r.severity} />, csv: (r) => r.severity },
    { key: 'c', header: 'Type', sort: 'category', cell: (r) => <CategoryBadge category={r.category} />, csv: (r) => r.category },
    { key: 'rule', header: 'Rule', sort: 'rule_label', cell: (r) => r.rule_label, csv: (r) => r.rule_label },
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id, csv: (r) => r.sales_id },
    { key: 'm', header: 'Month', sort: 'time_key', hideOnPhone: true, cell: (r) => r.month_year, csv: (r) => r.month_year },
    { key: 'a', header: 'Account', sort: 'account_desc', cell: (r) => r.account_desc, csv: (r) => r.account_desc },
    { key: 'n', header: 'Net', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales), csv: (r) => r.net_sales },
    { key: 'g', header: 'Gross', sort: 'gross_sales', align: 'right', hideOnPhone: true, cell: (r) => money(r.gross_sales), csv: (r) => r.gross_sales },
    { key: 'e', header: 'Why flagged', cell: (r) => <span className="block sm:max-w-[360px] sm:truncate line-clamp-3 sm:line-clamp-none" title={r.explanation}>{r.explanation}</span>, csv: (r) => r.explanation },
  ];
  const active = ['category', 'severity', 'rule'].some((k) => sp.get(k));

  return (
    <>
      <PageHeader title="Anomaly monitor" description={`Rule-based checks on sales_fact for ${label(range)}.`} actions={<DateRangePicker />} />
      <div className="card p-3 mb-4 flex gap-2 text-sm text-muted"><Info className="h-4 w-4 mt-0.5 shrink-0 text-primary" aria-hidden />
        <p><strong className="text-fg">Confirmed data errors</strong> break a basic rule (net above gross, non-positive gross, missing dimension). <strong className="text-fg">Needs review</strong> means unusual but possibly legitimate (large outliers, returns, repeat lines). Flags are a prompt to investigate, not a finding of wrongdoing.</p></div>

      {sum.error ? <ErrorState message={friendlyError(sum.error)} onRetry={() => sum.refetch()} /> : (
        <section aria-label="Anomaly summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { l: 'Total flags', v: total, q: '' }, { l: 'Confirmed data errors', v: by((r) => r.category === 'confirmed_error'), q: 'category=confirmed_error' },
            { l: 'Needs review', v: by((r) => r.category === 'needs_review'), q: 'category=needs_review' }, { l: 'High priority', v: by((r) => r.severity === 'High'), q: 'severity=High' },
          ].map((c) => (
            <button key={c.l} onClick={() => setSp(new URLSearchParams(c.q), { replace: true })} className="card card-interactive p-4 text-left">
              <span className="text-sm text-muted">{c.l}</span>
              {sum.isLoading ? <Skeleton className="h-8 w-16 mt-2" /> : <p className="text-2xl font-semibold tabular-nums mt-1">{int(c.v)}</p>}
            </button>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 my-4">
        <Section title="Flags by rule" description="Select a rule to filter the table">
          {sum.isLoading ? <Skeleton className="h-40 w-full" /> : (sum.data ?? []).length === 0 ? <p className="text-sm text-muted py-6 text-center">No rule hits in this period.</p> : (
            <ul className="divide-y divide-line">{[...(sum.data ?? [])].sort((a, b) => b.n - a.n).map((r) => (
              <li key={r.rule_code + r.severity}>
                <button className="w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2.5 text-sm hover:bg-alt/70 px-1 rounded text-left" onClick={() => setSp(new URLSearchParams({ rule: r.rule_code, severity: r.severity }), { replace: true })}>
                  <span className="flex items-center gap-2 min-w-0 basis-full sm:basis-auto"><Priority severity={r.severity} /><span className="sm:truncate">{r.rule_label}</span></span>
                  <span className="flex items-center gap-2 shrink-0"><CategoryBadge category={r.category} /><span className="tabular-nums font-medium w-10 text-right">{int(r.n)}</span></span>
                </button>
              </li>))}</ul>)}
        </Section>
        <ChartPanel<{ time_key: number; month_year: string; month_name: string; anomalies: number }[]> title="Flags over time" description="Rule hits per month" fn="bi_monthly" args={args} height={220}>
          {(rows) => (
            <ResponsiveContainer><BarChart data={[...rows].sort((a, b) => a.time_key - b.time_key).map((r) => ({ ...r, m: monthLabel(r) }))} margin={{ left: 2, right: 30, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="m" {...AXIS} interval="preserveStartEnd" minTickGap={24} /><YAxis {...AXIS} allowDecimals={false} width={30} />
              <Tooltip {...tooltipStyle} /><Bar dataKey="anomalies" name="Flags" fill={C(5)} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>)}
        </ChartPanel>
      </div>

      <ActivityShifts />
      <DataTable table={table} columns={cols} rowKey={(r) => r.sales_id + r.rule_code} onRowClick={(r) => nav(`/records/${r.sales_id}`)}
        searchPlaceholder="Search account, product, vendor, rule or sales ID" exportName="anomalies"
        chips={[['category', sp.get('category') === 'confirmed_error' ? 'Confirmed data error' : 'Needs review'], ['severity', sp.get('severity')], ['rule', RULES.find((r) => r.value === sp.get('rule'))?.label]].filter((c) => sp.get(c[0] as string)).map((c) => ({ label: `${c[0] === 'severity' ? 'Priority' : c[0] === 'category' ? 'Type' : 'Rule'}: ${c[1]}`, onRemove: () => set(c[0] as string, '') }))} hasActiveFilters={active} onClear={() => setSp({}, { replace: true })}
        emptyTitle="No anomalies match" emptyHint="No flagged record matches these filters in the selected months. Remove a filter chip or widen the date range."
        filters={<>
          <FilterSelect label="Type" value={sp.get('category') ?? ''} onChange={(v) => set('category', v)} options={[{ value: 'confirmed_error', label: 'Confirmed data error' }, { value: 'needs_review', label: 'Needs review' }]} />
          <FilterSelect label="Priority" value={sp.get('severity') ?? ''} onChange={(v) => set('severity', v)} options={[{ value: 'High', label: 'High' }, { value: 'Medium', label: 'Medium' }, { value: 'Low', label: 'Low' }]} />
          <FilterSelect label="Rule" value={sp.get('rule') ?? ''} onChange={(v) => set('rule', v)} options={RULES} />
        </>} />
      <p className="text-xs text-muted mt-3">Open a row for the explanation and links to the underlying records. <Link className="text-primary hover:underline" to="/transactions">Browse all transactions</Link>.</p>
    </>
  );
}
