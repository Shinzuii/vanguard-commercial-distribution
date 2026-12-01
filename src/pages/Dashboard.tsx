import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Database, Printer, ShieldAlert } from 'lucide-react';
import clsx from 'clsx';
import { useDateRange } from '@/contexts/DateRangeContext';
import { DateRangePicker } from '@/components/DateRangePicker';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { Button, Delta, ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { useIsPhone } from '@/hooks/useIsPhone';
import { supabase } from '@/lib/supabase';
import { change, int, money, moneyCompact } from '@/lib/format';
import { friendlyError } from '@/lib/errors';
import { monthLabel } from '@/contexts/DateRangeContext';

interface Kpi { transactions: number; net_sales: number; gross_sales: number; discount: number; active_accounts: number; active_products: number; active_vendors: number; active_regions: number; avg_net: number; anomalies: number; confirmed_errors: number }
interface Monthly { time_key: number; month_year: string; month_name: string; transactions: number; net_sales: number; gross_sales: number; anomalies: number }
interface Brk { label: string; transactions: number; net_sales: number; gross_sales: number }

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

function AttentionStrip({ flagged, confirmed }: { flagged?: number; confirmed?: number }) {
  if (flagged == null || confirmed == null) return <div className="mb-4 h-[46px] rounded-ctl border border-line bg-alt/40" aria-hidden><Skeleton className="h-full w-full" /></div>;
  const review = Math.max(0, flagged - confirmed);
  if (flagged === 0) return null;
  return (
    <Link to="/anomalies" className="group mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-ctl border border-warning/25 bg-warning-soft/70 px-4 py-3 text-[13px] text-fg">
      <span className="inline-flex items-center gap-2 font-medium text-warning"><ShieldAlert className="h-4 w-4" aria-hidden />Exception register</span>
      <span className="text-muted">Needs attention:</span>
      <span><strong className="font-mono tabular-nums">{int(confirmed)}</strong> confirmed data errors</span>
      <span className="text-line-strong" aria-hidden>·</span>
      <span><strong className="font-mono tabular-nums">{int(review)}</strong> to review</span>
      <span className="ml-auto inline-flex items-center gap-1 font-medium text-warning">Open monitor <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
    </Link>
  );
}

function RegisterMetric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-surface px-4 py-3.5">
      <dt className="data-label">{label}</dt>
      <dd className="mt-1 font-mono text-[15px] font-medium leading-none tabular-nums">
        {value}
        <span className="mt-1.5 block text-[10px] font-normal leading-4 tracking-normal text-muted">{note}</span>
      </dd>
    </div>
  );
}

