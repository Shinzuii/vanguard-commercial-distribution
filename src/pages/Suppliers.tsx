import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { EditDialog } from '@/components/EditDialog';
import { Button, PageHeader, StatusBadge } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { updateRow } from '@/lib/mutations';
import { int, money } from '@/lib/format';

interface Row { id: string; supplier_code: string; name: string; contact_name: string | null; contact_email: string | null; phone: string | null; country: string; city: string | null; status: string; lead_time_days: number; product_count: number; stock_units: number; stock_value: number; low_stock_count: number }
const spec: TableSpec = { from: 'v_suppliers_summary', select: '*', searchCols: ['supplier_code', 'name', 'contact_name', 'country', 'city'], defaultSort: { col: 'name', asc: true }, tiebreak: 'id' };

export default function Suppliers() {
  const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [status, setStatus] = useState(''); const [edit, setEdit] = useState<Row | null>(null);
  const filters: Filter[] = [{ col: 'status', op: 'eq', value: status }];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'c', header: 'Code', sort: 'supplier_code', cell: (r) => r.supplier_code, csv: (r) => r.supplier_code },
    { key: 'n', header: 'Supplier', sort: 'name', cell: (r) => <span className="font-medium">{r.name}</span>, csv: (r) => r.name },
    { key: 'ct', header: 'Contact', cell: (r) => <>{r.contact_name}<div className="text-xs text-muted">{r.contact_email}</div></>, csv: (r) => r.contact_email },
    { key: 'l', header: 'Location', sort: 'country', cell: (r) => `${r.city ?? ''}, ${r.country}`, csv: (r) => `${r.city ?? ''}, ${r.country}` },
    { key: 's', header: 'Status', sort: 'status', cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
    { key: 'lt', header: 'Lead time', sort: 'lead_time_days', align: 'right', cell: (r) => `${r.lead_time_days} d`, csv: (r) => r.lead_time_days },
    { key: 'pc', header: 'Products', sort: 'product_count', align: 'right', cell: (r) => int(r.product_count), csv: (r) => r.product_count },
    { key: 'ls', header: 'Low stock', sort: 'low_stock_count', align: 'right', cell: (r) => int(r.low_stock_count), csv: (r) => r.low_stock_count },
    { key: 'sv', header: 'Stock value', sort: 'stock_value', align: 'right', cell: (r) => money(r.stock_value), csv: (r) => r.stock_value },
    ...(isAdmin ? [{ key: 'act', header: '', cell: (r: Row) => <Button size="sm" onClick={() => setEdit(r)}>Edit</Button> } as Column<Row>] : []),
  ];
  return (
    <>
      <PageHeader title="Suppliers" description="Supplier status, lead times and the value of stock supplied." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="suppliers" searchPlaceholder="Search code, name, contact, location…"
        hasActiveFilters={!!status} onClear={() => setStatus('')}
        filters={<FilterSelect label="Status" value={status} onChange={setStatus} options={opts(['active', 'on_hold', 'inactive'])} />} />
      {edit && <EditDialog open onClose={() => setEdit(null)} title={`Edit ${edit.name}`}
        initial={{ name: edit.name, contact_name: edit.contact_name ?? '', contact_email: edit.contact_email ?? '', phone: edit.phone ?? '', status: edit.status, lead_time_days: edit.lead_time_days }}
        fields={[{ name: 'name', label: 'Name', type: 'text', required: true, max: 120 }, { name: 'contact_name', label: 'Contact name', type: 'text', max: 100 },
          { name: 'contact_email', label: 'Contact email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'text', max: 40 },
          { name: 'status', label: 'Status', type: 'select', options: opts(['active', 'on_hold', 'inactive']) },
          { name: 'lead_time_days', label: 'Lead time (days)', type: 'number', integer: true, min: 0, max: 365 }]}
        onSave={async (v) => { await updateRow('suppliers', edit.id, { ...v, contact_email: v.contact_email || null }); toast.success('Supplier updated.'); await qc.invalidateQueries(); }} />}
    </>
  );
}
