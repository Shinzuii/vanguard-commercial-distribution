import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, Section, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/mutations';
import { friendlyError } from '@/lib/errors';

export const C = (n: number) => `rgb(var(--chart-${n}))`;
export const AXIS = { stroke: 'rgb(var(--muted))', fontSize: 11 } as const;
export const GRID = 'rgb(var(--grid))';
export const tooltipStyle = {
  contentStyle: { background: 'rgb(var(--elevated))', border: '1px solid rgb(var(--line))', borderRadius: 8, color: 'rgb(var(--fg))', fontSize: 12 },
  labelStyle: { color: 'rgb(var(--fg))', fontWeight: 600 }, itemStyle: { color: 'rgb(var(--fg))' },
  cursor: { fill: 'rgb(var(--primary) / 0.08)' },
} as const;

/** Fetches a dashboard RPC and renders loading / error / empty states around the chart. */
export function ChartCard<T>({ title, description, fn, args, isEmpty, children, height = 260, summary }: {
  title: string; description?: string; fn: string; args?: Record<string, unknown>;
  isEmpty?: (d: T) => boolean; children: (d: T) => ReactNode; height?: number; summary?: (d: T) => string;
}) {
  const q = useQuery({ queryKey: ['chart', fn, args], queryFn: () => rpc<T>(fn, args) });
  return (
    <Section title={title} description={description}>
      <div style={{ height }} className="w-full">
        {q.isLoading ? <Skeleton className="h-full w-full" />
          : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
          : !q.data || (Array.isArray(q.data) && q.data.length === 0) || isEmpty?.(q.data) ? <EmptyState title="No data for this period" hint="Try a wider date range." />
          : <div className="h-full w-full" role="img" aria-label={`${title}. ${summary?.(q.data) ?? ''}`}>{children(q.data)}</div>}
      </div>
    </Section>
  );
}
