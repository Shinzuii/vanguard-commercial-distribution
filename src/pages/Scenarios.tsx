import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { DataTable, type Column } from '@/components/DataTable';
import { EmptyState, ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { useTable, type TableSpec } from '@/hooks/useTable';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { int, money } from '@/lib/format';

interface Row { sales_id: number; month_year: string; month_name: string; account_desc: string; region_desc: string; vendor_desc: string; prod_grp_desc: string; prod_desc: string; net_sales: number; gross_sales: number; running_gross: number; rank_in_vendor: number }
interface Sum { label: string; transactions: number; net_sales: number; gross_sales: number; pct_of_total: number }

const SCENARIOS = [
  { id: 1, title: '1 · High-value product sales', text: 'Gross sales above 3,000, grouped by product group.', extra: null },
  { id: 2, title: '2 · Crestview Capital, Sept 2024', text: 'All transactions for the account “Crestview Capital” in 09-2024.', extra: null },
  { id: 3, title: '3 · North America – Central, Septembers', text: 'September sales in the North America – Central region (all years), with a running total of gross sales.', extra: 'running' },
  { id: 4, title: '4 · Pacific Rim Trade, Office Furniture', text: 'Office Furniture sold through vendor “Pacific Rim Trade”, ranked by gross sales within the vendor.', extra: 'rank' },
] as const;

export default function Scenarios() {
  const [id, setId] = useState<number>(1);
  const sc = SCENARIOS.find((s) => s.id === id)!;
  const sum = useQuery({ queryKey: ['rpc', 'bi_scenario_summary', id], queryFn: () => rpc<Sum[]>('bi_scenario_summary', { p_id: id }) });
  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_scenario_detail', rpc: { fn: 'bi_scenario_detail', args: { p_id: id } }, select: '*',
    searchCols: ['account_desc', 'prod_desc', 'prod_grp_desc', 'vendor_desc', 'region_desc'], idCol: 'sales_id',
    defaultSort: { col: 'gross_sales', asc: false }, tiebreak: 'sales_id',
  }), [id]);
  const table = useTable<Row>(spec, []);
  const cols: Column<Row>[] = [
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id, csv: (r) => r.sales_id },
    { key: 'm', header: 'Month', sort: 'month_year', cell: (r) => r.month_year, csv: (r) => r.month_year },
    { key: 'a', header: 'Account', sort: 'account_desc', cell: (r) => r.account_desc, csv: (r) => r.account_desc },
    { key: 'r', header: 'Region', sort: 'region_desc', cell: (r) => r.region_desc, csv: (r) => r.region_desc },
    { key: 'v', header: 'Vendor', sort: 'vendor_desc', cell: (r) => r.vendor_desc, csv: (r) => r.vendor_desc },
    { key: 'g', header: 'Group', sort: 'prod_grp_desc', cell: (r) => r.prod_grp_desc, csv: (r) => r.prod_grp_desc },
    { key: 'p', header: 'Product', sort: 'prod_desc', cell: (r) => r.prod_desc, csv: (r) => r.prod_desc },
    { key: 'n', header: 'Net sales', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales), csv: (r) => r.net_sales },
    { key: 'gs', header: 'Gross sales', sort: 'gross_sales', align: 'right', cell: (r) => money(r.gross_sales), csv: (r) => r.gross_sales },
    ...(sc.extra === 'running' ? [{ key: 'run', header: 'Running gross', sort: 'running_gross', align: 'right' as const, cell: (r: Row) => money(r.running_gross), csv: (r: Row) => r.running_gross }] : []),
    ...(sc.extra === 'rank' ? [{ key: 'rk', header: 'Rank in vendor', sort: 'rank_in_vendor', align: 'right' as const, cell: (r: Row) => r.rank_in_vendor, csv: (r: Row) => r.rank_in_vendor }] : []),
  ];

  return (
    <>
      <PageHeader title="Midterm scenarios" description="The four analytical queries from the CS Elective 1 midterm, run live against the star schema (same logic as sql/02_scenarios.sql)." />
      <div role="tablist" aria-label="Scenarios" className="flex flex-wrap gap-2 mb-4">
        {SCENARIOS.map((s) => (
          <button key={s.id} role="tab" aria-selected={s.id === id} onClick={() => setId(s.id)}
                  className={clsx('rounded-ctl border px-3 py-2 text-sm font-medium transition-colors', s.id === id ? 'bg-primary-soft text-primary border-primary/40' : 'bg-surface border-line text-muted hover:text-fg hover:border-primary/40')}>{s.title}</button>
        ))}
      </div>
      <Section title={sc.title} description={sc.text} className="mb-4">
        {sum.isLoading ? <Skeleton className="h-16 w-full" /> : sum.error ? <ErrorState message={friendlyError(sum.error)} onRetry={() => sum.refetch()} />
          : !sum.data?.length ? <EmptyState title="No matching rows" /> : (
          <div className="overflow-x-auto"><table className="w-full"><thead><tr>
            <th className="th">{id === 1 ? 'Product group' : id === 2 ? 'Account / month' : id === 3 ? 'Region' : 'Vendor'}</th><th className="th text-right">Transactions</th><th className="th text-right">Total net</th><th className="th text-right">Total gross</th>{id === 1 && <th className="th text-right">% of high-value gross</th>}
          </tr></thead><tbody className="divide-y divide-line">{sum.data.map((r) => (
            <tr key={r.label}><td className="td font-medium">{r.label}</td><td className="td text-right tabular-nums">{int(r.transactions)}</td><td className="td text-right tabular-nums">{money(r.net_sales)}</td><td className="td text-right tabular-nums">{money(r.gross_sales)}</td>{id === 1 && <td className="td text-right tabular-nums">{r.pct_of_total}%</td>}</tr>))}</tbody></table></div>)}
      </Section>
      <DataTable table={table} columns={cols} rowKey={(r) => String(r.sales_id)} exportName={`scenario-${id}`} searchPlaceholder="Search this result" emptyTitle="No matching rows" />
    </>
  );
}
