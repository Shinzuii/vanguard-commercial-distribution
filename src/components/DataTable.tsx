import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { download, toCsv, type CsvColumn } from '@/lib/csv';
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
  /** leave out of the card layout on phones (keeps cards short) */
  hideOnPhone?: boolean;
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
  /** active-filter chips shown under the toolbar */
  chips?: { label: string; onRemove: () => void }[];
}

const PAGE_SIZES = [10, 25, 50, 100];

export function DataTable<T>({ table, columns, rowKey, onRowClick, searchPlaceholder = 'Search…', filters, hasActiveFilters, onClear, exportName, emptyTitle, emptyHint, toolbarExtra, chips }: Props<T>) {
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
        <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
          <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted" aria-hidden />
          <input className="ctl pl-8" type="search" aria-label="Search table" placeholder={searchPlaceholder}
                 value={table.search} onChange={(e) => table.setSearch(e.target.value)} />
        </div>
        {filters && <div className="grid grid-cols-2 gap-2 w-full sm:contents">{filters}</div>}
        {active && onClear && (
          <Button variant="ghost" size="sm" onClick={() => { table.setSearch(''); onClear(); }}><X className="h-3.5 w-3.5" aria-hidden />Clear filters</Button>
        )}
        <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap items-center gap-2">
          {toolbarExtra}
          {exportName && (
            <Button size="sm" onClick={doExport} loading={exporting} disabled={count === 0}><Download className="h-4 w-4" aria-hidden />Export CSV</Button>
          )}
        </div>
      </div>

      {chips && chips.length > 0 && (
        <ul className="px-3 py-2 flex flex-wrap gap-2 border-b border-line" aria-label="Active filters">
          {chips.map((c) => (
            <li key={c.label}><button onClick={c.onRemove} aria-label={`Remove filter ${c.label}`}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary-soft text-primary text-xs font-medium pl-2.5 pr-1.5 py-1 hover:border-primary">{c.label}<X className="h-3 w-3" aria-hidden /></button></li>
          ))}
        </ul>
      )}

      {/* Phones: one card per row */}
      <ul className={clsx('sm:hidden divide-y divide-line transition-opacity', table.isFetching && !table.isLoading && 'opacity-70')}>
        {table.isLoading && Array.from({ length: 4 }).map((_, i) => <li key={i} className="p-3"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-full mt-2" /></li>)}
        {!table.isLoading && rows.map((r) => (
          <li key={rowKey(r)} className={clsx('p-3 text-sm', onRowClick && 'cursor-pointer active:bg-primary-soft')} onClick={() => onRowClick?.(r)}
              tabIndex={onRowClick ? 0 : undefined} onKeyDown={(e) => { if (onRowClick && e.key === 'Enter') onRowClick(r); }}>
            <div className="font-medium"><span className="text-[11px] uppercase tracking-wide text-muted font-normal mr-1.5">{columns[0].header}</span>{columns[0].cell(r)}</div>
            <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
              {columns.slice(1).filter((c) => !c.hideOnPhone).map((c) => (<div key={c.key} className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted">{c.header}</dt><dd className="break-words">{c.cell(r)}</dd></div>))}
            </dl>
          </li>
        ))}
      </ul>

      <div className={clsx('hidden sm:block overflow-auto max-h-[70vh] transition-opacity', table.isFetching && !table.isLoading && 'opacity-70')}>
        <table className="w-full min-w-[640px]">
          <thead className="bg-alt border-b border-line sticky top-0 z-10">
            <tr>
              {columns.map((c, ci) => {
                const sorted = c.sort && sort.col === c.sort;
                return (
                  <th key={c.key} scope="col" className={clsx('th', c.align === 'right' && 'text-right', ci === 0 && 'sticky left-0 z-10 bg-alt')}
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
                  className={clsx('hover:bg-primary-soft/60 focus-visible:bg-primary-soft transition-colors', onRowClick && 'cursor-pointer')}
                  onClick={() => onRowClick?.(r)}
                  onKeyDown={(e) => { if (onRowClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(r); } }}
                  tabIndex={onRowClick ? 0 : undefined}>
                {columns.map((c, ci) => <td key={c.key} className={clsx('td', c.align === 'right' && 'text-right tabular-nums', ci === 0 && 'sticky left-0 bg-surface', c.className)}>{c.cell(r)}</td>)}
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
