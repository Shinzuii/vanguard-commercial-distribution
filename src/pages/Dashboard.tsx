import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Lightbulb, X, Printer, BadgeDollarSign, Banknote, Building2, Database, Info, Percent, Receipt, ShieldAlert, ShieldX, TrendingUp } from 'lucide-react';
import { useDateRange } from '@/contexts/DateRangeContext';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, ChartPanel, tooltipStyle } from '@/components/Panel';
import { Button, Delta, ErrorState, PageHeader, Section, Select, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { useIsPhone } from '@/hooks/useIsPhone';
import { supabase } from '@/lib/supabase';
import { change, int, money, moneyCompact } from '@/lib/format';
import { friendlyError } from '@/lib/errors';
import { monthLabel } from '@/contexts/DateRangeContext';

interface Kpi { transactions: number; net_sales: number; gross_sales: number; discount: number; active_accounts: number; active_products: number; active_vendors: number; active_regions: number; avg_net: number; anomalies: number; confirmed_errors: number }
interface Monthly { time_key: number; month_year: string; month_name: string; transactions: number; net_sales: number; gross_sales: number; anomalies: number }
interface Brk { label: string; transactions: number; net_sales: number; gross_sales: number }

function KpiCard({ label, value, icon, desc, tip, delta, goodWhen, to, hero, wide }: {
  hero?: boolean; wide?: boolean; label: string; value: string; icon: ReactNode; desc: string; tip: string; delta?: number | null; goodWhen?: 'up' | 'down'; to?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted flex items-center gap-1">{label}<span title={tip} aria-label={tip} className="cursor-help hidden sm:inline"><Info className="h-3.5 w-3.5" aria-hidden /></span></span>
        <span className="h-8 w-8 rounded-ctl bg-primary-soft text-primary grid place-items-center">{icon}</span>
      </div>
      <p className={`mt-1.5 font-semibold tabular-nums tracking-tight ${hero ? 'text-2xl sm:text-4xl' : 'text-xl'}`}>{value}</p>
      <p className="text-xs text-muted mt-0.5 line-clamp-2">{desc}</p>
      {delta !== undefined && delta !== null && <div className="mt-2"><Delta value={delta} goodWhen={goodWhen} /></div>}
    </>
  );
  return to
    ? <Link to={to} className={`card card-interactive block ${wide ? 'xl:col-span-2' : ''} ${hero ? 'p-3.5 sm:p-5' : 'p-3 sm:p-4'}`}>{body}</Link>
    : <div className={`card card-interactive ${wide ? 'xl:col-span-2' : ''} ${hero ? 'p-3.5 sm:p-5' : 'p-3 sm:p-4'}`}>{body}</div>;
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

function AttentionStrip({ from, to }: { from: number; to: number }) {
  const q = useQuery({ queryKey: ['rpc', 'bi_anomaly_summary', { p_from: from, p_to: to }], queryFn: () => rpc<{ category: string; n: number }[]>('bi_anomaly_summary', { p_from: from, p_to: to }) });
  if (!q.data) return null;
  const conf = q.data.filter((r) => r.category === 'confirmed_error').reduce((a, r) => a + r.n, 0);
  const rev = q.data.filter((r) => r.category === 'needs_review').reduce((a, r) => a + r.n, 0);
  if (conf + rev === 0) return null;
  return (
    <Link to="/anomalies" className="card card-interactive flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 mb-4 text-sm">
      <span className="flex items-center gap-2 font-medium"><ShieldAlert className="h-4 w-4 text-warning" aria-hidden />Needs attention</span>
      <span><strong className="tabular-nums">{int(conf)}</strong> confirmed data errors</span><span className="text-muted hidden sm:inline">·</span>
      <span><strong className="tabular-nums">{int(rev)}</strong> to review</span>
      <span className="ml-auto text-primary inline-flex items-center gap-1">Open anomaly monitor<ArrowRight className="h-4 w-4" aria-hidden /></span>
    </Link>
  );
}

function FirstRunHint() {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('vcd-hint') !== '1'; } catch { return true; } });
  if (!open) return null;
  const close = () => { setOpen(false); try { localStorage.setItem('vcd-hint', '1'); } catch { /* ignore */ } };
  return (
    <div className="card bg-primary-soft border-primary/30 p-3 mb-4 flex items-start gap-3 text-sm" role="note">
      <Lightbulb className="h-4 w-4 mt-0.5 text-primary shrink-0" aria-hidden />
      <p className="flex-1">Tip: the <strong>date filter</strong> changes every number on the page. <span className="hidden sm:inline">Press <kbd className="px-1 rounded border border-line bg-surface text-xs">/</kbd> to search. </span>Tap a chart bar to see its transactions.</p>
      <button onClick={close} aria-label="Dismiss tips" className="text-muted hover:text-fg"><X className="h-4 w-4" /></button>
    </div>
  );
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
      <PageHeader title="Executive overview" description={`Sales performance for ${label(range)}${prev ? `, compared with ${label(prev)}` : ' (no earlier period to compare)'}.`} actions={<><DateRangePicker /><Button className="hidden sm:inline-flex" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print / Save PDF</Button></>} />
      <p className="print-only text-sm mb-3">Vanguard Commercial Distribution · report generated {new Date().toLocaleDateString('en-US', { dateStyle: 'long' })} · {label(range)}</p>
      <FirstRunHint />
      <p className="sr-only" aria-live="polite">{`Showing ${label(range)}`}</p>
      <AttentionStrip from={range.from} to={range.to} />
      {cur.error ? <ErrorState message={friendlyError(cur.error)} onRetry={() => cur.refetch()} /> : (
        <section aria-label="Key metrics" className="space-y-3 sm:space-y-4">
          {!k ? <>
            <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">{[0, 1].map((i) => <div key={i} className="card p-5"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-40 mt-3" /><Skeleton className="h-3 w-48 mt-3" /></div>)}</div>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">{Array.from({ length: 7 }).map((_, i) => <div key={i} className="card p-3 sm:p-4"><Skeleton className="h-4 w-20" /><Skeleton className="h-6 w-24 mt-2" /><Skeleton className="h-3 w-28 mt-2" /></div>)}</div>
          </> : <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <KpiCard hero label="Net sales" value={money(k.net_sales, true)} icon={<BadgeDollarSign className="h-4 w-4" />} desc={`Revenue after discounts · ${int(k.transactions)} transactions`} tip="Sum of net_sales for the selected months." delta={d((x) => x.net_sales)} />
              <KpiCard hero label="Flagged records" value={int(k.anomalies)} icon={<ShieldAlert className="h-4 w-4" />} desc={`${int(k.confirmed_errors)} confirmed data errors · the rest need review`} tip="Distinct transactions flagged by the anomaly rules. Flags mean 'check this', not 'wrong'." delta={d((x) => x.anomalies)} goodWhen="down" to="/anomalies" />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              <KpiCard label="Transactions" value={int(k.transactions)} icon={<Receipt className="h-4 w-4" />} desc="Sales lines in sales_fact" tip="Count of rows in sales_fact for the selected months. One row = one sales line." delta={d((x) => x.transactions)} />
              <KpiCard label="Gross sales" value={money(k.gross_sales, true)} icon={<Banknote className="h-4 w-4" />} desc="Revenue before discounts" tip="Sum of gross_sales." delta={d((x) => x.gross_sales)} />
              <KpiCard label="Discounts" value={money(k.discount, true)} icon={<Percent className="h-4 w-4" />} desc={`${k.gross_sales ? ((k.discount / k.gross_sales) * 100).toFixed(1) : '0'}% of gross sales`} tip="Gross sales minus net sales." delta={d((x) => x.discount)} goodWhen="down" />
              <KpiCard label="Avg. net / transaction" value={money(k.avg_net)} icon={<TrendingUp className="h-4 w-4" />} desc="Mean net_sales per line" tip="Average net_sales across the selected transactions." delta={d((x) => x.avg_net)} />
              <KpiCard label="Active accounts" value={int(k.active_accounts)} icon={<Building2 className="h-4 w-4" />} desc={`${k.active_products} products · ${k.active_vendors} vendors · ${k.active_regions} regions`} tip="Distinct accounts with at least one transaction in the period." delta={d((x) => x.active_accounts)} />
              <KpiCard label="Confirmed data errors" value={int(k.confirmed_errors)} icon={<ShieldX className="h-4 w-4" />} desc="Break a basic data rule" tip="Transactions that violate a hard rule (for example net sales above gross sales)." delta={d((x) => x.confirmed_errors)} goodWhen="down" to="/anomalies?category=confirmed_error" />
              {tot.data
                ? <KpiCard wide label="Total records" value={int(tot.data.total)} icon={<Database className="h-4 w-4" />} desc={`${int(tot.data.fact)} sales lines + ${int(tot.data.dims)} dimension rows`} tip="All rows across the six star-schema tables. Not affected by the date filter." />
                : <div className="card p-3 sm:p-4"><Skeleton className="h-4 w-20" /><Skeleton className="h-6 w-24 mt-2" /></div>}
            </div>
          </>}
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
        <ChartPanel<Brk[]> title="Net sales by product group" description="Distribution across categories. Click a bar to see its transactions." fn="bi_breakdown" args={{ p_dim: 'group', ...args }}>
          {(rows) => <Horizontal param="prod_grp_desc" rows={[...rows].sort((a, b) => b.net_sales - a.net_sales)} />}
        </ChartPanel>
        <ChartPanel<Brk[]> title="Net sales by region" description="Comparison between regions" fn="bi_breakdown" args={{ p_dim: 'region', ...args }}>
          {(rows) => <Horizontal param="region_desc" rows={[...rows].sort((a, b) => b.net_sales - a.net_sales)} />}
        </ChartPanel>
        <div className="lg:col-span-2">
          <ChartPanel<Brk[]> title="Top 10 by net sales" fn="bi_breakdown" args={{ p_dim: dim, ...args }} height={340}
            actions={<Select aria-label="Group top 10 by" className="!w-auto h-8" value={dim} onChange={(e) => setDim(e.target.value)}>
              <option value="account">Accounts</option><option value="product">Products</option><option value="vendor">Vendors</option><option value="region">Regions</option>
            </Select>}>
            {(rows) => <Horizontal param={{ account: 'account_desc', product: 'prod_desc', vendor: 'vendor_desc', region: 'region_desc' }[dim] ?? 'account_desc'} rows={[...rows].sort((a, b) => b.net_sales - a.net_sales).slice(0, 10)} wide />}
          </ChartPanel>
        </div>
      </div>
      <Section className="mt-4"><p className="text-xs text-muted">Every figure on this page is calculated by read-only SQL functions over <code>sales_fact</code> and its dimensions. Nothing is stored or estimated in the browser.</p></Section>
    </>
  );
}

function Horizontal({ rows, wide, param }: { rows: Brk[]; wide?: boolean; param: string }) {
  const nav = useNavigate();
  const phone = useIsPhone();
  const yw = phone ? 96 : wide ? 210 : 150;
  const cut = phone ? 14 : wide ? 32 : 22;
  return (
    <ResponsiveContainer><BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
      <XAxis type="number" {...AXIS} tickFormatter={(v) => moneyCompact(v)} />
      <YAxis type="category" dataKey="label" {...AXIS} width={yw} interval={0} tickFormatter={(s: string) => (s.length > cut ? s.slice(0, cut - 1) + '…' : s)} />
      <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} labelFormatter={(l) => String(l)} />
      <Bar dataKey="net_sales" name="Net sales" fill={C(1)} radius={[0, 3, 3, 0]} cursor="pointer"
           onClick={(d: { label?: string; payload?: { label?: string } }) => { const l = d.label ?? d.payload?.label; if (l) nav(`/transactions?${param}=${encodeURIComponent(l)}`); }} />
    </BarChart></ResponsiveContainer>
  );
}
