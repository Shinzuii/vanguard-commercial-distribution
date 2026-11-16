export type Preset = 'today' | '7d' | '30d' | '90d' | 'year' | 'custom';
export interface DateRange { from: string; to: string; preset: Preset }

export const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export function rangeFor(preset: Exclude<Preset, 'custom'>, now = new Date()): DateRange {
  const today = iso(now);
  switch (preset) {
    case 'today': return { from: today, to: today, preset };
    case '7d': return { from: iso(addDays(now, -6)), to: today, preset };
    case '30d': return { from: iso(addDays(now, -29)), to: today, preset };
    case '90d': return { from: iso(addDays(now, -89)), to: today, preset };
    case 'year': return { from: `${now.getUTCFullYear()}-01-01`, to: today, preset };
  }
}

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: '7d', label: 'Last 7 days' }, { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' }, { id: 'year', label: 'This year' }, { id: 'custom', label: 'Custom range' },
];

export const daysIn = (r: { from: string; to: string }) =>
  Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;

/** Bucket size that keeps trend charts readable for the selected period. */
export function bucketFor(r: { from: string; to: string }): 'day' | 'week' | 'month' {
  const n = daysIn(r);
  return n <= 45 ? 'day' : n <= 200 ? 'week' : 'month';
}

export const rangeLabel = (r: DateRange) =>
  r.from === r.to ? r.from : `${r.from} → ${r.to}`;
