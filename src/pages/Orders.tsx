import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { PageHeader, StatusBadge } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { date, money } from '@/lib/format';

interface Row { id: string; order_number: string; status: string; order_date: string; customer_name: string; customer_region: string; total_amount: number; paid_amount: number; payment_status: string; shipment_status: string | null; item_count: number }
const spec: TableSpec = { from: 'v_orders_list', select: '*', searchCols: ['order_number', 'customer_name'], defaultSort: { col: 'order_date', asc: false }, tiebreak: 'id' };

export default function Orders() {
  const nav = useNavigate();
  const [status, setStatus] = useState(''); const [pay, setPay] = useState(''); const [ship, setShip] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const filters: Filter[] = [
    { col: 'status', op: 'eq', value: status }, { col: 'payment_status', op: 'eq', value: pay }, { col: 'shipment_status', op: 'eq', value: ship },
    { col: 'order_date', op: 'gte', value: from ? `${from}T00:00:00Z` : '' }, { col: 'order_date', op: 'lte', value: to ? `${to}T23:59:59Z` : '' },
  ];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'n', header: 'Order', sort: 'order_number', cell: (r) => <span className="font-medium text-primary">{r.order_number}</span>, csv: (r) => r.order_number },
    { key: 'c', header: 'Customer', sort: 'customer_name', cell: (r) => r.customer_name, csv: (r) => r.customer_name },
    { key: 'rg', header: 'Region', sort: 'customer_region', cell: (r) => r.customer_region, csv: (r) => r.customer_region },
    { key: 'd', header: 'Date', sort: 'order_date', cell: (r) => date(r.order_date), csv: (r) => r.order_date },
    { key: 's', header: 'Status', sort: 'status', cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: 'p', header: 'Payment', sort: 'payment_status', cell: (r) => <StatusBadge status={r.payment_status} />, csv: (r) => r.payment_status },
    { key: 'sh', header: 'Shipment', sort: 'shipment_status', cell: (r) => <StatusBadge status={r.shipment_status} />, csv: (r) => r.shipment_status },
    { key: 't', header: 'Total', sort: 'total_amount', align: 'right', cell: (r) => money(r.total_amount), csv: (r) => r.total_amount },
    { key: 'pd', header: 'Paid', sort: 'paid_amount', align: 'right', cell: (r) => money(r.paid_amount), csv: (r) => r.paid_amount },
  ];
  const clear = () => { setStatus(''); setPay(''); setShip(''); setFrom(''); setTo(''); };
  return (
    <>
      <PageHeader title="Orders" description="Search, filter and open any order. Payment status is derived from completed transactions." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} onRowClick={(r) => nav(`/orders/${r.id}`)} exportName="orders"
        searchPlaceholder="Search order number or customer…" hasActiveFilters={!!(status || pay || ship || from || to)} onClear={clear}
        filters={<>
          <FilterSelect label="Status" value={status} onChange={setStatus} options={opts(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'])} />
          <FilterSelect label="Payment" value={pay} onChange={setPay} options={opts(['unpaid', 'partial', 'paid', 'overpaid', 'not_applicable'])} />
          <FilterSelect label="Shipment" value={ship} onChange={setShip} options={opts(['pending', 'in_transit', 'delayed', 'delivered', 'returned'])} />
          <input type="date" aria-label="From date" className="ctl !w-auto h-9" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label="To date" className="ctl !w-auto h-9" value={to} onChange={(e) => setTo(e.target.value)} />
        </>} />
    </>
  );
}
