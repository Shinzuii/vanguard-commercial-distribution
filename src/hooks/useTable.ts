import { useCallback, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useDebounced } from '@/hooks/useDebounced';

export type FilterOp = 'eq' | 'neq' | 'gte' | 'lte' | 'lt' | 'gt' | 'in' | 'is' | 'ilike';
export interface Filter { col: string; op: FilterOp; value: unknown }
export interface TableSpec {
  /** table or view name */
  from: string;
  select: string;
  searchCols?: string[];
  /** integer column that is also matched when the search text is all digits (e.g. sales_id) */
  idCol?: string;
  /** read from a read-only SQL function instead of a table */
  rpc?: { fn: string; args: Record<string, unknown> };
  defaultSort: { col: string; asc: boolean };
  /** secondary sort so pagination is stable */
  tiebreak?: string;
}

/** Strip characters that have meaning in PostgREST filter grammar; the remainder is matched literally with ilike. */
export const cleanTerm = (s: string) => s.replace(/[,()*%\\"':]/g, ' ').trim().slice(0, 80);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyQuery(q: any, spec: TableSpec, search: string, filters: Filter[]) {
  const term = cleanTerm(search);
  if (term && spec.searchCols?.length) {
    const parts = spec.searchCols.map((c) => `${c}.ilike.%${term}%`);
    if (spec.idCol && /^\d{1,9}$/.test(term)) parts.push(`${spec.idCol}.eq.${term}`);
    q = q.or(parts.join(','));
  }
  for (const f of filters) {
    if (f.value === '' || f.value == null) continue;
    if (f.op === 'in') q = q.in(f.col, f.value as unknown[]);
    else if (f.op === 'ilike') q = q.ilike(f.col, `%${cleanTerm(String(f.value))}%`);
    else q = q[f.op](f.col, f.value);
  }
  return q;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function base(spec: TableSpec, count: boolean): any {
  const opt = count ? { count: 'exact' as const } : undefined;
  return spec.rpc
    ? supabase.rpc(spec.rpc.fn, spec.rpc.args, opt).select(spec.select)
    : supabase.from(spec.from).select(spec.select, opt);
}

export function useTable<T>(spec: TableSpec, filters: Filter[] = [], initialPageSize = 25) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(spec.defaultSort);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const debounced = useDebounced(search, 300);
  const filterKey = JSON.stringify(filters);

  const query = useQuery({
    queryKey: ['table', spec.from, spec.select, spec.rpc, debounced, filterKey, sort, page, pageSize],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      let q = base(spec, true);
      q = applyQuery(q, spec, debounced, filters);
      q = q.order(sort.col, { ascending: sort.asc });
      if (spec.tiebreak && spec.tiebreak !== sort.col) q = q.order(spec.tiebreak, { ascending: true });
      q = q.range(page * pageSize, page * pageSize + pageSize - 1).abortSignal(signal);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: (data ?? []) as unknown as T[], count: count ?? 0 };
    },
  });

  const resetPage = useCallback(() => setPage(0), []);
  const toggleSort = useCallback((col: string) => {
    setSort((s) => (s.col === col ? { col, asc: !s.asc } : { col, asc: true }));
    setPage(0);
  }, []);

  /** Fetches every row matching the CURRENT search + filters + sort (capped) for CSV export. */
  const fetchAll = useCallback(async (cap = 20000): Promise<T[]> => {
    const out: T[] = [];
    for (let from = 0; from < cap; from += 1000) {
      let q = base(spec, false);
      q = applyQuery(q, spec, debounced, filters);
      q = q.order(sort.col, { ascending: sort.asc });
      if (spec.tiebreak && spec.tiebreak !== sort.col) q = q.order(spec.tiebreak, { ascending: true });
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      out.push(...((data ?? []) as unknown as T[]));
      if (!data || data.length < 1000) break;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec.from, spec.select, spec.rpc, debounced, filterKey, sort]);

  return useMemo(() => ({
    rows: query.data?.rows ?? [], count: query.data?.count ?? 0,
    isLoading: query.isLoading, isFetching: query.isFetching, error: query.error, refetch: query.refetch,
    search, setSearch: (s: string) => { setSearch(s); setPage(0); },
    sort, toggleSort, page, setPage, pageSize, setPageSize: (n: number) => { setPageSize(n); setPage(0); },
    resetPage, fetchAll,
  }), [query.data, query.isLoading, query.isFetching, query.error, query.refetch, search, sort, toggleSort, page, pageSize, resetPage, fetchAll]);
}
export type TableState<T> = ReturnType<typeof useTable<T>>;
