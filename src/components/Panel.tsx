import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, Section, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { useIsPhone } from '@/hooks/useIsPhone';

export const C = (n: number) => `rgb(var(--chart-${n}))`;
export const AXIS = { stroke: 'rgb(var(--muted))', fontSize: 11 } as const;
export const tooltipStyle = {
  contentStyle: { background: 'rgb(var(--elevated))', border: '1px solid rgb(var(--line))', borderRadius: 10, color: 'rgb(var(--fg))', fontSize: 11, fontFamily: 'var(--font-mono)', boxShadow: 'var(--shadow-pop)' },
  labelStyle: { color: 'rgb(var(--muted))', fontWeight: 500, textTransform: 'uppercase' as const, letterSpacing: '0.06em', fontSize: 10 }, itemStyle: { color: 'rgb(var(--fg))' },
  cursor: { fill: 'rgb(var(--primary) / 0.07)' },
} as const;

/** Loads a read-only SQL function and wraps the chart in loading / error / empty states. */
export function ChartPanel<T>({ title, description, fn, args, children, height = 260, summary, actions, caption }: {
  title: string; description?: string; fn: string; args: Record<string, unknown>;
  children: (d: T) => ReactNode; height?: number; summary?: (d: T) => string; actions?: ReactNode; caption?: (d: T) => ReactNode;
}) {
  const phone = useIsPhone();
  const h = phone ? Math.min(height, 230) : height;
  const q = useQuery({ queryKey: ['rpc', fn, args], queryFn: () => rpc<T>(fn, args) });
  const empty = Array.isArray(q.data) && q.data.length === 0;
  return (
    <Section title={title} description={description} actions={actions}>
      <div style={{ height: h }} className="w-full overflow-x-clip">
        {q.isLoading ? <Skeleton className="h-full w-full" />
          : q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} />
          : !q.data || empty ? <EmptyState title="No data for this period" hint="Try a wider date range." />
          : <div className="h-full w-full" role="img" aria-label={`${title}. ${summary?.(q.data) ?? ''}`}>{children(q.data)}</div>}
      </div>
      {caption && q.data && !empty && !q.error && <div className="mt-3 border-t border-line pt-3 text-xs leading-5 text-muted">{caption(q.data)}</div>}
    </Section>
  );
}