function MonthlyMovement({ from, to, height = 300 }: { from: number; to: number; height?: number }) {
  const phone = useIsPhone();
  const h = phone ? 218 : height;
  const q = useQuery({ queryKey: ['rpc', 'bi_monthly', { p_from: from, p_to: to }], queryFn: () => rpc<Monthly[]>('bi_monthly', { p_from: from, p_to: to }) });
  const rows = [...(q.data ?? [])].sort((a, b) => a.time_key - b.time_key).map((r) => ({ ...r, m: monthLabel(r) }));
  const peak = rows.reduce<Monthly | null>((a, b) => (!a || b.net_sales > a.net_sales ? b : a), null);
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold tracking-tight">Monthly movement</h2>
          <p className="text-xs text-muted mt-0.5">Net and gross sales across the selected months</p>
        </div>
        <div className="flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.1em] text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-[2px] w-4 bg-primary" aria-hidden />Net</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-muted" aria-hidden />Gross</span>
        </div>
      </div>
      <div className="mt-4 flex-1" style={{ height: h }} role="img" aria-label={peak ? `Monthly net and gross sales. Peak net sales in ${monthLabel(peak)} at ${money(peak.net_sales, true)}.` : 'Monthly net and gross sales.'}>
        {q.isLoading ? <Skeleton className="h-full w-full" />
          : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
          : rows.length === 0 ? <p className="flex h-full items-center justify-center text-sm text-muted">No sales in this period.</p>
          : (
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ left: 2, right: 36, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashboard-net-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C(1)} stopOpacity={0.2} />
                    <stop offset="100%" stopColor={C(1)} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="m" {...AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis {...AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => moneyCompact(v)} width={54} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [money(v, true), n]} />
                <Area type="monotone" dataKey="net_sales" name="Net sales" stroke={C(1)} strokeWidth={2} fill="url(#dashboard-net-fill)" dot={false} activeDot={{ r: 3, strokeWidth: 0 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="gross_sales" name="Gross sales" stroke={C(6)} strokeWidth={1.4} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
        <span>{peak ? <>Peak <strong className="font-medium text-fg">{monthLabel(peak)}</strong> · {money(peak.net_sales, true)} net</> : 'Awaiting monthly data'}</span>
        <span className="font-mono text-[10px] uppercase tracking-[0.08em]">{rows.length} months</span>
      </div>
    </div>
  );
}

/** A compact star schema, used as a way into the Dimensions reference. */
function SchemaMini({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 60" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeOpacity="0.3" strokeWidth="1">
        <path d="M40 30V8M40 30l27-11M40 30l27 11M40 30 13 41M40 30 13 19" />
      </g>
      <rect x="30" y="22" width="20" height="16" rx="3" fill="currentColor" />
      <g fill="currentColor">
        <circle cx="40" cy="8" r="3" />
        <circle cx="67" cy="19" r="3" />
        <circle cx="67" cy="41" r="3" />
        <circle cx="13" cy="41" r="3" />
        <circle cx="13" cy="19" r="3" />
      </g>
    </svg>
  );
}

function IntegrityPanel({ from, to, flagged, confirmed, failed }: { from: number; to: number; flagged?: number; confirmed?: number; failed?: boolean }) {
  const q = useQuery({ queryKey: ['rpc', 'bi_monthly', { p_from: from, p_to: to }], queryFn: () => rpc<Monthly[]>('bi_monthly', { p_from: from, p_to: to }) });
  const rows = [...(q.data ?? [])].sort((a, b) => a.time_key - b.time_key).map((r) => ({ ...r, m: monthLabel(r) }));
  const peak = rows.reduce<Monthly | null>((a, b) => (!a || b.anomalies > a.anomalies ? b : a), null);
  const total = rows.reduce((a, b) => a + b.anomalies, 0);
  const ready = flagged != null && confirmed != null;
  const f = flagged ?? 0;
  const c = confirmed ?? 0;
  const review = Math.max(0, f - c);
  const confirmedPct = f > 0 ? (c / f) * 100 : 0;

  return (
    <section aria-labelledby="integrity-title" className="card flex flex-col overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div>
          <h2 id="integrity-title" className="text-[14px] font-semibold tracking-tight">Data integrity</h2>
          <p className="mt-0.5 text-xs text-muted">Rule hits, not findings of wrongdoing</p>
        </div>
        <Link to="/anomalies" className="group mt-0.5 inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-muted hover:text-primary">
          Open monitor <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </header>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {ready ? (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="data-label">Flagged records</p>
                <p className="mt-1 font-mono text-[26px] font-medium leading-none tabular-nums">{int(f)}</p>
              </div>
              <p className="max-w-[10rem] text-right text-[10px] leading-4 text-muted">Distinct sales lines hit by at least one anomaly rule.</p>
            </div>

            <div className="mt-4">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-alt" role="img" aria-label={`${int(c)} confirmed data errors and ${int(review)} records needing review`}>
                {confirmedPct > 0 && <span className="h-full bg-danger" style={{ width: `${confirmedPct}%` }} />}
                {review > 0 && <span className="h-full flex-1 bg-warning" />}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted"><span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden />Confirmed</dt>
                  <dd className="mt-1 font-mono text-[15px] font-medium tabular-nums">{int(c)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted"><span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />Needs review</dt>
                  <dd className="mt-1 font-mono text-[15px] font-medium tabular-nums">{int(review)}</dd>
                </div>
              </dl>
            </div>
          </>
        ) : failed ? (
          <p className="rounded-ctl border border-line bg-alt/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted">
            Integrity counts unavailable. The anomaly summary did not respond; the register may still be reachable.
          </p>
        ) : (
          <div className="space-y-3" aria-hidden>
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}

        <div className="mt-5 border-t border-line pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="data-label">Flags by month</p>
            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted">{rows.length} months</span>
          </div>
          <div className="mt-2 h-[142px]" role="img" aria-label={peak ? `Flagged records by month. Peak ${monthLabel(peak)} with ${int(peak.anomalies)} flags; ${int(total)} across the period.` : 'Flagged records by month.'}>
            {q.isLoading ? <Skeleton className="h-full w-full" />
              : q.error ? <p className="flex h-full items-center justify-center text-xs text-muted">Flag counts unavailable.</p>
              : rows.length === 0 ? <p className="flex h-full items-center justify-center text-xs text-muted">No months in this period.</p>
              : (
                <ResponsiveContainer>
                  <BarChart data={rows} margin={{ left: -18, right: 2, top: 6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" vertical={false} />
                    <XAxis dataKey="m" {...AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={26} />
                    <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                    <Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Flagged']} />
                    <Bar dataKey="anomalies" name="Flagged" fill={C(3)} radius={[2, 2, 0, 0]} maxBarSize={10} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
          </div>
          <p className="mt-2 text-[11px] leading-4 text-muted">
            {peak ? <>Peak <span className="font-medium text-fg">{monthLabel(peak)}</span> · {int(peak.anomalies)} flags; {int(total)} across the period.</> : 'Awaiting monthly flags.'}
          </p>
        </div>

        <p className="mt-4 text-[11px] leading-4 text-muted">Confirmed errors remain as loaded. This report reads the warehouse; it never changes a row.</p>

        <div className="mt-auto pt-5">
          <Link to="/dimensions" className="group flex items-center gap-3 border-t border-line pt-4">
            <SchemaMini className="h-12 w-16 shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-muted">Warehouse shape</span>
              <span className="mt-0.5 block text-[13px] font-medium transition-colors group-hover:text-primary">Six-table star schema</span>
              <span className="block text-[11px] text-muted">sales_fact + five dimensions</span>
            </span>
            <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

function RankedList({ rows, param, total, limit }: { rows: Brk[]; param: string; total: number; limit?: number }) {
  const nav = useNavigate();
  const shown = rows.slice(0, limit ?? rows.length);
  const max = Math.max(...shown.map((r) => r.net_sales), 1);
  return (
    <ol className="divide-y divide-line">
      {shown.map((r, i) => {
        const share = total > 0 ? (r.net_sales / total) * 100 : 0;
        return (
          <li key={r.label}>
            <button onClick={() => nav(`/transactions?${param}=${encodeURIComponent(r.label)}`)}
                    className="group grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-left">
              <span className="font-mono text-[10px] text-muted">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] font-medium transition-colors group-hover:text-primary">{r.label}</span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted">{share.toFixed(1)}%</span>
                </span>
                <span className="mt-1.5 block h-[2px] w-full bg-alt" aria-hidden>
                  <span className="block h-full bg-primary/70 transition-colors group-hover:bg-primary" style={{ width: `${Math.max(1, (r.net_sales / max) * 100)}%` }} />
                </span>
              </span>
              <span className="text-right">
                <span className="block font-mono text-[12px] tabular-nums">{money(r.net_sales, true)}</span>
                <span className="block text-[10px] text-muted">{int(r.transactions)} lines</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function RankedPanel({ title, description, dim, param, total }: { title: string; description: string; dim: string; param: string; total: number }) {
  const { range } = useDateRange();
  const args = { p_dim: dim, p_from: range.from, p_to: range.to };
  const q = useQuery({ queryKey: ['rpc', 'bi_breakdown', args], queryFn: () => rpc<Brk[]>('bi_breakdown', args) });
  const rows = [...(q.data ?? [])].sort((a, b) => b.net_sales - a.net_sales);
  return (
    <Section title={title} description={description}>
      {q.isLoading ? <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
        : rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">No sales in this period.</p>
        : <RankedList rows={rows} param={param} total={total} />}
    </Section>
  );
}

const TOP_DIMS = [
  { value: 'account', label: 'Accounts', param: 'account_desc' },
  { value: 'product', label: 'Products', param: 'prod_desc' },
  { value: 'vendor', label: 'Vendors', param: 'vendor_desc' },
  { value: 'region', label: 'Regions', param: 'region_desc' },
];

function TopEntities({ total }: { total: number }) {
  const { range } = useDateRange();
  const [dim, setDim] = useState('account');
  const selected = TOP_DIMS.find((d) => d.value === dim) ?? TOP_DIMS[0];
  const args = { p_dim: dim, p_from: range.from, p_to: range.to };
  const q = useQuery({ queryKey: ['rpc', 'bi_breakdown', args], queryFn: () => rpc<Brk[]>('bi_breakdown', args) });
  const rows = [...(q.data ?? [])].sort((a, b) => b.net_sales - a.net_sales).slice(0, 10);
  return (
    <Section title="Top 10 by net sales" description="The period's largest accounts, products, vendors or regions. Click a line to inspect its transactions."
      actions={
        <div role="group" aria-label="Group top 10 by" className="no-print flex flex-wrap gap-0.5 rounded-ctl border border-line bg-alt p-0.5">
          {TOP_DIMS.map((d) => (
            <button key={d.value} type="button" aria-pressed={dim === d.value} onClick={() => setDim(d.value)}
              className={clsx('h-7 rounded-[7px] px-2 text-[11px] font-medium transition-colors',
                dim === d.value ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg')}>
              {d.label}
            </button>
          ))}
        </div>
      }>
      {q.isLoading ? <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
        : rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">No sales in this period.</p>
        : <RankedList rows={rows} param={selected.param} total={total} limit={10} />}
    </Section>
  );
}

function StatementSkeleton() {
  return (
    <section className="card overflow-hidden" aria-hidden>
      <div className="grid xl:grid-cols-2">
        <div className="border-b border-line p-5 sm:p-7 xl:border-b-0 xl:border-r">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-5 h-14 w-64 max-w-full" />
          <Skeleton className="mt-4 h-4 w-72 max-w-full" />
          <div className="mt-8 grid grid-cols-3 gap-4 border-t border-line pt-5">
            {[0, 1, 2].map((i) => <div key={i}><Skeleton className="h-3 w-16" /><Skeleton className="mt-2 h-5 w-24" /></div>)}
          </div>
        </div>
        <div className="p-5 sm:p-7">
          <Skeleton className="h-5 w-40" /><Skeleton className="mt-2 h-3 w-64 max-w-full" />
          <Skeleton className="mt-6 h-[260px] w-full" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="bg-surface px-4 py-3.5"><Skeleton className="h-3 w-16" /><Skeleton className="mt-2 h-5 w-20" /></div>)}
      </div>
    </section>
  );
}

export default function Dashboard() {
  const tot = useTotalRecords();
  const { range, prev, label, ready, months } = useDateRange();
  const cur = useQuery({ queryKey: ['kpi', range], enabled: ready, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: range.from, p_to: range.to }) });
  const old = useQuery({ queryKey: ['kpi', prev], enabled: ready && !!prev, queryFn: () => rpc<Kpi[]>('bi_kpis', { p_from: prev!.from, p_to: prev!.to }) });
  const args = { p_from: range.from, p_to: range.to };
  const anomalies = useQuery({ queryKey: ['rpc', 'bi_anomaly_summary', args], enabled: ready, queryFn: () => rpc<{ category: string; n: number }[]>('bi_anomaly_summary', args) });
  const k = cur.data?.[0]; const o = old.data?.[0];
  const hasBase = !!prev && !!o;
  const d = (f: (x: Kpi) => number) => (k && o ? change(f(k), f(o)) : null);
  const periodMonths = range.to - range.from + 1;
  const flagged = anomalies.data?.reduce((a, r) => a + r.n, 0);
  const confirmed = anomalies.data ? anomalies.data.filter((r) => r.category === 'confirmed_error').reduce((a, r) => a + r.n, 0) : undefined;

  return (
    <>
      <PageHeader title="Operating overview" description={`Sales performance for ${label(range)}${prev ? `, compared with ${label(prev)}` : ' (no earlier period to compare)'}.`}
        meta={<>
          <span className="inline-flex items-center gap-1.5"><span className="live-dot" aria-hidden />Read-only warehouse</span>
          <span className="text-line-strong" aria-hidden>/</span>
          <span>{tot.data ? `${int(tot.data.total)} rows` : tot.error ? 'Row count unavailable' : 'Counting rows'}</span>
          <span className="text-line-strong" aria-hidden>/</span>
          <span>Live SQL</span>
        </>}
        actions={<><DateRangePicker /><Button className="hidden sm:inline-flex" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print / Save PDF</Button></>} />
      <p className="print-only text-sm mb-3">Vanguard Commercial Distribution · report generated {new Date().toLocaleDateString('en-US', { dateStyle: 'long' })} · {label(range)}</p>
      <p className="sr-only" aria-live="polite">{`Showing ${label(range)}`}</p>
      <AttentionStrip flagged={flagged} confirmed={confirmed} />

      {cur.error ? <ErrorState message={friendlyError(cur.error)} onRetry={() => cur.refetch()} /> : (
        <section aria-label="Key metrics" className="space-y-4">
          {!k ? <StatementSkeleton /> : <>
            <section aria-label="Period statement" className="card overflow-hidden">
              <div className="grid xl:grid-cols-2">
                <div className="border-b border-line p-5 sm:p-7 xl:border-b-0 xl:border-r">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="data-label">Net sales</p>
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">{label(range)}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
                    <p className="font-display text-[44px] font-semibold leading-[0.95] tracking-[-0.035em] tabular-nums sm:text-[52px] xl:text-[58px]">{money(k.net_sales, true)}</p>
                    {hasBase && <div className="pb-1"><Delta value={d((x) => x.net_sales)} size="md" /></div>}
                  </div>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-muted">Revenue after discounts on <strong className="font-medium text-fg">{int(k.transactions)}</strong> sales lines{prev ? `, compared with ${label(prev)}` : ''}.</p>

                  <dl className="mt-7 grid grid-cols-1 border-t border-line pt-4 sm:grid-cols-3 sm:divide-x sm:divide-line">
                    <div className="py-3 sm:py-0 sm:pr-4">
                      <dt className="data-label">Gross sales</dt>
                      <dd className="mt-1.5 font-mono text-[15px] font-medium tabular-nums">{money(k.gross_sales, true)}</dd>
                      {hasBase && <div className="mt-1"><Delta value={d((x) => x.gross_sales)} suffix="%" /></div>}
                    </div>
                    <div className="border-t border-line py-3 sm:border-t-0 sm:px-4 sm:py-0">
                      <dt className="data-label">Discounts</dt>
                      <dd className="mt-1.5 font-mono text-[15px] font-medium tabular-nums">{money(k.discount, true)}</dd>
                      {hasBase && <div className="mt-1"><Delta value={d((x) => x.discount)} goodWhen="down" suffix="%" /></div>}
                    </div>
                    <div className="border-t border-line py-3 sm:border-t-0 sm:pl-4 sm:py-0">
                      <dt className="data-label">Avg. net / line</dt>
                      <dd className="mt-1.5 font-mono text-[15px] font-medium tabular-nums">{money(k.avg_net)}</dd>
                      {hasBase && <div className="mt-1"><Delta value={d((x) => x.avg_net)} suffix="%" /></div>}
                    </div>
                  </dl>

                  <Link to="/transactions" className="group mt-6 inline-flex items-center gap-2 text-[13px] font-medium text-fg hover:text-primary">
                    Inspect the sales lines
                    <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                  </Link>
                </div>

                <div className="p-5 sm:p-7">
                  <MonthlyMovement from={range.from} to={range.to} height={300} />
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
                <RegisterMetric label="Active accounts" value={int(k.active_accounts)} note="at least one sale" />
                <RegisterMetric label="Products" value={int(k.active_products)} note="sold this period" />
                <RegisterMetric label="Vendors" value={int(k.active_vendors)} note="supplying the period" />
                <RegisterMetric label="Regions" value={int(k.active_regions)} note="with recorded sales" />
                <RegisterMetric label="Months in view" value={int(periodMonths)} note={`of ${int(months.length)} loaded`} />
                <RegisterMetric label="Total records" value={tot.data ? int(tot.data.total) : tot.error ? '—' : '…'} note={tot.data ? `${int(tot.data.fact)} fact + ${int(tot.data.dims)} dimension` : tot.error ? 'count unavailable' : 'counting rows'} />
              </dl>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <RankedPanel title="Net sales by product group" description="Distribution across categories. Click a line to see its transactions." dim="group" param="prod_grp_desc" total={k.net_sales} />
              <RankedPanel title="Net sales by region" description="Comparison between regions in the selected months." dim="region" param="region_desc" total={k.net_sales} />
            </div>

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.3fr_1fr]">
              <TopEntities total={k.net_sales} />
              <IntegrityPanel from={range.from} to={range.to} flagged={flagged} confirmed={confirmed} failed={anomalies.isError} />
            </div>
          </>}
        </section>
      )}

      <p className="mt-6 flex items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-muted">
        <Database className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Every figure on this page is calculated live by read-only SQL functions over <code className="font-mono text-[11px] text-fg">sales_fact</code> and its dimensions. Nothing is stored or estimated in the browser.</span>
      </p>
    </>
  );
}
