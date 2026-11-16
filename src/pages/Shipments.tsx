import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { EditDialog } from '@/components/EditDialog';
import { Badge, Button, PageHeader, StatusBadge } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { updateRow } from '@/lib/mutations';
import { date } from '@/lib/format';
import { Clock } from 'lucide-react';

interface Row { id: string; shipment_number: string; order_number: string; customer_name: string; customer_region: string; carrier: string; tracking_number: string | null; status: string; dispatched_at: string | null; expected_delivery_date: string | null; delivered_at: string | null; days_overdue: number; transit_days: number | null; delivered_on_time: boolean | null }
const spec: TableSpec = { from: 'v_shipments_list', select: '*', searchCols: ['shipment_number', 'order_number', 'customer_name', 'tracking_number', 'carrier'], defaultSort: { col: 'created_at', asc: false }, tiebreak: 'id' };

export default function Shipments() {
  const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [status, setStatus] = useState(''); const [carrier, setCarrier] = useState(''); const [late, setLate] = useState('');
  const [edit, setEdit] = useState<Row | null>(null);
  const filters: Filter[] = [{ col: 'status', op: 'eq', value: status }, { col: 'carrier', op: 'eq', value: carrier }, { col: 'days_overdue', op: 'gt', value: late ? 0 : '' }];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'n', header: 'Shipment', sort: 'shipment_number', cell: (r) => <span className="font-medium">{r.shipment_number}</span>, csv: (r) => r.shipment_number },
    { key: 'o', header: 'Order', sort: 'order_number', cell: (r) => r.order_number, csv: (r) => r.order_number },
    { key: 'c', header: 'Customer', sort: 'customer_name', cell: (r) => r.customer_name, csv: (r) => r.customer_name },
    { key: 'ca', header: 'Carrier', sort: 'carrier', cell: (r) => <>{r.carrier}<div className="text-xs text-muted">{r.tracking_number}</div></>, csv: (r) => r.carrier },
    { key: 's', header: 'Status', sort: 'status', cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: 'd', header: 'Dispatched', sort: 'dispatched_at', cell: (r) => date(r.dispatched_at), csv: (r) => r.dispatched_at },
    { key: 'e', header: 'Expected', sort: 'expected_delivery_date', cell: (r) => <>{date(r.expected_delivery_date)}{r.days_overdue > 0 && <> <Badge tone="danger" icon={<Clock className="h-3 w-3" aria-hidden />}>{r.days_overdue}d overdue</Badge></>}</>, csv: (r) => r.expected_delivery_date },
    { key: 'dl', header: 'Delivered', sort: 'delivered_at', cell: (r) => <>{date(r.delivered_at)}{r.delivered_on_time === false && <> <Badge tone="warning">Late</Badge></>}</>, csv: (r) => r.delivered_at },
    ...(isAdmin ? [{ key: 'act', header: '', cell: (r: Row) => <Button size="sm" onClick={() => setEdit(r)}>Edit</Button> } as Column<Row>] : []),
  ];
  return (
    <>
      <PageHeader title="Shipments" description="Pending means pending, in transit or delayed. Overdue = expected date passed and not yet delivered." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="shipments" searchPlaceholder="Search shipment, order, customer, tracking…"
        hasActiveFilters={!!(status || carrier || late)} onClear={() => { setStatus(''); setCarrier(''); setLate(''); }}
        filters={<>
          <FilterSelect label="Status" value={status} onChange={setStatus} options={opts(['pending', 'in_transit', 'delayed', 'delivered', 'returned'])} />
          <FilterSelect label="Overdue" value={late} onChange={setLate} options={[{ value: 'yes', label: 'Overdue only' }]} />
          <input className="ctl !w-auto h-9" aria-label="Carrier" placeholder="Carrier…" value={carrier} onChange={(e) => setCarrier(e.target.value)} />
        </>} />
      {edit && <EditDialog open onClose={() => setEdit(null)} title={`Edit ${edit.shipment_number}`}
        initial={{ status: edit.status, tracking_number: edit.tracking_number ?? '', expected_delivery_date: edit.expected_delivery_date ?? '' }}
        fields={[{ name: 'status', label: 'Status', type: 'select', options: opts(['pending', 'in_transit', 'delayed', 'delivered', 'returned']) },
          { name: 'tracking_number', label: 'Tracking number', type: 'text', max: 60 }, { name: 'expected_delivery_date', label: 'Expected delivery', type: 'date' }]}
        onSave={async (v) => { await updateRow('shipments', edit.id, { status: v.status, tracking_number: v.tracking_number || null, expected_delivery_date: v.expected_delivery_date || null }); toast.success('Shipment updated.'); await qc.invalidateQueries(); }} />}
    </>
  );
}
