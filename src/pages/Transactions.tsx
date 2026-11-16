import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRangePicker } from '@/components/DateRangePicker';
import { FilterSelect, useDimOptions } from '@/components/DimFilters';
import { PageHeader } from '@/components/ui';
import { useDateRange } from '@/contexts/DateRangeContext';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { money } from '@/lib/format';

export interface SaleRow {
  sales_id: number; time_key: number; month_year: string; month_name: string; prod_key: number; prod_grp_desc: string; prod_desc: string;
  region_key: number; region_desc: string; account_key: number; account_desc: string; vend_key: number; vendor_desc: string;
  net_sales: number; gross_sales: number; discount: number;
}

const PARAMS = ['account_key', 'vend_key', 'region_key', 'prod_key', 'prod_grp_desc'] as const;

export default function Transactions() {
  const { range } = useDateRange();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const opts = useDimOptions();
  const o = opts.data;
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

  const filters = useMemo<Filter[]>(() => PARAMS.map((k) => ({ col: k, op: 'eq' as const, value: sp.get(k) ?? '' })), [sp]);
  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_sales_detail', rpc: { fn: 'bi_sales_detail', args: { p_from: range.from, p_to: range.to } },
    select: '*', searchCols: ['account_desc', 'prod_desc', 'prod_grp_desc', 'vendor_desc', 'region_desc'], idCol: 'sales_id',
    defaultSort: { col: 'sales_id', asc: true },
  }), [range.from, range.to]);
  const table = useTable<SaleRow>(spec, filters);
  const active = PARAMS.some((k) => sp.get(k));

  const cols: Column<SaleRow>[] = [
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id, csv: (r) => r.sales_id },
    { key: 'm', header: 'Month', sort: 'time_key', cell: (r) => `${r.month_name.slice(0, 3)} ${r.month_year.slice(3)}`, csv: (r) => r.month_year },
    { key: 'a', header: 'Account', sort: 'account_desc', cell: (r) => r.account_desc, csv: (r) => r.account_desc },
    { key: 'g', header: 'Product group', sort: 'prod_grp_desc', cell: (r) => r.prod_grp_desc, csv: (r) => r.prod_grp_desc },
    { key: 'p', header: 'Product', sort: 'prod_desc', cell: (r) => r.prod_desc, csv: (r) => r.prod_desc },
    { key: 'r', header: 'Region', sort: 'region_desc', cell: (r) => r.region_desc, csv: (r) => r.region_desc },
    { key: 'v', header: 'Vendor', sort: 'vendor_desc', cell: (r) => r.vendor_desc, csv: (r) => r.vendor_desc },
    { key: 'n', header: 'Net sales', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales), csv: (r) => r.net_sales },
    { key: 'gs', header: 'Gross sales', sort: 'gross_sales', align: 'right', cell: (r) => money(r.gross_sales), csv: (r) => r.gross_sales },
  ];

  return (
    <>
      <PageHeader title="Transactions" description="Every sales line in sales_fact, joined to its dimensions. Click a row for the full record." actions={<DateRangePicker />} />
      <DataTable table={table} columns={cols} rowKey={(r) => String(r.sales_id)} onRowClick={(r) => nav(`/records/${r.sales_id}`)}
        searchPlaceholder="Search account, product, vendor, region or sales ID" exportName="transactions"
        hasActiveFilters={active} onClear={() => setSp({}, { replace: true })}
        emptyTitle="No transactions" emptyHint="There are no sales lines in this period."
        filters={<>
          <FilterSelect label="Group" value={sp.get('prod_grp_desc') ?? ''} onChange={(v) => set('prod_grp_desc', v)} options={o?.groups ?? []} />
          <FilterSelect label="Region" value={sp.get('region_key') ?? ''} onChange={(v) => set('region_key', v)} options={o?.regions ?? []} />
          <FilterSelect label="Account" value={sp.get('account_key') ?? ''} onChange={(v) => set('account_key', v)} options={o?.accounts ?? []} />
          <FilterSelect label="Vendor" value={sp.get('vend_key') ?? ''} onChange={(v) => set('vend_key', v)} options={o?.vendors ?? []} />
          {sp.get('prod_key') && <FilterSelect label="Product" value={sp.get('prod_key') ?? ''} onChange={(v) => set('prod_key', v)} options={o?.products ?? []} />}
        </>} />
    </>
  );
}
