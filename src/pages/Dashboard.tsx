import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Boxes, CircleDollarSign, Clock, PackageSearch, ShieldAlert, ShoppingCart, Truck, Users, Wallet } from 'lucide-react';
import { useDateRange } from '@/contexts/DateRangeContext';
import { PRESETS, bucketFor, rangeFor, type Preset } from '@/lib/dates';
import { change, compactNum, dateTime, int, money, moneyCompact, shortDate } from '@/lib/format';
import { Button, Delta, ErrorState, PageHeader, Section, Skeleton, StatusBadge, SeverityBadge, EmptyState } from '@/components/ui';
import { AXIS, C, ChartCard, GRID, tooltipStyle } from '@/components/charts/ChartCard';
import { rpc } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { cleanTerm } from '@/hooks/useTable';
import { useDebounced } from '@/hooks/useDebounced';

interface Kpis {
  period: { from: string; to: string };
  revenue: { current: number; previous: number }; orders: { current: number; previous: number; cancelled: number };
  customers: { total: number; new_current: number; new_previous: number }; products: { total: number; low_stock: number };
  inventory_value: number; shipments: { pending: number; overdue: number }; outstanding: { amount: number; orders: number };
  anomalies: { current: number; previous: number; open: number; open_high: number };
}

function Kpi({ label, value, icon, delta, note, onClick, goodWhen }: { label: string; value: string; icon: ReactNode; delta?: number | null; note?: string; onClick?: () => void; goodWhen?: 'up' | 'down' }) {
  return (
    <button onClick={onClick} className="card card-interactive p-4 text-left w-full">
      <div className="flex items-center justify-between text-muted"><span className="text-xs font-medium uppercase tracking-wide">{label}</span>{icon}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-1 min-h-[1rem]">{delta !== undefined ? <Delta value={delta} goodWhen={goodWhen} /> : <span className="text-xs text-muted">{note}</span>}</div>
    </button>
  );
}

const RECENT = {
  orders: { label: 'Orders', from: 'v_orders_list', cols: 'id,order_number,customer_name,total_amount,status,order_date', search: ['order_number', 'customer_name'], order: 'order_date' },
  transactions: { label: 'Transactions', from: 'v_transactions_list', cols: 'id,reference,customer_name,amount,type,status,created_at', search: ['reference', 'customer_name'], order: 'created_at' },
  shipments: { label: 'Shipments', from: 'v_shipments_list', cols: 'id,shipment_number,customer_name,carrier,status,created_at', search: ['shipment_number', 'customer_name', 'carrier'], order: 'created_at' },
  anomalies: { label: 'Anomalies', from: 'v_anomalies_list', cols: 'id,code,title,severity,status,detected_at', search: ['code', 'title', 'entity_label'], order: 'detected_at' },
  movements: { label: 'Inventory', from: 'v_inventory_movements_list', cols: 'id,sku,product_name,movement_type,quantity_delta,created_at', search: ['sku', 'product_name'], order: 'created_at' },
} as const;
type RecentKey = keyof typeof RECENT;

