import { useState } from 'react';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { Badge, PageHeader, StatusBadge } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { dateTime, money } from '@/lib/format';
import { Copy } from 'lucide-react';

interface Row { id: string; reference: string; order_number: string; customer_name: string; type: string; amount: number; method: string; status: string; attempt_number: number; failure_reason: string | null; created_at: string; reference_count: number }
const spec: TableSpec = { from: 'v_transactions_list', select: '*', searchCols: ['reference', 'order_number', 'customer_name'], defaultSort: { col: 'created_at', asc: false }, tiebreak: 'id' };

export default function Transactions() {
  const [type, setType] = useState(''); const [status, setStatus] = useState(''); const [method, setMethod] = useState(''); const [dup, setDup] = useState('');
  const filters: Filter[] = [{ col: 'type', op: 'eq', value: type }, { col: 'status', op: 'eq', value: status }, { col: 'method', op: 'eq', value: method }, { col: 'reference_count', op: 'gt', value: dup ? 1 : '' }];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'r', header: 'Reference', sort: 'reference', csv: (r) => r.reference,
      cell: (r) => <span className="font-medium">{r.reference}{r.reference_count > 1 && <> <Badge tone="warning" icon={<Copy className="h-3 w-3" aria-hidden />}>Duplicate ×{r.reference_count}</Badge></>}</span> },
    { key: 'o', header: 'Order', sort: 'order_number', cell: (r) => r.order_number, csv: (r) => r.order_number },
    { key: 'c', header: 'Customer', sort: 'customer_name', cell: (r) => r.customer_name, csv: (r) => r.customer_name },
    { key: 't', header: 'Type', sort: 'type', cell: (r) => <StatusBadge status={r.type} />, csv: (r) => r.type },
    { key: 'm', header: 'Method', sort: 'method', cell: (r) => r.method.replace('_', ' '), csv: (r) => r.method },
    { key: 's', header: 'Status', sort: 'status', cell: (r) => <><StatusBadge status={r.status} />{r.failure_reason && <div className="text-xs text-muted mt-0.5">{r.failure_reason}</div>}</>, csv: (r) => r.status },
    { key: 'at', header: 'Attempt', align: 'right', cell: (r) => r.attempt_number, csv: (r) => r.attempt_number },
    { key: 'a', header: 'Amount', sort: 'amount', align: 'right', cell: (r) => money(r.amount), csv: (r) => r.amount },
    { key: 'd', header: 'Created', sort: 'created_at', cell: (r) => dateTime(r.created_at), csv: (r) => r.created_at },
  ];
  return (
    <>
      <PageHeader title="Transactions" description="Payments and refunds. References shared by more than one transaction are flagged as duplicates." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="transactions" searchPlaceholder="Search reference, order, customer…"
        hasActiveFilters={!!(type || status || method || dup)} onClear={() => { setType(''); setStatus(''); setMethod(''); setDup(''); }}
        filters={<>
          <FilterSelect label="Type" value={type} onChange={setType} options={opts(['payment', 'refund'])} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={opts(['pending', 'completed', 'failed'])} />
          <FilterSelect label="Method" value={method} onChange={setMethod} options={opts(['credit_card', 'bank_transfer', 'ach', 'wire', 'check', 'cash'])} />
          <FilterSelect label="Duplicates" value={dup} onChange={setDup} options={[{ value: 'yes', label: 'Duplicate refs only' }]} />
        </>} />
    </>
  );
}
