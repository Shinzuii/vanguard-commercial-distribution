import { CalendarRange } from 'lucide-react';
import { monthLabel, useDateRange, type Range } from '@/contexts/DateRangeContext';
import { Select } from '@/components/ui';

export function DateRangePicker() {
  const { range, setRange } = useDateRange();
  return <MonthRange value={range} onChange={setRange} />;
}

/** Month-range selector with presets; used for the global filter and for the Compare page. */
export function MonthRange({ value: range, onChange: setRange, name = 'Period' }: { value: Range; onChange: (r: Range) => void; name?: string }) {
  const { months } = useDateRange();
  if (!months.length) return null;
  const first = months[0].time_key, last = months[months.length - 1].time_key;
  const years = [...new Set(months.map((m) => m.month_year.slice(3)))];
  const yearRange = (y: string) => {
    const ks = months.filter((m) => m.month_year.endsWith(y)).map((m) => m.time_key);
    return { from: Math.min(...ks), to: Math.max(...ks) };
  };
  const presets: { id: string; label: string; r: { from: number; to: number } }[] = [
    { id: 'all', label: 'All time', r: { from: first, to: last } },
    { id: 'l12', label: 'Last 12 months', r: { from: Math.max(first, last - 11), to: last } },
    { id: 'l6', label: 'Last 6 months', r: { from: Math.max(first, last - 5), to: last } },
    { id: 'l3', label: 'Last 3 months', r: { from: Math.max(first, last - 2), to: last } },
    ...years.map((y) => ({ id: y, label: y, r: yearRange(y) })),
  ];
  const current = presets.find((p) => p.r.from === range.from && p.r.to === range.to)?.id ?? 'custom';
  return (
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto" role="group" aria-label={`${name} filter`}>
      <CalendarRange className="h-4 w-4 text-muted hidden sm:block" aria-hidden />
      <Select aria-label={`${name} preset`} className="col-span-2 sm:col-span-1 sm:!w-auto h-10 sm:h-9" value={current}
              onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); if (p) setRange(p.r); }}>
        {current === 'custom' && <option value="custom">Custom</option>}
        {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </Select>
      <Select aria-label={`${name} from month`} className="sm:!w-auto h-10 sm:h-9" value={range.from}
              onChange={(e) => { const f = Number(e.target.value); setRange({ from: f, to: Math.max(f, range.to) }); }}>
        {months.map((m) => <option key={m.time_key} value={m.time_key}>{monthLabel(m)}</option>)}
      </Select>
      <span className="text-muted text-sm hidden sm:inline">to</span>
      <Select aria-label={`${name} to month`} className="sm:!w-auto h-10 sm:h-9" value={range.to}
              onChange={(e) => { const t = Number(e.target.value); setRange({ from: Math.min(range.from, t), to: t }); }}>
        {months.filter((m) => m.time_key >= range.from).map((m) => <option key={m.time_key} value={m.time_key}>{monthLabel(m)}</option>)}
      </Select>
    </div>
  );
}