function Recent() {
  const [tab, setTab] = useState<RecentKey>('orders'); const [s, setS] = useState(''); const d = useDebounced(s, 300);
  const nav = useNavigate(); const cfg = RECENT[tab];
  const q = useQuery({
    queryKey: ['recent', tab, d],
    queryFn: async () => {
      let r = supabase.from(cfg.from).select(cfg.cols).order(cfg.order, { ascending: false }).limit(8);
      const t = cleanTerm(d);
      if (t) r = r.or(cfg.search.map((c) => `${c}.ilike.%${t}%`).join(','));
      const { data, error } = await r; if (error) throw error;
      return (data ?? []) as unknown as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    },
  });
  const line = (r: Record<string, any>): { main: string; sub: string; right: ReactNode; to: string } => { // eslint-disable-line @typescript-eslint/no-explicit-any
    switch (tab) {
      case 'orders': return { main: r.order_number, sub: `${r.customer_name} · ${dateTime(r.order_date)}`, right: <><span className="tabular-nums">{money(r.total_amount)}</span> <StatusBadge status={r.status} /></>, to: `/orders/${r.id}` };
      case 'transactions': return { main: r.reference, sub: `${r.customer_name} · ${dateTime(r.created_at)}`, right: <><span className="tabular-nums">{money(r.amount)}</span> <StatusBadge status={r.status} /></>, to: '/transactions' };
      case 'shipments': return { main: r.shipment_number, sub: `${r.customer_name} · ${r.carrier}`, right: <StatusBadge status={r.status} />, to: '/shipments' };
      case 'anomalies': return { main: `${r.code} · ${r.title}`, sub: dateTime(r.detected_at), right: <><SeverityBadge severity={r.severity} /> <StatusBadge status={r.status} /></>, to: `/anomalies/${r.id}` };
      default: return { main: `${r.sku} · ${r.product_name}`, sub: `${r.movement_type} · ${dateTime(r.created_at)}`, right: <span className={`tabular-nums font-medium ${r.quantity_delta < 0 ? 'text-danger' : 'text-success'}`}>{r.quantity_delta > 0 ? '+' : ''}{r.quantity_delta}</span>, to: '/products' };
    }
  };
  return (
    <Section title="Recent activity">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div role="tablist" aria-label="Recent activity" className="flex flex-wrap gap-1">
          {(Object.keys(RECENT) as RecentKey[]).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`px-3 h-8 rounded-ctl text-sm font-medium ${tab === k ? 'bg-primary-soft text-primary' : 'text-muted hover:text-fg'}`}>{RECENT[k].label}</button>
          ))}
        </div>
        <input className="ctl !w-56 h-8 ml-auto" type="search" aria-label="Filter recent activity" placeholder={`Search ${cfg.label.toLowerCase()}…`} value={s} onChange={(e) => setS(e.target.value)} />
      </div>
      {q.isLoading ? <Skeleton className="h-40 w-full" /> : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
        : q.data!.length === 0 ? <EmptyState title="Nothing here yet" hint={d ? 'No matches for your search.' : undefined} />
        : <ul className="divide-y divide-line">{q.data!.map((r) => { const l = line(r); return (
            <li key={r.id}><button className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-primary-soft/60 rounded-ctl px-2" onClick={() => nav(l.to)}>
              <span className="min-w-0"><span className="block font-medium truncate text-sm">{l.main}</span><span className="block text-xs text-muted truncate">{l.sub}</span></span>
              <span className="shrink-0 flex items-center gap-2 text-sm">{l.right}</span></button></li>); })}</ul>}
    </Section>
  );
}

