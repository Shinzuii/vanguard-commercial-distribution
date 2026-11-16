import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { useNavigate } from 'react-router-dom';
import { DataTable, type Column } from '@/components/DataTable';
import { PageHeader } from '@/components/ui';
import { useTable, type TableSpec } from '@/hooks/useTable';

type R = Record<string, string | number>;
const DIMS: { id: string; label: string; table: string; key: string; cols: { k: string; h: string }[] }[] = [
  { id: 'account', label: 'Accounts', table: 'account_dimension', key: 'account_key', cols: [{ k: 'account_key', h: 'Account key' }, { k: 'account_desc', h: 'Account' }] },
  { id: 'product', label: 'Products', table: 'product_dimension', key: 'prod_key', cols: [{ k: 'prod_key', h: 'Product key' }, { k: 'prod_grp_key', h: 'Group key' }, { k: 'prod_grp_desc', h: 'Product group' }, { k: 'prod_desc', h: 'Product' }] },
  { id: 'vendor', label: 'Vendors', table: 'vendor_dimension', key: 'vend_key', cols: [{ k: 'vend_key', h: 'Vendor key' }, { k: 'vendor_desc', h: 'Vendor' }] },
  { id: 'region', label: 'Regions', table: 'region_dimension', key: 'region_key', cols: [{ k: 'region_key', h: 'Region key' }, { k: 'region_desc', h: 'Region' }] },
  { id: 'time', label: 'Months', table: 'time_dimension', key: 'time_key', cols: [{ k: 'time_key', h: 'Time key' }, { k: 'month_year', h: 'Month-year' }, { k: 'month_name', h: 'Month name' }] },
];

/** One instance per tab (keyed), so sort column and page reset when switching tables. */
function DimTable({ d }: { d: (typeof DIMS)[number] }) {
  const spec = useMemo<TableSpec>(() => ({
    from: d.table, select: d.cols.map((c) => c.k).join(','),
    searchCols: d.cols.filter((c) => /desc|month_year|month_name/.test(c.k)).map((c) => c.k), idCol: d.key,
    defaultSort: { col: d.key, asc: true },
  }), [d]);
  const table = useTable<R>(spec, []);
  const nav = useNavigate();
  const cols: Column<R>[] = d.cols.map((c) => ({ key: c.k, header: c.h, sort: c.k, cell: (r) => r[c.k], csv: (r) => r[c.k] }));
  return <DataTable table={table} columns={cols} rowKey={(r) => String(r[d.key])} onRowClick={d.id === 'account' ? (r) => nav(`/accounts/${r.account_key}`) : undefined} exportName={d.table} searchPlaceholder={`Search ${d.label.toLowerCase()}`} />;
}

export default function Dimensions() {
  const [id, setId] = useState('account');
  const d = DIMS.find((x) => x.id === id)!;
  return (
    <>
      <PageHeader title="Dimension tables" description="The five dimension tables of the star schema, read directly from the database." />
      <div role="tablist" aria-label="Dimension tables" className="flex flex-wrap gap-2 mb-4">
        {DIMS.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === id} onClick={() => setId(x.id)}
                  className={clsx('rounded-ctl border px-3 py-2 text-sm font-medium transition-colors', x.id === id ? 'bg-primary-soft text-primary border-primary/40' : 'bg-surface border-line text-muted hover:text-fg hover:border-primary/40')}>{x.label}</button>
        ))}
      </div>
      <DimTable key={id} d={d} />
    </>
  );
}
