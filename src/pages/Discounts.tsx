import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { ErrorState, PageHeader, Section, Select, Skeleton } from '@/components/ui';
import { useDateRange } from '@/contexts/DateRangeContext';
import { useTable, type TableSpec } from '@/hooks/useTable';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { money, moneyOrDash } from '@/lib/format';
import { discountRate, type Brk } from '@/lib/analysis';
import type { SaleRow } from '@/pages/Transactions';

const DIMS = [{ v: 'group', l: 'Product group' }, { v: 'region', l: 'Region' }, { v: 'vendor', l: 'Vendor' }, { v: 'account', l: 'Account' }];

export default function Discounts() {
  const { range, label } = useDateRange();
  const nav = useNavigate();
  const [dim, setDim] = useState('group');
  const q = useQuery({ queryKey: ['rpc', 'bi_breakdown', dim, range], queryFn: () => rpc<Brk[]>('bi_breakdown', { p_dim: dim, p_from: range.from, p_to: range.to }) });
  const rows = useMemo(() => (q.data ?? []).map((r) => ({ ...r, discount: r.gross_sales - r.net_sales, rate: discountRate(r.net_sales, r.gross_sales) })).sort((a, b) => b.rate - a.rate), [q.data]);
  const avg = useMemo(() => { const g = rows.reduce((s, r) => s + r.gross_sales, 0), n = rows.reduce((s, r) => s + r.net_sales, 0); return discountRate(n, g); }, [rows]);

  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_sales_detail', rpc: { fn: 'bi_sales_detail', args: { p_from: range.from, p_to: range.to } }, select: '*',
    searchCols: ['account_desc', 'prod_desc', 'vendor_desc', 'region_desc'], idCol: 'sales_id', defaultSort: { col: 'discount', asc: false }, tiebreak: 'sales_id',
  }), [range.from, range.to]);
  const table = useTable<SaleRow>(spec, []);
  const cols: Column<SaleRow>[] = [
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id, csv: (r) => r.sales_id },
    { key: 'a', header: 'Account', sort: 'account_desc', cell: (r) => r.account_desc, csv: (r) => r.account_desc },
    { key: 'p', header: 'Product', sort: 'prod_desc', cell: (r) => r.prod_desc, csv: (r) => r.prod_desc },
    { key: 'gs', header: 'Gross', sort: 'gross_sales', align: 'right', cell: (r) => money(r.gross_sales), csv: (r) => r.gross_sales },
    { key: 'n', header: 'Net', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales), csv: (r) => r.net_sales },
    { key: 'd', header: 'Discount', sort: 'discount', align: 'right', cell: (r) => moneyOrDash(r.discount), csv: (r) => r.discount },
    { key: 'pc', header: 'Discount %', align: 'right', cell: (r) => `${discountRate(r.net_sales, r.gross_sales).toFixed(1)}%`, csv: (r) => discountRate(r.net_sales, r.gross_sales).toFixed(2) },
  ];

  return (
    <>
      <PageHeader title="Discount analysis" description={`Discount = gross sales − net sales, for ${label(range)}. Overall discount rate: ${avg.toFixed(1)}%.`} actions={<DateRangePicker />} />
      <Section title="Discount rate by" actions={<Select aria-label="Group discounts by" className="!w-auto h-8" value={dim} onChange={(e) => setDim(e.target.value)}>{DIMS.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}</Select>}>
        {q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} /> : q.isLoading ? <Skeleton className="h-64 w-full" /> : (
          <div className="grid lg:grid-cols-2 gap-4">
            <div style={{ height: Math.max(220, Math.min(rows.length, 12) * 28) }} role="img" aria-label="Discount rate by selected dimension, highest first">
              <ResponsiveContainer><BarChart data={rows.slice(0, 12)} layout="vertical" margin={{ left: 8, right: 24 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" {...AXIS} tickFormatter={(v) => `${v}%`} /><YAxis type="category" dataKey="label" {...AXIS} width={170} interval={0} tickFormatter={(s: string) => (s.length > 26 ? s.slice(0, 25) + '…' : s)} />
                <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v.toFixed(2)}%`, 'Discount rate']} /><Bar dataKey="rate" fill={C(3)} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
            </div>
            <div className="overflow-auto max-h-80"><table className="w-full"><thead className="bg-alt sticky top-0"><tr><th className="th">Name</th><th className="th text-right">Discount</th><th className="th text-right">Rate</th></tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.label}><td className="td">{r.label}</td><td className="td text-right tabular-nums">{money(r.discount, true)}</td><td className="td text-right tabular-nums">{r.rate.toFixed(1)}%</td></tr>)}</tbody></table></div>
          </div>)}
      </Section>
      <h2 className="text-sm font-semibold mt-6 mb-2">Largest discounts (single lines)</h2>
      <DataTable table={table} columns={cols} rowKey={(r) => String(r.sales_id)} onRowClick={(r) => nav(`/records/${r.sales_id}`)} exportName="discounts" searchPlaceholder="Search account, product, vendor or sales ID" />
    </>
  );
}
