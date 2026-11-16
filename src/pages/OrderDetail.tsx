import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { Button, EmptyState, ErrorState, KeyValue, PageHeader, Section, Skeleton, StatusBadge } from '@/components/ui';
import { EditDialog } from '@/components/EditDialog';
import { opts } from '@/components/FilterSelect';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { updateRow } from '@/lib/mutations';
import { friendlyError } from '@/lib/errors';
import { date, dateTime, money } from '@/lib/format';

export default function OrderDetail() {
  const { id = '' } = useParams();
  const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const q = useQuery({
    queryKey: ['order', id],
    queryFn: async () => {
      const [o, items, tx, sh, an] = await Promise.all([
        supabase.from('v_orders_list').select('*').eq('id', id).maybeSingle(),
        supabase.from('order_items').select('id,quantity,unit_price,line_total,products(sku,name)').eq('order_id', id),
        supabase.from('transactions').select('id,reference,type,amount,method,status,created_at').eq('order_id', id).order('created_at'),
        supabase.from('shipments').select('id,shipment_number,carrier,status,expected_delivery_date,delivered_at').eq('order_id', id),
        supabase.from('v_anomalies_list').select('id,code,title,severity,status').eq('entity_type', 'order').eq('entity_id', id),
      ]);
      for (const r of [o, items, tx, sh, an]) if (r.error) throw r.error;
      return { o: o.data, items: items.data ?? [], tx: tx.data ?? [], sh: sh.data ?? [], an: an.data ?? [] };
    },
  });
  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  if (q.error) return <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />;
  const o = q.data?.o as Record<string, any> | null | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!o) return <EmptyState title="Order not found" hint="It may have been removed, or you may not have access." />;
  const d = q.data!;
  return (
    <>
      <PageHeader title={o.order_number} crumbs={[{ label: 'Orders', to: '/orders' }, { label: o.order_number }]}
        actions={isAdmin ? <Button onClick={() => setEdit(true)}>Edit status</Button> : undefined} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Summary"><KeyValue items={[
          { k: 'Customer', v: o.customer_name }, { k: 'Region', v: o.customer_region }, { k: 'Order date', v: dateTime(o.order_date) },
          { k: 'Required by', v: date(o.required_date) }, { k: 'Status', v: <StatusBadge status={o.status} /> }, { k: 'Payment', v: <StatusBadge status={o.payment_status} /> },
          { k: 'Subtotal', v: money(o.subtotal_amount) }, { k: 'Discount', v: money(o.discount_amount) }, { k: 'Tax', v: money(o.tax_amount) },
          { k: 'Shipping', v: money(o.shipping_amount) }, { k: 'Total', v: money(o.total_amount) }, { k: 'Paid (net)', v: money(o.paid_amount) },
        ]} /></Section>
        <Section title={`Line items (${d.items.length})`}>
          <table className="w-full"><thead><tr><th className="th">Product</th><th className="th text-right">Qty</th><th className="th text-right">Unit</th><th className="th text-right">Line</th></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((i: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
              <tr key={i.id}><td className="td">{i.products?.name}<div className="text-xs text-muted">{i.products?.sku}</div></td><td className="td text-right">{i.quantity}</td><td className="td text-right">{money(i.unit_price)}</td><td className="td text-right">{money(i.line_total)}</td></tr>))}</tbody></table>
        </Section>
        <Section title={`Transactions (${d.tx.length})`}>
          {d.tx.length === 0 ? <EmptyState title="No transactions" /> : <ul className="divide-y divide-line text-sm">{d.tx.map((t: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
            <li key={t.id} className="py-2 flex justify-between gap-2"><span>{t.reference} · {t.type} · {t.method.replace('_', ' ')}<br /><span className="text-xs text-muted">{dateTime(t.created_at)}</span></span><span className="text-right">{money(t.amount)}<br /><StatusBadge status={t.status} /></span></li>))}</ul>}
        </Section>
        <Section title={`Shipments (${d.sh.length})`}>
          {d.sh.length === 0 ? <EmptyState title="No shipments" /> : <ul className="divide-y divide-line text-sm">{d.sh.map((s: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
            <li key={s.id} className="py-2 flex justify-between gap-2"><span>{s.shipment_number} · {s.carrier}<br /><span className="text-xs text-muted">Expected {date(s.expected_delivery_date)}</span></span><StatusBadge status={s.status} /></li>))}</ul>}
        </Section>
        {d.an.length > 0 && <Section title="Related anomalies" className="lg:col-span-2"><ul className="text-sm space-y-1">{d.an.map((a: any) => ( // eslint-disable-line @typescript-eslint/no-explicit-any
          <li key={a.id}><a className="text-primary hover:underline" href={`/anomalies/${a.id}`}>{a.code}</a> — {a.title} ({a.severity}, {a.status})</li>))}</ul></Section>}
      </div>
      {edit && <EditDialog open onClose={() => setEdit(false)} title="Edit order" initial={{ status: o.status }}
        fields={[{ name: 'status', label: 'Status', type: 'select', options: opts(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled']) }]}
        onSave={async (v) => { try { await updateRow('orders', id, { status: v.status }); toast.success('Order updated.'); await qc.invalidateQueries(); } catch (e) { throw new Error(friendlyError(e)); } }} />}
    </>
  );
}
