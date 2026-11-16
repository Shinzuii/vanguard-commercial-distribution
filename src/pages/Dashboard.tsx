import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Printer, BadgeDollarSign, Banknote, Building2, Database, Info, Percent, Receipt, ShieldAlert, ShieldX, TrendingUp } from 'lucide-react';
import { useDateRange } from '@/contexts/DateRangeContext';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, ChartPanel, tooltipStyle } from '@/components/Panel';
import { Button, Delta, ErrorState, PageHeader, Section, Select, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { supabase } from '@/lib/supabase';
import { change, int, money, moneyCompact } from '@/lib/format';
import { friendlyError } from '@/lib/errors';
import { monthLabel } from '@/contexts/DateRangeContext';

interface Kpi { transactions: number; net_sales: number; gross_sales: number; discount: number; active_accounts: number; active_products: number; active_vendors: number; active_regions: number; avg_net: number; anomalies: number; confirmed_errors: number }
interface Monthly { time_key: number; month_year: string; month_name: string; transactions: number; net_sales: number; gross_sales: number; anomalies: number }
interface Brk { label: string; transactions: number; net_sales: number; gross_sales: number }

function KpiCard({ label, value, icon, desc, tip, delta, goodWhen, to }: {
  label: string; value: string; icon: ReactNode; desc: string; tip: string; delta?: number | null; goodWhen?: 'up' | 'down'; to?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted flex items-center gap-1">{label}<span title={tip} aria-label={tip} className="cursor-help"><Info className="h-3.5 w-3.5" aria-hidden /></span></span>
        <span className="h-8 w-8 rounded-ctl bg-primary-soft text-primary grid place-items-center">{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="text-xs text-muted mt-0.5">{desc}</p>
      {delta !== undefined && <div className="mt-2"><Delta value={delta} goodWhen={goodWhen} /></div>}
    </>
  );
  return to
    ? <Link to={to} className="card card-interactive p-4 block">{body}</Link>
    : <div className="card card-interactive p-4">{body}</div>;
}

const TABLES = ['sales_fact', 'product_dimension', 'account_dimension', 'time_dimension', 'vendor_dimension', 'region_dimension'] as const;

/** Row counts of the six star-schema tables (head-only requests, no rows transferred). Not affected by the date filter. */
function useTotalRecords() {
  return useQuery({
    queryKey: ['total-records'], staleTime: 60_000,
    queryFn: async () => {
      const res = await Promise.all(TABLES.map((t) => supabase.from(t).select('*', { count: 'exact', head: true })));
      const err = res.find((r) => r.error)?.error; if (err) throw err;
      const n = res.map((r) => r.count ?? 0);
      return { total: n.reduce((a, b) => a + b, 0), fact: n[0], dims: n.slice(1).reduce((a, b) => a + b, 0) };
    },
  });
}

export default function Dashboard() {
  const tot = useTotalRecords();
  const { range, prev, label, ready } = useDateRange();
  const cur = useQuery({ queryKey: ['kpi', range], enabled: ready, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: range.from, p_to: range.to }) });
  const old = useQuery({ queryKey: ['kpi', prev], enabled: ready && !!prev, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: prev!.from, p_to: prev!.to }) });
  const [dim, setDim] = useState('account');
  const args = { p_from: range.from, p_to: range.to };
  const k = cur.data?.[0]; const o = old.data?.[0];
  const d = (f: (x: Kpi) => number) => (k && o ? change(f(k), f(o)) : null);

  return (
    <>
      <PageHeader title="Executive overview" description={`Sales performance for ${label(range)}${prev ? `, compared with ${label(prev)}` : ' (no earlier period to compare)'}.`} actions={<><DateRangePicker /><Button onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print / Save PDF</Button></>} />
      <p className="print-only text-sm mb-3">Vanguard Commercial Distribution · report generated {new Date().toLocaleDateString('en-US', { dateStyle: 'long' })} · {label(range)}</p>
      {cur.error ? <ErrorState message={friendlyError(cur.error)} onRetry={() => cur.refetch()} /> : (
        <section aria-label="Key metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {!k ? Array.from({ length: 9 }).map((_, i) => <div key={i} className="card p-4"><Skeleton className="h-4 w-24" /><Skeleton className="h-8 w-32 mt-3" /><Skeleton className="h-3 w-40 mt-3" /></div>) : <>
            <KpiCard label="Transactions" value={int(k.transactions)} icon={<Receipt className="h-4 w-4" />} desc="Sales lines in sales_fact" tip="Count of rows in sales_fact for the selected months. One row = one sales line." delta={d((x) => x.transactions)} />
            <KpiCard label="Net sales" value={money(k.net_sales, true)} icon={<BadgeDollarSign className="h-4 w-4" />} desc="Revenue after discounts" tip="Sum of net_sales." delta={d((x) => x.net_sales)} />
            <KpiCard label="Gross sales" value={money(k.gross_sales, true)} icon={<Banknote className="h-4 w-4" />} desc="Revenue before discounts" tip="Sum of gross_sales." delta={d((x) => x.gross_sales)} />
            <KpiCard label="Discounts" value={money(k.discount, true)} icon={<Percent className="h-4 w-4" />} desc={`${k.gross_sales ? ((k.discount / k.gross_sales) * 100).toFixed(1) : '0'}% of gross sales`} tip="Gross sales minus net sales." delta={d((x) => x.discount)} goodWhen="down" />
            <KpiCard label="Avg. net per transaction" value={money(k.avg_net)} icon={<TrendingUp className="h-4 w-4" />} desc="Mean net_sales per line" tip="Average net_sales across the selected transactions." delta={d((x) => x.avg_net)} />
            <KpiCard label="Active accounts" value={int(k.active_accounts)} icon={<Building2 className="h-4 w-4" />} desc={`${k.active_products} products · ${k.active_vendors} vendors · ${k.active_regions} regions`} tip="Distinct accounts with at least one transaction in the period." delta={d((x) => x.active_accounts)} />
            <KpiCard label="Flagged records" value={int(k.anomalies)} icon={<ShieldAlert className="h-4 w-4" />} desc="Records caught by one or more rules" tip="Distinct transactions flagged by the anomaly rules. Flags mean 'check this', not 'wrong'." delta={d((x) => x.anomalies)} goodWhen="down" to="/anomalies" />
            <KpiCard label="Confirmed data errors" value={int(k.confirmed_errors)} icon={<ShieldX className="h-4 w-4" />} desc="Break a basic data rule" tip="Transactions that violate a hard rule (for example net sales above gross sales)." delta={d((x) => x.confirmed_errors)} goodWhen="down" to="/anomalies?category=confirmed_error" />
          </>}
          {tot.data
            ? <KpiCard label="Total records" value={int(tot.data.total)} icon={<Database className="h-4 w-4" />} desc={`${int(tot.data.fact)} sales lines + ${int(tot.data.dims)} dimension rows`} tip="All rows across the six star-schema tables. Not affected by the date filter." />
            : <div className="card p-4"><Skeleton className="h-4 w-24" /><Skeleton className="h-8 w-32 mt-3" /><Skeleton className="h-3 w-40 mt-3" /></div>}
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mt-4">
        <div className="xl:col-span-2">
          <ChartPanel<Monthly[]> title="Monthly sales trend" description="Net and gross sales by month" fn="bi_monthly" args={args} height={300}
            summary={(r) => `${r.length} months`}>
            {(rows) => (
              <ResponsiveContainer><LineChart data={rows.map((r) => ({ ...r, m: monthLabel(r) }))} margin={{ left: 4, right: 12, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="m" {...AXIS} interval="preserveStartEnd" minTickGap={24} /><YAxis {...AXIS} tickFormatter={(v) => moneyCompact(v)} width={56} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} /><Legend />
                <Line type="monotone" dataKey="net_sales" name="Net sales" stroke={C(1)} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="gross_sales" name="Gross sales" stroke={C(2)} strokeWidth={2} dot={false} strokeDasharray="5 3" />
              </LineChart></ResponsiveContainer>)}
          </ChartPanel>
        </div>
        <ChartPanel<Monthly[]> title="Flagged records by month" description="Anomaly rule hits per month" fn="bi_monthly" args={args} height={300}>
          {(rows) => (
            <ResponsiveContainer><BarChart data={rows.map((r) => ({ ...r, m: monthLabel(r) }))} margin={{ left: -12, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="m" {...AXIS} interval="preserveStartEnd" minTickGap={24} /><YAxis {...AXIS} allowDecimals={false} />
              <Tooltip {...tooltipStyle} /><Bar dataKey="anomalies" name="Flagged" fill={C(5)} radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer>)}
        </ChartPanel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        <ChartPanel<Brk[]> title="Net sales by product group" description="Distribution across categories" fn="bi_breakdown" args={{ p_dim: 'group', ...args }}>
          {(rows) => <Horizontal rows={[...rows].sort((a, b) => b.net_sales - a.net_sales)} />}
        </ChartPanel>
        <ChartPanel<Brk[]> title="Net sales by region" description="Comparison between regions" fn="bi_breakdown" args={{ p_dim: 'region', ...args }}>
          {(rows) => <Horizontal rows={[...rows].sort((a, b) => b.net_sales - a.net_sales)} />}
        </ChartPanel>
        <div className="lg:col-span-2">
          <ChartPanel<Brk[]> title="Top 10 by net sales" fn="bi_breakdown" args={{ p_dim: dim, ...args }} height={340}
            actions={<Select aria-label="Group top 10 by" className="!w-auto h-8" value={dim} onChange={(e) => setDim(e.target.value)}>
              <option value="account">Accounts</option><option value="product">Products</option><option value="vendor">Vendors</option><option value="region">Regions</option>
            </Select>}>
            {(rows) => <Horizontal rows={[...rows].sort((a, b) => b.net_sales - a.net_sales).slice(0, 10)} wide />}
          </ChartPanel>
        </div>
      </div>
      <Section className="mt-4"><p className="text-xs text-muted">Every figure on this page is calculated by read-only SQL functions over <code>sales_fact</code> and its dimensions. Nothing is stored or estimated in the browser.</p></Section>
    </>
  );
}

function Horizontal({ rows, wide }: { rows: Brk[]; wide?: boolean }) {
  return (
    <ResponsiveContainer><BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
      <XAxis type="number" {...AXIS} tickFormatter={(v) => moneyCompact(v)} />
      <YAxis type="category" dataKey="label" {...AXIS} width={wide ? 210 : 150} interval={0} tickFormatter={(s: string) => (s.length > (wide ? 32 : 22) ? s.slice(0, wide ? 31 : 21) + '…' : s)} />
      <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} labelFormatter={(l) => String(l)} />
      <Bar dataKey="net_sales" name="Net sales" fill={C(1)} radius={[0, 3, 3, 0]} />
    </BarChart></ResponsiveContainer>
  );
}
