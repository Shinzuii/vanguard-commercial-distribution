import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, C, tooltipStyle } from '@/components/Panel';
import { ErrorState, PageHeader, Section, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { int, money, moneyCompact } from '@/lib/format';

interface Cmp { grp: string; base_txns: number; base_net: number; base_gross: number; final_txns: number; final_net: number; final_gross: number; base_rank: number | null; final_rank: number; base_share: number; final_share: number }
interface Mon { time_key: number; month_year: string; base_txns: number; base_gross: number; final_txns: number; final_gross: number }

const SCEN = [
  { id: 1, name: 'Scenario 1 — Gross sales > $3,000', rule: 'Lines with gross sales above $3,000, by product group.' },
  { id: 2, name: 'Scenario 2 — Crestview Capital, Sep 2024', rule: 'All lines for Crestview Capital in 09-2024, by product group.' },
  { id: 3, name: 'Scenario 3 — North America Central, September', rule: 'September sales in North America Central, by product group.' },
  { id: 4, name: 'Scenario 4 — Pacific Rim Trade, Office Furniture', rule: 'Pacific Rim Trade vendor, Office Furniture lines, by product group.' },
];
const CUTOFF = 1000;

export default function FinalCompare() {
  const [id, setId] = useState(1);
  const s = SCEN[id - 1];
  const t0 = performance.now();
  const q = useQuery({ queryKey: ['rpc', 'bi_scenario_compare', id], queryFn: async () => { const a = performance.now(); const d = await rpc<Cmp[]>('bi_scenario_compare', { p_id: id, p_cutoff: CUTOFF }); return { d, ms: Math.round(performance.now() - a) }; } });
  const m = useQuery({ queryKey: ['rpc', 'bi_scenario_monthly', id], queryFn: () => rpc<Mon[]>('bi_scenario_monthly', { p_id: id, p_cutoff: CUTOFF }) });
  void t0;
  const rows = (q.data?.d ?? []).slice().sort((a, b) => b.final_gross - a.final_gross);
  const bT = rows.reduce((x, r) => x + r.base_txns, 0), fT = rows.reduce((x, r) => x + r.final_txns, 0);
  const bG = rows.reduce((x, r) => x + r.base_gross, 0), fG = rows.reduce((x, r) => x + r.final_gross, 0);
  const moved = rows.filter((r) => r.base_rank != null && r.base_rank !== r.final_rank);
  const top = rows[0];
  const shifts = rows.map((r) => ({ g: r.grp, d: r.final_share - r.base_share })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));

  return (
    <>
      <PageHeader title="Midterm vs Final" description={`Same four scenario queries, run on the midterm-size sample (first ${int(CUTOFF)} rows by sales_id) and on the full warehouse.`} />
      <div role="tablist" aria-label="Scenario" className="flex gap-2 overflow-x-auto pb-2">
        {SCEN.map((x) => <button key={x.id} role="tab" aria-selected={x.id === id} onClick={() => setId(x.id)} className={`shrink-0 rounded-full border px-3 h-8 text-sm ${x.id === id ? 'bg-primary text-on-primary border-primary' : 'border-line bg-surface'}`}>Scenario {x.id}</button>)}
      </div>
      <p className="text-sm text-muted mb-3"><b className="text-fg">{s.name}.</b> {s.rule}</p>
      {q.error ? <ErrorState message={friendlyError(q.error)} onRetry={() => q.refetch()} /> : q.isLoading ? <Skeleton className="h-64 w-full" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {[['Matching lines · midterm', int(bT)], ['Matching lines · final', int(fT)], ['Gross · midterm', moneyCompact(bG)], ['Gross · final', moneyCompact(fG)]].map(([k, v]) => <div key={k} className="rounded-lg border border-line bg-surface p-3"><div className="text-xs text-muted">{k}</div><div className="text-lg font-semibold tabular-nums">{v}</div></div>)}
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Section title="Gross sales by product group" description="Midterm sample vs full warehouse">
              <div style={{ height: 300 }} className="overflow-x-clip" role="img" aria-label="Side-by-side gross sales per product group, midterm vs final">
                <ResponsiveContainer><BarChart data={rows} margin={{ left: 0, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="grp" {...AXIS} interval={0} tickFormatter={(v: string) => (v.length > 9 ? v.slice(0, 8) + '…' : v)} /><YAxis {...AXIS} tickFormatter={(v) => moneyCompact(v)} width={56} />
                  <Tooltip {...tooltipStyle} formatter={(v: number) => money(v, true)} /><Legend />
                  <Bar dataKey="base_gross" name="Midterm (1,000 rows)" fill={C(2)} radius={[3, 3, 0, 0]} /><Bar dataKey="final_gross" name="Final (all rows)" fill={C(1)} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
              </div>
            </Section>
            <Section title="Monthly gross trend" description="Rows matching the scenario, by month">
              <div style={{ height: 300 }} className="overflow-x-clip" role="img" aria-label="Monthly gross, midterm vs final">
                <ResponsiveContainer><LineChart data={[...(m.data ?? [])].sort((a, b) => a.time_key - b.time_key)} margin={{ left: 0, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month_year" {...AXIS} interval="preserveStartEnd" /><YAxis {...AXIS} tickFormatter={(v) => moneyCompact(v)} width={56} />
                  <Tooltip {...tooltipStyle} formatter={(v: number) => money(v, true)} /><Legend />
                  <Line type="monotone" dataKey="base_gross" name="Midterm" stroke={C(2)} dot={false} strokeWidth={2} /><Line type="monotone" dataKey="final_gross" name="Final" stroke={C(1)} dot={false} strokeWidth={2} /></LineChart></ResponsiveContainer>
              </div>
            </Section>
          </div>
          <Section title="Figures" className="mt-4">
            <div className="overflow-x-auto"><table className="w-full"><thead className="bg-alt"><tr>
              {['Product group', 'Lines (mid)', 'Lines (final)', 'Gross (mid)', 'Gross (final)', 'Share mid', 'Share final', 'Rank mid → final'].map((h, i) => <th key={h} className={`th ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.grp}><td className="td">{r.grp}</td><td className="td text-right tabular-nums">{int(r.base_txns)}</td><td className="td text-right tabular-nums">{int(r.final_txns)}</td>
                <td className="td text-right tabular-nums">{money(r.base_gross, true)}</td><td className="td text-right tabular-nums">{money(r.final_gross, true)}</td>
                <td className="td text-right tabular-nums">{r.base_share.toFixed(1)}%</td><td className="td text-right tabular-nums">{r.final_share.toFixed(1)}%</td>
                <td className="td text-right tabular-nums">{r.base_rank ?? '—'} → {r.final_rank}</td></tr>)}</tbody></table></div>
          </Section>
          <Section title="Why the results changed" className="mt-4">
            <ul className="list-disc pl-5 space-y-1.5 text-sm">
              <li><b>Volume:</b> matching lines grew from {int(bT)} to {int(fT)} ({bT ? `×${(fT / bT).toFixed(1)}` : 'from none'}) because the final warehouse holds 16× more sales lines than the 1,000-row midterm sample, while the filter rule stayed identical. Totals therefore scale up; this is expected, not a change in business behaviour.</li>
              <li><b>Mix:</b> {top ? <>{top.grp} is the largest group in the final run ({top.final_share.toFixed(1)}% of gross{top.base_rank != null ? `, rank ${top.base_rank} in the sample` : ', absent from the sample'}).</> : 'No rows match.'} {shifts[0] && <>The biggest share movement is {shifts[0].g} ({shifts[0].d >= 0 ? '+' : ''}{shifts[0].d.toFixed(1)} pts).</>}</li>
              <li><b>Ranking:</b> {moved.length ? `${moved.length} group(s) changed rank (${moved.map((r) => `${r.grp} ${r.base_rank}→${r.final_rank}`).join(', ')}). Small samples let a few large lines decide the order; more rows average this out.` : 'The ranking of groups did not change, so the midterm conclusion holds at full scale.'}</li>
              <li><b>Small-sample noise:</b> narrow scenarios (one account, one vendor) match only a handful of sample lines, so their shares are unstable until more rows are included.</li>
              <li><b>Performance:</b> the comparison query returned in about {q.data?.ms ?? '—'} ms from the browser on the full {int(16000)} rows.</li>
            </ul>
            <p className="text-xs text-muted mt-3">Method note: the original midterm snapshot is not stored in the database, so the midterm column is the 1,000 rows with sales_id ≤ 1,000 (they span all 36 months and every account, product, region and vendor). No rows were inserted.</p>
          </Section>
        </>)}
    </>
  );
}
