import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button, EmptyState, ErrorState, PageHeader, Section, Skeleton, StatusBadge } from '@/components/ui';
import { useDateRange } from '@/contexts/DateRangeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/mutations';
import { download, toCsv } from '@/lib/csv';
import { friendlyError } from '@/lib/errors';
import { date, int, money, pct } from '@/lib/format';

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Col { h: string; k: string; fmt?: (v: any, r: R) => string; right?: boolean } // eslint-disable-line @typescript-eslint/no-explicit-any
interface Report { id: string; title: string; desc: string; cols: Col[]; load: (from: string, to: string) => Promise<R[]>; badge?: string }

const sel = async (table: string, q: (b: any) => any) => { const { data, error } = await q(supabase.from(table)); if (error) throw error; return (data ?? []) as R[]; }; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = (v: number) => money(v); const I = (v: number) => int(v);

const REPORTS: Report[] = [
  { id: 'sales', title: 'Sales by category', desc: 'Booked revenue, units and orders per product category in the selected range.',
    load: (f, t) => rpc<R[]>('dashboard_sales_by_category', { p_from: f, p_to: t }),
    cols: [{ h: 'Category', k: 'category' }, { h: 'Revenue', k: 'revenue', fmt: M, right: true }, { h: 'Units', k: 'units', fmt: I, right: true }, { h: 'Orders', k: 'orders', fmt: I, right: true }] },
  { id: 'region', title: 'Revenue by region', desc: 'Booked revenue, orders and distinct customers per region.',
    load: (f, t) => rpc<R[]>('dashboard_revenue_by_region', { p_from: f, p_to: t }),
    cols: [{ h: 'Region', k: 'region' }, { h: 'Revenue', k: 'revenue', fmt: M, right: true }, { h: 'Orders', k: 'orders', fmt: I, right: true }, { h: 'Customers', k: 'customers', fmt: I, right: true }] },
  { id: 'customers', title: 'Customer activity', desc: 'Top customers by booked revenue (max 200), with outstanding balance on booked orders.',
    load: (f, t) => rpc<R[]>('report_customer_activity', { p_from: f, p_to: t, p_limit: 200 }),
    cols: [{ h: 'Code', k: 'customer_code' }, { h: 'Customer', k: 'company_name' }, { h: 'Region', k: 'region' }, { h: 'Segment', k: 'segment' }, { h: 'Orders', k: 'orders', fmt: I, right: true },
      { h: 'Revenue', k: 'revenue', fmt: M, right: true }, { h: 'Avg order', k: 'avg_order_value', fmt: M, right: true }, { h: 'Last order', k: 'last_order_date', fmt: date }, { h: 'Outstanding', k: 'outstanding', fmt: M, right: true }] },
  { id: 'recon', title: 'Payment reconciliation exceptions', desc: 'Booked orders whose net completed payments differ from the order total (unpaid, partial or overpaid).',
    load: (f, t) => rpc<R[]>('report_payment_reconciliation', { p_from: f, p_to: t }),
    cols: [{ h: 'Order', k: 'order_number' }, { h: 'Customer', k: 'customer_name' }, { h: 'Date', k: 'order_date', fmt: date }, { h: 'Total', k: 'total_amount', fmt: M, right: true },
      { h: 'Net paid', k: 'net_paid', fmt: M, right: true }, { h: 'Balance', k: 'balance', fmt: M, right: true }, { h: 'Result', k: 'reconciliation' }] },
  { id: 'inventory', title: 'Inventory valuation and low stock', desc: 'Current stock at or below its reorder level, most urgent first. This is a point-in-time report and ignores the date range.',
    load: () => sel('v_products_inventory', (b) => b.select('sku,name,category,supplier_name,stock_quantity,reorder_level,stock_value').eq('is_low_stock', true).eq('is_active', true).order('stock_quantity', { ascending: true }).limit(1000)),
    cols: [{ h: 'SKU', k: 'sku' }, { h: 'Product', k: 'name' }, { h: 'Category', k: 'category' }, { h: 'Supplier', k: 'supplier_name' }, { h: 'Stock', k: 'stock_quantity', fmt: I, right: true },
      { h: 'Reorder at', k: 'reorder_level', fmt: I, right: true }, { h: 'Stock value', k: 'stock_value', fmt: M, right: true }] },
  { id: 'carriers', title: 'Carrier performance', desc: 'On-time rate and transit time by carrier for shipments created in the range.',
    load: (f, t) => rpc<R[]>('report_carrier_performance', { p_from: f, p_to: t }),
    cols: [{ h: 'Carrier', k: 'carrier' }, { h: 'Shipments', k: 'shipments', fmt: I, right: true }, { h: 'Delivered', k: 'delivered', fmt: I, right: true }, { h: 'On-time', k: 'on_time_rate', fmt: (v) => pct(v == null ? null : Number(v)), right: true },
      { h: 'Avg transit (d)', k: 'avg_transit_days', fmt: (v) => (v == null ? '—' : String(v)), right: true }, { h: 'Delayed', k: 'delayed', fmt: I, right: true }, { h: 'Overdue open', k: 'overdue_open', fmt: I, right: true }] },
  { id: 'anomalies', title: 'Anomaly summary by rule', desc: 'Detected anomalies per rule and status for findings that occurred in the range.',
    load: async (f, t) => {
      const rows = await sel('v_anomalies_list', (b) => b.select('rule_id,category,severity,status').gte('occurred_at', `${f}T00:00:00Z`).lte('occurred_at', `${t}T23:59:59Z`).limit(5000));
      const m = new Map<string, R>();
      for (const r of rows) { const e = m.get(r.rule_id) ?? { rule_id: r.rule_id, category: r.category, total: 0, open: 0, closed: 0, severe: 0 }; e.total++; if (r.status === 'new' || r.status === 'investigating') e.open++; else e.closed++; if (r.severity === 'high' || r.severity === 'critical') e.severe++; m.set(r.rule_id, e); }
      return [...m.values()].sort((a, b) => a.rule_id.localeCompare(b.rule_id));
    },
    cols: [{ h: 'Rule', k: 'rule_id' }, { h: 'Category', k: 'category' }, { h: 'Total', k: 'total', right: true }, { h: 'Open', k: 'open', right: true }, { h: 'Closed', k: 'closed', right: true }, { h: 'High / critical', k: 'severe', right: true }] },
];

