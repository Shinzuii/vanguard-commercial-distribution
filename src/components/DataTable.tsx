import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { download, toCsv, type CsvColumn } from '@/lib/csv';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { friendlyError } from '@/lib/errors';
import type { TableState } from '@/hooks/useTable';

export interface Column<T> {
  key: string;
  header: string;
  /** database column to sort on (omit for non-sortable) */
  sort?: string;
  cell: (row: T) => ReactNode;
  csv?: (row: T) => string | number | null | undefined;
  align?: 'right';
  className?: string;
}

interface Props<T> {
  table: TableState<T>;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  hasActiveFilters?: boolean;
  onClear?: () => void;
  exportName?: string;
  emptyTitle?: string;
  emptyHint?: string;
  toolbarExtra?: ReactNode;
}

const PAGE_SIZES = [10, 25, 50, 100];

export function DataTable<T>({ table, columns, rowKey, onRowClick, searchPlaceholder = 'Search…', filters, hasActiveFilters, onClear, exportName, emptyTitle, emptyHint, toolbarExtra }: Props<T>) {
  const { canExport } = useAuth();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const { rows, count, page, pageSize, sort } = table;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const from = count === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(count, (page + 1) * pageSize);
  const active = hasActiveFilters || table.search.length > 0;

  async function doExport() {
    setExporting(true);
    try {
      const all = await table.fetchAll();
      const cols: CsvColumn<T>[] = columns.filter((c) => c.csv).map((c) => ({ header: c.header, value: c.csv! }));
      download(`${exportName ?? 'export'}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(all, cols));
      toast.success(`Exported ${all.length.toLocaleString()} rows matching the current filters.`);
    } catch (e) { toast.error(friendlyError(e)); } finally { setExporting(false); }
  }

  return (
    <div className="card overflow-hidden">
      <div className="p-3 flex flex-wrap items-center gap-2 border-b border-line">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted" aria-hidden />
          <input className="ctl pl-8" type="search" aria-label="Search table" placeholder={searchPlaceholder}
                 value={table.search} onChange={(e) => table.setSearch(e.target.value)} />
        </div>
        {filters}
        {active && onClear && (
          <Button variant="ghost" size="sm" onClick={() => { table.setSearch(''); onClear(); }}><X className="h-3.5 w-3.5" aria-hidden />Clear filters</Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {toolbarExtra}
          {canExport && exportName && (
            <Button size="sm" onClick={doExport} loading={exporting} disabled={count === 0}><Download className="h-4 w-4" aria-hidden />Export CSV</Button>
          )}
        </div>
      </div>

      <div className={clsx('overflow-x-auto transition-opacity', table.isFetching && !table.isLoading && 'opacity-70')}>
        <table className="w-full min-w-[640px]">
          <thead className="bg-bg/60 border-b border-line">
            <tr>
              {columns.map((c) => {
                const sorted = c.sort && sort.col === c.sort;
                return (
                  <th key={c.key} scope="col" className={clsx('th', c.align === 'right' && 'text-right')}
                      aria-sort={sorted ? (sort.asc ? 'ascending' : 'descending') : undefined}>
                    {c.sort ? (
                      <button className={clsx('inline-flex items-center gap-1 uppercase tracking-wide hover:text-fg', c.align === 'right' && 'flex-row-reverse')} onClick={() => table.toggleSort(c.sort!)}>
                        {c.header}
                        {sorted ? (sort.asc ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />) : <span className="w-3" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {table.isLoading && Array.from({ length: 8 }).map((_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className="td"><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}</tr>
            ))}
            {!table.isLoading && rows.map((r) => (
              <tr key={rowKey(r)}
                  className={clsx('hover:bg-primary-soft/60 transition-colors', onRowClick && 'cursor-pointer')}
                  onClick={() => onRowClick?.(r)}
                  onKeyDown={(e) => { if (onRowClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(r); } }}
                  tabIndex={onRowClick ? 0 : undefined}>
                {columns.map((c) => <td key={c.key} className={clsx('td', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {table.error && !table.isLoading && <ErrorState message={friendlyError(table.error)} onRetry={() => table.refetch()} />}
      {!table.error && !table.isLoading && rows.length === 0 && (
        <EmptyState title={emptyTitle ?? 'No results'} hint={active ? 'No records match your search or filters.' : emptyHint}
                    action={active && onClear ? <Button onClick={() => { table.setSearch(''); onClear(); }}>Clear filters</Button> : undefined} />
      )}

      <div className="p-3 flex flex-wrap items-center justify-between gap-3 border-t border-line text-sm text-muted">
        <span aria-live="polite">{count === 0 ? 'No records' : `${from.toLocaleString()}–${to.toLocaleString()} of ${count.toLocaleString()}`}</span>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2">Rows
            <select className="ctl !w-auto h-8" value={pageSize} onChange={(e) => table.setPageSize(Number(e.target.value))} aria-label="Rows per page">
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="secondary" aria-label="Previous page" disabled={page === 0} onClick={() => table.setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="px-2 tabular-nums">Page {page + 1} / {pages}</span>
            <Button size="sm" variant="secondary" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => table.setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}
