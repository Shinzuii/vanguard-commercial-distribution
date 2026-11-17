import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { CategoryBadge, Priority } from '@/components/Severity';
import { EmptyState, ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { monthLabel, useDateRange } from '@/contexts/DateRangeContext';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { int, money, moneyCompact } from '@/lib/format';
import { discountRate, type Cell } from '@/lib/analysis';
import type { AnomalyRow } from '@/pages/Anomalies';

function FlaggedTable({ name }: { name: string }) {
  const { range } = useDateRange();
  const nav = useNavigate();
  const filters = useMemo<Filter[]>(() => [{ col: 'account_desc', op: 'eq', value: name }], [name]);
  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_anomalies', rpc: { fn: 'bi_anomalies', args: { p_from: range.from, p_to: range.to } }, select: '*', searchCols: ['rule_label', 'prod_desc'], idCol: 'sales_id',
    defaultSort: { col: 'severity_rank', asc: false }, tiebreak: 'sales_id',
  }), [range.from, range.to]);
  const table = useTable<AnomalyRow>(spec, filters);
  const cols: Column<AnomalyRow>[] = [
    { key: 'p', header: 'Priority', sort: 'severity_rank', cell: (r) => <Priority severity={r.severity} /> },
    { key: 'c', header: 'Type', cell: (r) => <CategoryBadge category={r.category} /> },
    { key: 'r', header: 'Rule', sort: 'rule_label', cell: (r) => r.rule_label },
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id },
    { key: 'n', header: 'Net', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales) },
  ];

  return <DataTable table={table} columns={cols} rowKey={(r) => r.sales_id + r.rule_code} onRowClick={(r) => nav(`/records/${r.sales_id}`)} searchPlaceholder="Search rule or product" emptyTitle="No flagged records" emptyHint="No anomaly rule flags this account in the selected months." />;
}

