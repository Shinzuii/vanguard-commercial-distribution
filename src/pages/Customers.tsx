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
import { date, int, money } from '@/lib/format';

interface Row { id: string; customer_code: string; company_name: string; contact_name: string | null; contact_email: string | null; phone: string | null; region: string; country: string; city: string | null; segment: string; credit_limit: number; is_active: boolean; order_count: number; revenue: number; last_order_date: string | null }
const spec: TableSpec = { from: 'v_customers_summary', select: '*', searchCols: ['customer_code', 'company_name', 'contact_name', 'contact_email', 'city'], defaultSort: { col: 'revenue', asc: false }, tiebreak: 'id' };
const REGIONS = ['North America East', 'North America West', 'Europe', 'Asia Pacific', 'Latin America', 'Middle East & Africa'];

export default function Customers() {
  const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [region, setRegion] = useState(''); const [seg, setSeg] = useState(''); const [act, setAct] = useState('');
  const [edit, setEdit] = useState<Row | null>(null);
  const filters: Filter[] = [{ col: 'region', op: 'eq', value: region }, { col: 'segment', op: 'eq', value: seg }, { col: 'is_active', op: 'eq', value: act === '' ? '' : act === 'yes' }];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'cd', header: 'Code', sort: 'customer_code', cell: (r) => r.customer_code, csv: (r) => r.customer_code },
    { key: 'n', header: 'Company', sort: 'company_name', cell: (r) => <span className="font-medium">{r.company_name}</span>, csv: (r) => r.company_name },
    { key: 'ct', header: 'Contact', cell: (r) => <>{r.contact_name}<div className="text-xs text-muted">{r.contact_email}</div></>, csv: (r) => r.contact_email },
    { key: 'rg', header: 'Region', sort: 'region', cell: (r) => <>{r.region}<div className="text-xs text-muted">{r.city}, {r.country}</div></>, csv: (r) => r.region },
    { key: 'sg', header: 'Segment', sort: 'segment', cell: (r) => <StatusBadge status={r.segment} />, csv: (r) => r.segment },
    { key: 'o', header: 'Orders', sort: 'order_count', align: 'right', cell: (r) => int(r.order_count), csv: (r) => r.order_count },
    { key: 'rv', header: 'Revenue', sort: 'revenue', align: 'right', cell: (r) => money(r.revenue), csv: (r) => r.revenue },
    { key: 'cl', header: 'Credit limit', sort: 'credit_limit', align: 'right', cell: (r) => money(r.credit_limit), csv: (r) => r.credit_limit },
    { key: 'lo', header: 'Last order', sort: 'last_order_date', cell: (r) => date(r.last_order_date), csv: (r) => r.last_order_date },
    { key: 'a', header: 'Status', sort: 'is_active', cell: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} />, csv: (r) => (r.is_active ? 'active' : 'inactive') },
    ...(isAdmin ? [{ key: 'act', header: '', cell: (r: Row) => <Button size="sm" onClick={() => setEdit(r)}>Edit</Button> } as Column<Row>] : []),
  ];
  return (
    <>
      <PageHeader title="Customers" description="Revenue counts booked orders only (confirmed, processing, shipped, delivered)." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="customers" searchPlaceholder="Search code, company, contact, city…"
        hasActiveFilters={!!(region || seg || act)} onClear={() => { setRegion(''); setSeg(''); setAct(''); }}
        filters={<>
          <FilterSelect label="Region" value={region} onChange={setRegion} options={REGIONS.map((r) => ({ value: r, label: r }))} />
          <FilterSelect label="Segment" value={seg} onChange={setSeg} options={opts(['enterprise', 'mid_market', 'small_business', 'retail'])} />
          <FilterSelect label="Status" value={act} onChange={setAct} options={[{ value: 'yes', label: 'Active' }, { value: 'no', label: 'Inactive' }]} />
        </>} />
      {edit && <EditDialog open onClose={() => setEdit(null)} title={`Edit ${edit.company_name}`}
        initial={{ company_name: edit.company_name, contact_name: edit.contact_name ?? '', contact_email: edit.contact_email ?? '', phone: edit.phone ?? '', credit_limit: edit.credit_limit, is_active: edit.is_active }}
        fields={[{ name: 'company_name', label: 'Company', type: 'text', required: true, max: 120 }, { name: 'contact_name', label: 'Contact name', type: 'text', max: 100 },
          { name: 'contact_email', label: 'Contact email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'text', max: 40 },
          { name: 'credit_limit', label: 'Credit limit', type: 'number', min: 0 }, { name: 'is_active', label: 'Active', type: 'checkbox' }]}
        onSave={async (v) => { await updateRow('customers', edit.id, { ...v, contact_email: v.contact_email || null }); toast.success('Customer updated.'); await qc.invalidateQueries(); }} />}
    </>
  );
}
