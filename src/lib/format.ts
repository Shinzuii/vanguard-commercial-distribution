const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const num = new Intl.NumberFormat('en-US');

export const money = (v: number | string | null | undefined, whole = false) =>
  v == null || v === '' ? '—' : (whole ? usd0 : usd).format(Number(v));
export const moneyCompact = (v: number) => '$' + compact.format(v);
export const int = (v: number | string | null | undefined) => (v == null ? '—' : num.format(Number(v)));
export const compactNum = (v: number) => compact.format(v);
export const pct = (v: number | null | undefined, digits = 1) => (v == null ? '—' : `${v.toFixed(digits)}%`);

export const date = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '—';
export const dateTime = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const shortDate = (v: string) =>
  new Date(v + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export const label = (s: string | null | undefined) =>
  s ? s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';

/** Percentage change between two values; null when there is no usable baseline. */
export function change(cur: number, prev: number): number | null {
  if (!prev) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

/** Money, or an em dash when the amount is zero (e.g. no discount). */
export const moneyOrDash = (n: number, whole = false) => (n === 0 ? '—' : money(n, whole));
