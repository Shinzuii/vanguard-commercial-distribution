import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { Badge, ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { int, money } from '@/lib/format';

interface Metric { metric: string; value: number }
interface Grp { prod_grp_desc: string; n: number; mean_net: number; sd_net: number; median_net: number; flagged: number; flag_rate_pct: number }
interface Flag { sales_id: number; month_year: string; prod_grp_desc: string; prod_desc: string; account_desc: string; net_sales: number; gross_sales: number; z_net: number; mad_z: number; disc_z: number; flag_z: boolean; flag_iqr: boolean; flag_mad: boolean; flag_disc: boolean; methods: number }

export default function Mining() {
  const nav = useNavigate();
  const mq = useQuery({ queryKey: ['rpc', 'bi_mining_metrics'], queryFn: () => rpc<Metric[]>('bi_mining_metrics') });
  const gq = useQuery({ queryKey: ['rpc', 'bi_mining_groups'], queryFn: () => rpc<Grp[]>('bi_mining_groups') });
  const fq = useQuery({ queryKey: ['rpc', 'bi_mining_flags'], queryFn: () => rpc<Flag[]>('bi_mining_flags') });
  const M: Record<string, number> = Object.fromEntries((mq.data ?? []).map((m) => [m.metric, Number(m.value)]));
  const flags = (fq.data ?? []).slice().sort((a, b) => b.methods - a.methods || Math.abs(b.z_net) - Math.abs(a.z_net));
  const err = mq.error || gq.error || fq.error;
  const rate = (n: number) => (M.total_rows ? ((100 * n) / M.total_rows).toFixed(2) : '—') + '%';
  const sens = [2, 3, 4, 5].map((t) => ({ t: `|z| > ${t}`, n: M[`sens_z_${t}`] ?? 0 }));
  const det = [['Z-score (|z| > 3)', M.flagged_zscore], ['IQR fence (3×IQR)', M.flagged_iqr], ['Modified z / MAD (> 3.5)', M.flagged_mad], ['Discount-rate z (> 3)', M.flagged_discount]].map(([k, v]) => ({ k: k as string, v: (v as number) ?? 0 }));

  return (
    <>
      <PageHeader title="Data mining — anomaly detection" description="Unsupervised outlier detection over all sales lines. Four detectors score every row; agreement between detectors raises confidence." />
      {err ? <ErrorState message={friendlyError(err)} onRetry={() => { mq.refetch(); gq.refetch(); fq.refetch(); }} /> : mq.isLoading ? <Skeleton className="h-64 w-full" /> : (
        <>
          <Section title="Technique and features">
            <ul className="list-disc pl-5 space-y-1 text-sm">
              <li><b>Technique:</b> statistical anomaly detection (no labels exist, so unsupervised).</li>
              <li><b>Features:</b> net sales compared with its product group (z-score, IQR fence, robust modified z using the median/MAD) and the discount rate (gross − net) / gross compared with the whole warehouse.</li>
              <li><b>Why per product group:</b> a $2,000 line is normal for one group and extreme for another, so each group gets its own baseline.</li>
              <li><b>Consensus:</b> a line flagged by 2 or more detectors is treated as high confidence; one detector alone is a lead to review.</li>
            </ul>
          </Section>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-4">
            {[['Rows scored', int(M.total_rows)], ['Flagged by any detector', `${int(M.flagged_any)} (${rate(M.flagged_any)})`], ['Consensus (2+ detectors)', `${int(M.consensus_2plus)} (${rate(M.consensus_2plus)})`], ['Known errors caught', `${int(M.known_errors_caught)} of ${int(M.known_errors)}`]].map(([k, v]) => <div key={k} className="rounded-lg border border-line bg-surface p-3"><div className="text-xs text-muted">{k}</div><div className="text-lg font-semibold tabular-nums">{v}</div></div>)}
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Section title="Rows flagged per detector">
              <div style={{ height: 220 }} className="overflow-x-clip" role="img" aria-label="Flag count per detector">
                <ResponsiveContainer><BarChart data={det} layout="vertical" margin={{ left: 8, right: 24 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" {...AXIS} /><YAxis type="category" dataKey="k" {...AXIS} width={150} interval={0} />
                  <Tooltip {...tooltipStyle} /><Bar dataKey="v" name="Rows flagged" fill={C(1)} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
              </div>
            </Section>
            <Section title="Threshold sensitivity" description="Rows flagged as the z cut-off tightens">
              <div style={{ height: 220 }} className="overflow-x-clip" role="img" aria-label="Rows flagged at different z thresholds">
                <ResponsiveContainer><BarChart data={sens} margin={{ left: 0, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="t" {...AXIS} /><YAxis {...AXIS} />
                  <Tooltip {...tooltipStyle} /><Bar dataKey="n" name="Rows flagged" fill={C(3)} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
              </div>
            </Section>
          </div>
          <Section title="Evaluation" className="mt-4">
            <div className="overflow-x-auto"><table className="w-full"><thead className="bg-alt"><tr><th className="th">Metric</th><th className="th text-right">Value</th><th className="th">Reading</th></tr></thead><tbody className="divide-y divide-line">
              {[
                ['Flag rate (any detector)', rate(M.flagged_any), 'Under 0.5% of rows, a reviewable queue rather than noise.'],
                ['Recall on known data errors', `${int(M.known_errors_caught)} / ${int(M.known_errors)}`, 'Rows where net sales exceed gross sales are confirmed errors; all were caught.'],
                ['Agreement IQR vs MAD (Jaccard)', String(M.jaccard_iqr_mad ?? '—'), 'Both robust detectors flag the same rows.'],
                ['Agreement z-score vs IQR (Jaccard)', String(M.jaccard_z_iqr ?? '—'), 'Plain z-score flags many more rows because extreme values inflate the standard deviation.'],
                ['Stability: baseline vs rest flag rate', `${M.drift_base_rate_pct ?? '—'}% vs ${M.drift_rest_rate_pct ?? '—'}%`, 'Thresholds learned from the 1,000-row sample were applied to all rows; the rate stays tiny, so the rules generalise.'],
              ].map(([a, b, c]) => <tr key={a}><td className="td">{a}</td><td className="td text-right tabular-nums">{b}</td><td className="td text-muted">{c}</td></tr>)}</tbody></table></div>
            <p className="text-xs text-muted mt-2">There are no ground-truth labels for fraud or error, so precision cannot be measured. Agreement, stability and recall on the known rule violations are used instead.</p>
          </Section>
          <Section title="Flag rate by product group" className="mt-4">
            {gq.isLoading ? <Skeleton className="h-40 w-full" /> : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-alt"><tr>{['Group', 'Rows', 'Mean net', 'Std dev', 'Median', 'Flagged', 'Rate'].map((h, i) => <th key={h} className={`th ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{(gq.data ?? []).slice().sort((a, b) => b.flagged - a.flagged).map((g) => <tr key={g.prod_grp_desc}><td className="td">{g.prod_grp_desc}</td><td className="td text-right tabular-nums">{int(g.n)}</td><td className="td text-right tabular-nums">{money(g.mean_net)}</td><td className="td text-right tabular-nums">{money(g.sd_net)}</td><td className="td text-right tabular-nums">{money(g.median_net)}</td><td className="td text-right tabular-nums">{int(g.flagged)}</td><td className="td text-right tabular-nums">{g.flag_rate_pct}%</td></tr>)}</tbody></table></div>}
          </Section>
          <Section title="Flagged lines" description="Highest agreement first. Tap a row to open the record." className="mt-4">
            {fq.isLoading ? <Skeleton className="h-40 w-full" /> : <div className="overflow-auto max-h-96"><table className="w-full"><thead className="bg-alt sticky top-0"><tr>{['Sales ID', 'Product', 'Account', 'Net', 'Gross', 'z', 'Detectors'].map((h, i) => <th key={h} className={`th ${i > 2 && i < 6 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{flags.slice(0, 100).map((f) => <tr key={f.sales_id} className="cursor-pointer hover:bg-alt" onClick={() => nav(`/records/${f.sales_id}`)}><td className="td">{f.sales_id}</td><td className="td">{f.prod_desc}</td><td className="td">{f.account_desc}</td><td className="td text-right tabular-nums">{money(f.net_sales)}</td><td className="td text-right tabular-nums">{money(f.gross_sales)}</td><td className="td text-right tabular-nums">{f.z_net}</td>
                <td className="td"><Badge tone={f.methods >= 2 ? 'danger' : 'neutral'}>{f.methods} of 4</Badge></td></tr>)}</tbody></table></div>}
          </Section>
          <Section title="Recommendations" className="mt-4">
            <ol className="list-decimal pl-5 space-y-1.5 text-sm">
              <li>Review the {int(M.consensus_2plus)} consensus-flagged lines first; they are extreme under both robust and classical methods.</li>
              <li>Correct or document the {int(M.known_errors)} lines where net sales exceed gross sales (negative discount) at the source system.</li>
              <li>Use the robust detectors (IQR / MAD) for routine monitoring; the plain z-score over-flags ({int(M.flagged_zscore)} rows) because outliers inflate the standard deviation.</li>
              <li>Re-run after each data load; thresholds are recalculated from current data, so new product groups are covered automatically.</li>
            </ol>
          </Section>
        </>)}
    </>
  );
}
