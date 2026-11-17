import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { Button, EmptyState, ErrorState, PageHeader, Section, Select, Skeleton } from '@/components/ui';
import { useDateRange } from '@/contexts/DateRangeContext';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { int, money, moneyCompact } from '@/lib/format';
import type { Cell } from '@/lib/analysis';

export default function Explore() {
  const { range, label } = useDateRange();
  const [measure, setMeasure] = useState<'net_sales' | 'transactions'>('net_sales');
  const [group, setGroup] = useState<string | null>(null);
  const nav = useNavigate();
  const heat = useQuery({ queryKey: ['rpc', 'bi_pivot', 'region', 'group', range], queryFn: () => rpc<Cell[]>('bi_pivot', { p_row: 'region', p_col: 'group', p_from: range.from, p_to: range.to }) });
  const prods = useQuery({
    queryKey: ['rpc', 'bi_pivot', 'product', group, range], enabled: !!group,
    queryFn: () => rpc<Cell[]>('bi_pivot', { p_row: 'product', p_col: 'none', p_from: range.from, p_to: range.to, p_group: group }),
  });

  const grid = useMemo(() => {
    const d = heat.data ?? [];
    const regions = [...new Set(d.map((c) => c.row_label))].sort();
    const groups = [...new Set(d.map((c) => c.col_label))].sort();
    const val = new Map(d.map((c) => [c.row_label + '|' + c.col_label, c[measure]]));
    const max = Math.max(1, ...d.map((c) => c[measure]));
    return { regions, groups, val, max };
  }, [heat.data, measure]);
  const fmt = (n: number) => (measure === 'net_sales' ? moneyCompact(n) : int(n));
  const prodRows = [...(prods.data ?? [])].sort((a, b) => b[measure] - a[measure]);

  return (
    <>
      <PageHeader title="Explore" description={`Where sales are concentrated (${label(range)}). Click a product group to drill into its products.`} actions={<DateRangePicker />} />
      <Section title="Region × product group" actions={<Select aria-label="Heatmap measure" className="!w-auto h-8" value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)}><option value="net_sales">Net sales</option><option value="transactions">Transactions</option></Select>}>
        {heat.error ? <ErrorState message={friendlyError(heat.error)} onRetry={() => heat.refetch()} /> : heat.isLoading ? <Skeleton className="h-56 w-full" />
          : !heat.data?.length ? <EmptyState title="No data for this period" /> : (
          <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-1">
            <thead><tr><th className="th">Region</th>{grid.groups.map((g) => (
              <th key={g} className="th text-center"><button className={`hover:text-primary underline-offset-2 hover:underline ${g === group ? 'text-primary' : ''}`} onClick={() => setGroup(g)}>{g}</button></th>))}</tr></thead>
            <tbody>{grid.regions.map((r) => (
              <tr key={r}><th scope="row" className="td text-left font-medium">{r}</th>{grid.groups.map((g) => {
                const v = grid.val.get(r + '|' + g) ?? 0;
                return <td key={g} title={`${r} · ${g}: ${measure === 'net_sales' ? money(v, true) : int(v)}`} className="td text-center tabular-nums rounded-ctl cursor-pointer hover:ring-2 hover:ring-primary/50" onClick={() => nav(`/transactions?region_desc=${encodeURIComponent(r)}&prod_grp_desc=${encodeURIComponent(g)}`)}
                           style={{ background: `rgb(var(--primary) / ${(0.06 + 0.5 * (v / grid.max)).toFixed(2)})` }}>{fmt(v)}</td>;
              })}</tr>))}</tbody></table></div>)}
        <p className="text-xs text-muted mt-2">Darker blue means a higher value. Hover a cell for the exact figure, click it to see those transactions.</p>
      </Section>

      <Section title={group ? `Products in ${group}` : 'Product group drill-down'} className="mt-4"
               actions={group ? <Button size="sm" onClick={() => setGroup(null)}>Clear group</Button> : undefined}>
        {!group ? <EmptyState title="Choose a product group" hint="Click a group name in the heatmap header above." />
          : prods.error ? <ErrorState message={friendlyError(prods.error)} onRetry={() => prods.refetch()} />
          : prods.isLoading ? <Skeleton className="h-64 w-full" /> : !prodRows.length ? <EmptyState title="No sales for this group in the period" /> : (
          <div className="grid lg:grid-cols-2 gap-4">
            <div style={{ height: Math.max(220, prodRows.length * 28) }} role="img" aria-label={`Products in ${group} by ${measure === 'net_sales' ? 'net sales' : 'transactions'}`}>
              <ResponsiveContainer><BarChart data={prodRows} layout="vertical" margin={{ left: 8, right: 24 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" {...AXIS} tickFormatter={(v) => (measure === 'net_sales' ? moneyCompact(v) : String(v))} /><YAxis type="category" dataKey="row_label" {...AXIS} width={170} interval={0} tickFormatter={(s: string) => (s.length > 26 ? s.slice(0, 25) + '…' : s)} />
                <Tooltip {...tooltipStyle} formatter={(v: number) => [measure === 'net_sales' ? money(v, true) : int(v), measure === 'net_sales' ? 'Net sales' : 'Transactions']} />
                <Bar dataKey={measure} fill={C(1)} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
            </div>
            <div className="overflow-auto max-h-96"><table className="w-full"><thead className="bg-alt sticky top-0"><tr><th className="th">Product</th><th className="th text-right">Transactions</th><th className="th text-right">Net sales</th></tr></thead>
              <tbody className="divide-y divide-line">{prodRows.map((r) => <tr key={r.row_label}><td className="td">{r.row_label}</td><td className="td text-right tabular-nums">{int(r.transactions)}</td><td className="td text-right tabular-nums">{money(r.net_sales, true)}</td></tr>)}</tbody></table>
              <p className="text-xs text-muted mt-2"><Link className="text-primary hover:underline" to={`/transactions?prod_grp_desc=${encodeURIComponent(group)}`}>View these transactions</Link></p></div>
          </div>)}
      </Section>
    </>
  );
}
