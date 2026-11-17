import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { CategoryBadge, Priority } from '@/components/Severity';
import { EmptyState, ErrorState, KeyValue, PageHeader, Section, Skeleton } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { money, moneyOrDash } from '@/lib/format';
import type { SaleRow } from '@/pages/Transactions';
import type { AnomalyRow } from '@/pages/Anomalies';

export default function RecordDetail() {
  const { id } = useParams();
  const sid = Number(id);
  const valid = Number.isInteger(sid) && sid > 0;
  const q = useQuery({
    queryKey: ['record', sid], enabled: valid,
    queryFn: async () => {
      const [r, a] = await Promise.all([
        supabase.rpc('bi_sales_detail', { p_from: 1, p_to: 9999 }).eq('sales_id', sid).limit(1),
        supabase.rpc('bi_anomalies', { p_from: 1, p_to: 9999 }).eq('sales_id', sid),
      ]);
      if (r.error) throw r.error; if (a.error) throw a.error;
      return { row: ((r.data ?? []) as SaleRow[])[0], flags: (a.data ?? []) as AnomalyRow[] };
    },
  });
  const crumbs = [{ label: 'Transactions', to: '/transactions' }, { label: `Sales ID ${id}` }];
  if (!valid) return <><PageHeader title="Record not found" crumbs={crumbs} /><EmptyState title="Invalid sales ID" /></>;
  if (q.isLoading) return <><PageHeader title={`Sales ID ${sid}`} crumbs={crumbs} /><Skeleton className="h-48 w-full" /></>;
  if (q.error) return <><PageHeader title={`Sales ID ${sid}`} crumbs={crumbs} /><ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} /></>;
  const { row, flags } = q.data!;
  if (!row) return <><PageHeader title="Record not found" crumbs={crumbs} /><EmptyState title={`No transaction with sales ID ${sid}`} /></>;

  const link = (to: string, text: string) => <Link className="text-primary hover:underline" to={to}>{text}</Link>;
  return (
    <>
      <PageHeader title={`Sales ID ${row.sales_id}`} description={`${row.month_name} ${row.month_year.slice(3)} · ${row.account_desc}`} crumbs={crumbs} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Section title="Record" className="lg:col-span-2">
          <KeyValue items={[
            { k: 'Account', v: link(`/accounts/${row.account_key}`, row.account_desc) },
            { k: 'Product', v: link(`/transactions?prod_key=${row.prod_key}`, row.prod_desc) },
            { k: 'Product group', v: link(`/transactions?prod_grp_desc=${encodeURIComponent(row.prod_grp_desc)}`, row.prod_grp_desc) },
            { k: 'Vendor', v: link(`/transactions?vend_key=${row.vend_key}`, row.vendor_desc) },
            { k: 'Region', v: link(`/transactions?region_key=${row.region_key}`, row.region_desc) },
            { k: 'Month', v: row.month_year },
            { k: 'Net sales', v: money(row.net_sales) }, { k: 'Gross sales', v: money(row.gross_sales) },
            { k: 'Discount (gross − net)', v: moneyOrDash(row.discount) },
            { k: 'Keys (time / product / region / account / vendor)', v: `${row.time_key} / ${row.prod_key} / ${row.region_key} / ${row.account_key} / ${row.vend_key}` },
          ]} />
        </Section>
        <Section title={`Why flagged (${flags.length})`}>
          {flags.length === 0 ? <p className="text-sm text-muted">No anomaly rule flags this record.</p> : (
            <ul className="space-y-4">{flags.map((f) => (
              <li key={f.rule_code} className="text-sm space-y-1.5">
                <div className="flex flex-wrap gap-1.5"><Priority severity={f.severity} /><CategoryBadge category={f.category} /></div>
                <p className="font-medium">{f.rule_label}</p><p className="text-muted">{f.explanation}</p>
              </li>))}</ul>)}
        </Section>
      </div>
    </>
  );
}