export default function Reports() {
  const { range } = useDateRange(); const { canExport } = useAuth(); const toast = useToast();
  const [id, setId] = useState(REPORTS[0].id); const rep = REPORTS.find((r) => r.id === id)!;
  const q = useQuery({ queryKey: ['report', id, range.from, range.to], queryFn: () => rep.load(range.from, range.to) });
  const rows = q.data ?? [];
  const exportCsv = () => {
    download(`${rep.id}-${range.from}_${range.to}.csv`, toCsv(rows, rep.cols.map((c) => ({ header: c.h, value: (r: R) => r[c.k] }))));
    toast.success(`Exported ${rows.length.toLocaleString()} rows.`);
  };
  return (
    <>
      <PageHeader title="Reports" description={`Range: ${range.from} → ${range.to}. Change it with the date presets on the dashboard.`}
        actions={canExport ? <Button onClick={exportCsv} disabled={rows.length === 0}><Download className="h-4 w-4" aria-hidden />Export CSV</Button> : undefined} />
      <div className="flex flex-wrap gap-1 mb-4" role="tablist" aria-label="Reports">
        {REPORTS.map((r) => <button key={r.id} role="tab" aria-selected={r.id === id} onClick={() => setId(r.id)}
          className={`px-3 h-8 rounded-ctl text-sm font-medium ${r.id === id ? 'bg-primary-soft text-primary' : 'text-muted hover:text-fg'}`}>{r.title}</button>)}
      </div>
      <Section title={rep.title} description={rep.desc}>
        {q.isLoading ? <Skeleton className="h-48 w-full" /> : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
          : rows.length === 0 ? <EmptyState title="No rows for this report" hint="Try a wider date range." /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr>{rep.cols.map((c) => <th key={c.k} className={`th ${c.right ? 'text-right' : ''}`}>{c.h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i}>{rep.cols.map((c) => <td key={c.k} className={`td ${c.right ? 'text-right tabular-nums' : ''}`}>
              {c.k === 'reconciliation' ? <StatusBadge status={r[c.k]} /> : c.fmt ? c.fmt(r[c.k], r) : (r[c.k] ?? '—')}</td>)}</tr>)}</tbody></table>
            <p className="text-xs text-muted mt-3">{rows.length.toLocaleString()} rows</p></div>)}
      </Section>
    </>
  );
}