export default function AccountDetail() {
  const { key } = useParams();
  const ak = Number(key);
  const valid = Number.isInteger(ak) && ak > 0;
  const { range, label, months } = useDateRange();
  const acct = useQuery({
    queryKey: ['account', ak], enabled: valid,
    queryFn: async () => { const { data, error } = await supabase.from('account_dimension').select('account_key,account_desc').eq('account_key', ak).maybeSingle(); if (error) throw error; return data; },
  });
  const a = { p_from: range.from, p_to: range.to, p_account: ak };
  const monthly = useQuery({ queryKey: ['pivot', 'month', a], enabled: valid, queryFn: () => rpc<Cell[]>('bi_pivot', { p_row: 'month', p_col: 'none', ...a }) });
  const prods = useQuery({ queryKey: ['pivot', 'product', a], enabled: valid, queryFn: () => rpc<Cell[]>('bi_pivot', { p_row: 'product', p_col: 'none', ...a }) });
  const groups = useQuery({ queryKey: ['pivot', 'group', a], enabled: valid, queryFn: () => rpc<Cell[]>('bi_pivot', { p_row: 'group', p_col: 'none', ...a }) });

  const trend = useMemo(() => {
    const byMy = new Map(months.map((m) => [m.month_year, m]));
    return [...(monthly.data ?? [])].sort((x, y) => x.row_sort - y.row_sort).map((c) => ({ m: monthLabel(byMy.get(c.row_label)), net: c.net_sales, gross: c.gross_sales }));
  }, [monthly.data, months]);
  const tot = useMemo(() => (monthly.data ?? []).reduce((s, c) => ({ n: s.n + c.net_sales, g: s.g + c.gross_sales, t: s.t + c.transactions }), { n: 0, g: 0, t: 0 }), [monthly.data]);
  const topProds = [...(prods.data ?? [])].sort((x, y) => y.net_sales - x.net_sales).slice(0, 8);

  const name = acct.data?.account_desc;

  const crumbs = [{ label: 'Dimensions', to: '/dimensions' }, { label: name ?? `Account ${key}` }];
  if (!valid) return <><PageHeader title="Account not found" crumbs={crumbs} /><EmptyState title="Invalid account" /></>;
  if (acct.error) return <><PageHeader title="Account" crumbs={crumbs} /><ErrorState message={friendlyError(acct.error)} onRetry={() => acct.refetch()} /></>;
  if (!acct.isLoading && !acct.data) return <><PageHeader title="Account not found" crumbs={crumbs} /><EmptyState title={`No account with key ${key}`} /></>;

  return (
    <>
      <PageHeader title={name ?? 'Account'} description={`Account activity for ${label(range)}.`} crumbs={crumbs} actions={<>
        <DateRangePicker /><Link className="text-sm text-primary hover:underline" to={`/transactions?account_key=${ak}`}>View all transactions</Link></>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[['Transactions', int(tot.t)], ['Net sales', money(tot.n, true)], ['Gross sales', money(tot.g, true)], ['Discount rate', `${discountRate(tot.n, tot.g).toFixed(1)}%`]].map(([l, v]) => (
          <div key={l} className="card p-4"><p className="text-sm text-muted">{l}</p>{monthly.isLoading ? <Skeleton className="h-7 w-24 mt-2" /> : <p className="text-xl font-semibold tabular-nums mt-1">{v}</p>}</div>))}
      </div>
      <div className="grid lg:grid-cols-2 gap-4 mt-4">
        <Section title="Monthly trend">
          <div className="h-64" role="img" aria-label="Monthly net and gross sales for this account">{monthly.isLoading ? <Skeleton className="h-full" /> : !trend.length ? <EmptyState title="No sales in this period" /> :
            <ResponsiveContainer><LineChart data={trend} margin={{ left: 4, right: 12 }}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="m" {...AXIS} interval="preserveStartEnd" minTickGap={24} /><YAxis {...AXIS} tickFormatter={(v) => moneyCompact(v)} width={52} />
              <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} /><Line dataKey="net" name="Net" stroke={C(1)} strokeWidth={2} dot={false} /><Line dataKey="gross" name="Gross" stroke={C(2)} strokeWidth={2} dot={false} strokeDasharray="5 3" /></LineChart></ResponsiveContainer>}</div>
        </Section>
        <Section title="Top products (net sales)">
          <div className="h-64" role="img" aria-label="Top products for this account">{prods.isLoading ? <Skeleton className="h-full" /> : !topProds.length ? <EmptyState title="No sales in this period" /> :
            <ResponsiveContainer><BarChart data={topProds} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" {...AXIS} tickFormatter={(v) => moneyCompact(v)} />
              <YAxis type="category" dataKey="row_label" {...AXIS} width={150} interval={0} tickFormatter={(s: string) => (s.length > 22 ? s.slice(0, 21) + '…' : s)} /><Tooltip {...tooltipStyle} formatter={(v: number) => [money(v, true), 'Net sales']} /><Bar dataKey="net_sales" fill={C(1)} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>}</div>
        </Section>
      </div>
      <Section title="Product groups" className="mt-4">
        {groups.isLoading ? <Skeleton className="h-24 w-full" /> : (
          <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Group</th><th className="th text-right">Transactions</th><th className="th text-right">Net</th><th className="th text-right">Gross</th><th className="th text-right">Discount rate</th></tr></thead>
            <tbody className="divide-y divide-line">{[...(groups.data ?? [])].sort((x, y) => y.net_sales - x.net_sales).map((g) => (
              <tr key={g.row_label}><td className="td">{g.row_label}</td><td className="td text-right tabular-nums">{int(g.transactions)}</td><td className="td text-right tabular-nums">{money(g.net_sales, true)}</td><td className="td text-right tabular-nums">{money(g.gross_sales, true)}</td><td className="td text-right tabular-nums">{discountRate(g.net_sales, g.gross_sales).toFixed(1)}%</td></tr>))}</tbody></table></div>)}
      </Section>
      <h2 className="text-sm font-semibold mt-6 mb-2">Flagged records for this account</h2>
      {name ? <FlaggedTable name={name} /> : <Skeleton className="h-24 w-full" />}
    </>
  );
}
