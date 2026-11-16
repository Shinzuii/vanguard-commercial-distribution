import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Delta, ErrorState, PageHeader, Section, Select, Skeleton } from '@/components/ui';
import { MonthRange } from '@/components/DateRangePicker';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { useDateRange, type Range } from '@/contexts/DateRangeContext';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { change, int, money, moneyCompact } from '@/lib/format';
import type { Brk } from '@/lib/analysis';

interface Kpi { transactions: number; net_sales: number; gross_sales: number; discount: number }
const DIMS = [{ v: 'group', l: 'Product group' }, { v: 'region', l: 'Region' }, { v: 'vendor', l: 'Vendor' }, { v: 'account', l: 'Account' }, { v: 'product', l: 'Product' }];

export default function Compare() {
  const { months, range, prev, label } = useDateRange();
  const [a, setA] = useState<Range | null>(null);
  const [b, setB] = useState<Range | null>(null);
  const A = a ?? prev ?? range, B = b ?? range;
  const [dim, setDim] = useState('group');

  const kA = useQuery({ queryKey: ['kpi', A], enabled: months.length > 0, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: A.from, p_to: A.to }) });
  const kB = useQuery({ queryKey: ['kpi', B], enabled: months.length > 0, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: B.from, p_to: B.to }) });
  const bA = useQuery({ queryKey: ['rpc', 'bi_breakdown', dim, A], enabled: months.length > 0, queryFn: () => rpc<Brk[]>('bi_breakdown', { p_dim: dim, p_from: A.from, p_to: A.to }) });
  const bB = useQuery({ queryKey: ['rpc', 'bi_breakdown', dim, B], enabled: months.length > 0, queryFn: () => rpc<Brk[]>('bi_breakdown', { p_dim: dim, p_from: B.from, p_to: B.to }) });

  const rows = useMemo(() => {
    if (!bA.data || !bB.data) return [];
    const m = new Map<string, { label: string; a: number; b: number }>();
    bA.data.forEach((r) => m.set(r.label, { label: r.label, a: r.net_sales, b: 0 }));
    bB.data.forEach((r) => m.set(r.label, { ...(m.get(r.label) ?? { label: r.label, a: 0 }), b: r.net_sales }));
    return [...m.values()].map((r) => ({ ...r, diff: r.b - r.a, pct: change(r.b, r.a) })).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
  }, [bA.data, bB.data]);

  const err = kA.error || kB.error || bA.error || bB.error;
  const ka = kA.data?.[0], kb = kB.data?.[0];
  const same = A.from === B.from && A.to === B.to;
  const top = rows.slice(0, 10);
  const stat = (name: string, f: (k: Kpi) => number, fmt: (n: number) => string, good: 'up' | 'down' = 'up') => (
    <div className="card p-4"><p className="text-sm text-muted">{name}</p>
      {ka && kb ? <><p className="text-xl font-semibold tabular-nums mt-1">{fmt(f(kb))}</p><p className="text-xs text-muted">vs {fmt(f(ka))}</p><div className="mt-1"><Delta value={change(f(kb), f(ka))} goodWhen={good} suffix="%" /></div></> : <Skeleton className="h-12 w-full mt-2" />}</div>
  );

  return (
    <>
      <PageHeader title="Compare periods" description="Pick any two month ranges. Period B is measured against period A." />
      <div className="grid md:grid-cols-2 gap-4 mb-4">
        <Section title="Period A (baseline)" description={label(A)}><MonthRange value={A} onChange={setA} name="Period A" /></Section>
        <Section title="Period B (compare)" description={label(B)}><MonthRange value={B} onChange={setB} name="Period B" /></Section>
      </div>
      {same && <p className="text-sm text-warning mb-3" role="status">Both periods are the same, so every change will be zero.</p>}
      {err ? <ErrorState message={friendlyError(err)} onRetry={() => { void kA.refetch(); void kB.refetch(); void bA.refetch(); void bB.refetch(); }} /> : <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stat('Net sales', (k) => k.net_sales, (n) => money(n, true))}
          {stat('Gross sales', (k) => k.gross_sales, (n) => money(n, true))}
          {stat('Transactions', (k) => k.transactions, (n) => int(n))}
          {stat('Discounts', (k) => k.discount, (n) => money(n, true), 'down')}
        </div>
        <Section title="Net sales by" className="mt-4" actions={<Select aria-label="Compare by" className="!w-auto h-8" value={dim} onChange={(e) => setDim(e.target.value)}>{DIMS.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}</Select>}>
          {!bA.data || !bB.data ? <Skeleton className="h-72 w-full" /> : <>
            <div className="h-72" role="img" aria-label="Net sales in period A and B for the ten biggest changes">
              <ResponsiveContainer><BarChart data={top} margin={{ left: 4, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" {...AXIS} interval={0} tickFormatter={(s: string) => (s.length > 12 ? s.slice(0, 11) + '…' : s)} /><YAxis {...AXIS} tickFormatter={(v) => moneyCompact(v)} width={56} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} /><Legend />
                <Bar dataKey="a" name="Period A" fill={C(6)} radius={[3, 3, 0, 0]} /><Bar dataKey="b" name="Period B" fill={C(1)} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
            </div>
            <p className="text-xs text-muted mt-1">Chart shows the ten largest changes.</p>
            <div className="overflow-x-auto mt-3 max-h-[28rem]"><table className="w-full"><thead className="bg-alt sticky top-0"><tr><th className="th">Name</th><th className="th text-right">Period A</th><th className="th text-right">Period B</th><th className="th text-right">Change</th><th className="th text-right">Change %</th></tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => (
                <tr key={r.label} className="hover:bg-primary-soft/60"><td className="td">{r.label}</td><td className="td text-right tabular-nums">{money(r.a, true)}</td><td className="td text-right tabular-nums">{money(r.b, true)}</td>
                  <td className="td text-right tabular-nums">{r.diff > 0 ? '+' : ''}{money(r.diff, true)}</td><td className="td text-right"><Delta value={r.pct} suffix="%" /></td></tr>))}</tbody></table></div>
          </>}
        </Section>
      </>}
    </>
  );
}