export default function Dashboard() {
  const { range, setRange } = useDateRange(); const nav = useNavigate();
  const args = { p_from: range.from, p_to: range.to }; const bucket = bucketFor(range);
  const kq = useQuery({ queryKey: ['kpis', range.from, range.to], queryFn: () => rpc<Kpis>('dashboard_kpis', args) });
  const k = kq.data;

  return (
    <>
      <PageHeader title="Executive dashboard" description={`Booked revenue counts confirmed, processing, shipped and delivered orders. Period: ${range.from} → ${range.to}, compared with the equally long period before it.`}
        actions={<div className="flex flex-wrap items-center gap-1" role="group" aria-label="Date range">
          {PRESETS.filter((p) => p.id !== 'custom').map((p) => (
            <Button key={p.id} size="sm" variant={range.preset === p.id ? 'primary' : 'secondary'} aria-pressed={range.preset === p.id} onClick={() => setRange(rangeFor(p.id as Exclude<Preset, 'custom'>))}>{p.label}</Button>))}
          <input type="date" aria-label="Custom from" className="ctl !w-auto h-8" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ from: e.target.value, to: range.to, preset: 'custom' })} />
          <input type="date" aria-label="Custom to" className="ctl !w-auto h-8" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ from: range.from, to: e.target.value, preset: 'custom' })} />
        </div>} />

      {kq.error ? <ErrorState message={friendlyError(kq.error)} onRetry={() => kq.refetch()} /> : (
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          {!k ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[104px]" />) : <>
            <Kpi label="Booked revenue" value={moneyCompact(k.revenue.current)} icon={<CircleDollarSign className="h-4 w-4" />} delta={change(k.revenue.current, k.revenue.previous)} onClick={() => nav('/orders')} />
            <Kpi label="Orders" value={int(k.orders.current)} icon={<ShoppingCart className="h-4 w-4" />} delta={change(k.orders.current, k.orders.previous)} onClick={() => nav('/orders')} />
            <Kpi label="New customers" value={int(k.customers.new_current)} icon={<Users className="h-4 w-4" />} delta={change(k.customers.new_current, k.customers.new_previous)} onClick={() => nav('/customers')} />
            <Kpi label="Inventory value" value={moneyCompact(k.inventory_value)} icon={<Boxes className="h-4 w-4" />} note={`${int(k.products.total)} active products`} onClick={() => nav('/products')} />
            <Kpi label="Low-stock products" value={int(k.products.low_stock)} icon={<PackageSearch className="h-4 w-4" />} note="At or below reorder level" onClick={() => nav('/products')} />
            <Kpi label="Pending shipments" value={int(k.shipments.pending)} icon={<Truck className="h-4 w-4" />} note={`${int(k.shipments.overdue)} overdue`} onClick={() => nav('/shipments')} />
            <Kpi label="Outstanding payments" value={moneyCompact(k.outstanding.amount)} icon={<Wallet className="h-4 w-4" />} note={`${int(k.outstanding.orders)} orders with a balance`} onClick={() => nav('/transactions')} />
            <Kpi label="Anomalies detected" value={int(k.anomalies.current)} icon={<ShieldAlert className="h-4 w-4" />} delta={change(k.anomalies.current, k.anomalies.previous)} goodWhen="down" onClick={() => nav('/anomalies')} />
          </>}
        </div>
      )}
      {k && (k.anomalies.open_high > 0 || k.shipments.overdue > 0) && (
        <p className="mt-3 text-sm flex items-center gap-2 text-warning"><AlertTriangle className="h-4 w-4" aria-hidden />
          {k.anomalies.open_high} high or critical anomalies are open · {k.shipments.overdue} shipments are overdue.</p>)}

      <div className="grid gap-4 mt-5 lg:grid-cols-2">
        <ChartCard<{ bucket: string; revenue: number; orders: number }[]> title="Revenue trend" description="Booked revenue per period" fn="dashboard_revenue_trend" args={{ ...args, p_bucket: bucket }}
          summary={(d) => `${d.length} periods`}>
          {(d) => <ResponsiveContainer><LineChart data={d}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="bucket" tickFormatter={shortDate} {...AXIS} /><YAxis tickFormatter={(v) => moneyCompact(v)} {...AXIS} width={56} />
            <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [n === 'revenue' ? money(v) : int(v), n === 'revenue' ? 'Revenue' : 'Orders']} labelFormatter={(l) => shortDate(String(l))} />
            <Line dataKey="revenue" stroke={C(1)} strokeWidth={2} dot={false} activeDot={{ r: 4 }} /></LineChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ status: string; orders: number }[]> title="Orders by status" description="Click a bar to open the orders list" fn="dashboard_orders_by_status" args={args}>
          {(d) => <ResponsiveContainer><BarChart data={d}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="status" {...AXIS} /><YAxis {...AXIS} width={40} allowDecimals={false} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Orders']} />
            <Bar dataKey="orders" radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav('/orders')}>{d.map((_, i) => <Cell key={i} fill={C((i % 6) + 1)} />)}</Bar></BarChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ category: string; revenue: number }[]> title="Sales by category" fn="dashboard_sales_by_category" args={args}>
          {(d) => <ResponsiveContainer><BarChart data={d} layout="vertical" margin={{ left: 40 }}><CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tickFormatter={(v) => moneyCompact(v)} {...AXIS} /><YAxis type="category" dataKey="category" {...AXIS} width={120} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [money(v), 'Revenue']} /><Bar dataKey="revenue" fill={C(1)} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ sku: string; name: string; revenue: number }[]> title="Top products by revenue" fn="dashboard_top_products" args={{ ...args, p_limit: 10 }}>
          {(d) => <ResponsiveContainer><BarChart data={d} layout="vertical" margin={{ left: 40 }}><CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tickFormatter={(v) => moneyCompact(v)} {...AXIS} /><YAxis type="category" dataKey="sku" {...AXIS} width={90} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [money(v), 'Revenue']} labelFormatter={(l, p) => `${l} — ${p?.[0]?.payload?.name ?? ''}`} /><Bar dataKey="revenue" fill={C(2)} radius={[0, 4, 4, 0]} cursor="pointer" onClick={() => nav('/products')} /></BarChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ region: string; revenue: number }[]> title="Revenue by region" fn="dashboard_revenue_by_region" args={args}>
          {(d) => <ResponsiveContainer><BarChart data={d}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="region" {...AXIS} interval={0} tickFormatter={(v: string) => v.replace('North America', 'NA').replace('Middle East & Africa', 'MEA').replace('Asia Pacific', 'APAC').replace('Latin America', 'LATAM')} /><YAxis tickFormatter={(v) => moneyCompact(v)} {...AXIS} width={56} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [money(v), 'Revenue']} /><Bar dataKey="revenue" fill={C(3)} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ category: string; units: number; low_stock: number }[]> title="Inventory levels by category" description="Units in stock; low-stock product count in the tooltip" fn="dashboard_inventory_levels">
          {(d) => <ResponsiveContainer><BarChart data={d} layout="vertical" margin={{ left: 40 }}><CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tickFormatter={(v) => compactNum(v)} {...AXIS} /><YAxis type="category" dataKey="category" {...AXIS} width={120} />
            <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [int(v), n === 'units' ? 'Units' : 'Low-stock products']} /><Bar dataKey="units" fill={C(4)} radius={[0, 4, 4, 0]} cursor="pointer" onClick={() => nav('/products')} /></BarChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ bucket: string; inbound: number; outbound: number }[]> title="Inventory movement trend" description="Units received vs. shipped" fn="dashboard_inventory_trend" args={{ ...args, p_bucket: bucket }}>
          {(d) => <ResponsiveContainer><LineChart data={d}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="bucket" tickFormatter={shortDate} {...AXIS} /><YAxis tickFormatter={(v) => compactNum(v)} {...AXIS} width={48} />
            <Tooltip {...tooltipStyle} labelFormatter={(l) => shortDate(String(l))} formatter={(v: number, n: string) => [int(v), n === 'inbound' ? 'Inbound' : 'Outbound']} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="inbound" name="Inbound" stroke={C(2)} strokeWidth={2} dot={false} /><Line dataKey="outbound" name="Outbound" stroke={C(3)} strokeWidth={2} strokeDasharray="5 3" dot={false} /></LineChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ by_status: { status: string; count: number }[]; on_time_rate: number | null; avg_transit_days: number | null }> title="Shipment performance"
          fn="dashboard_shipment_performance" args={args} isEmpty={(d) => d.by_status.length === 0}
          description="Shipments created in the period, by status">
          {(d) => <div className="h-full flex flex-col"><p className="text-xs text-muted mb-1">On-time delivery: <strong className="text-fg">{d.on_time_rate ?? '—'}{d.on_time_rate != null && '%'}</strong> · Avg transit: <strong className="text-fg">{d.avg_transit_days ?? '—'} days</strong></p>
            <div className="flex-1 min-h-0"><ResponsiveContainer><BarChart data={d.by_status}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="status" {...AXIS} /><YAxis {...AXIS} width={40} allowDecimals={false} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Shipments']} /><Bar dataKey="count" radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav('/shipments')}>{d.by_status.map((s, i) => <Cell key={i} fill={s.status === 'delayed' || s.status === 'returned' ? C(5) : C(1)} />)}</Bar></BarChart></ResponsiveContainer></div></div>}
        </ChartCard>

        <ChartCard<{ bucket: string; billed: number; collected: number; outstanding: number }[]> title="Outstanding balance trend" description="Booked order totals minus net completed payments, to date" fn="dashboard_outstanding_trend" args={{ ...args, p_bucket: bucket }}>
          {(d) => <ResponsiveContainer><LineChart data={d}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="bucket" tickFormatter={shortDate} {...AXIS} /><YAxis tickFormatter={(v) => moneyCompact(v)} {...AXIS} width={56} />
            <Tooltip {...tooltipStyle} labelFormatter={(l) => shortDate(String(l))} formatter={(v: number) => [money(v), 'Outstanding']} /><Line dataKey="outstanding" stroke={C(5)} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>}
        </ChartCard>

        <ChartCard<{ severity: string; category: string; anomalies: number }[]> title="Anomalies by severity" description="Detected in the period. Click to open the Anomaly Center" fn="dashboard_anomaly_distribution" args={args}
          summary={(d) => `${d.reduce((a, b) => a + Number(b.anomalies), 0)} anomalies`}>
          {(d) => { const order = ['critical', 'high', 'medium', 'low']; const agg = order.map((s) => ({ severity: s, count: d.filter((x) => x.severity === s).reduce((a, b) => a + Number(b.anomalies), 0) }));
            return <ResponsiveContainer><BarChart data={agg}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="severity" {...AXIS} tickFormatter={(v: string) => v[0].toUpperCase() + v.slice(1)} /><YAxis {...AXIS} width={40} allowDecimals={false} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [int(v), 'Anomalies']} /><Bar dataKey="count" radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav('/anomalies')}>
                {agg.map((a) => <Cell key={a.severity} fill={a.severity === 'critical' || a.severity === 'high' ? C(5) : a.severity === 'medium' ? C(3) : C(1)} />)}</Bar></BarChart></ResponsiveContainer>; }}
        </ChartCard>
      </div>

      <div className="mt-5"><Recent /></div>
      <p className="mt-4 text-xs text-muted flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />Figures are computed live from the database for the selected period.</p>
    </>
  );
}
