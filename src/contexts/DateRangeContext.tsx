import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { rangeFor, type DateRange } from '@/lib/dates';

const Ctx = createContext<{ range: DateRange; setRange: (r: DateRange) => void } | null>(null);

export function DateRangeProvider({ children }: { children: ReactNode }) {
  const [range, setRange] = useState<DateRange>(() => rangeFor('30d'));
  const value = useMemo(() => ({ range, setRange }), [range]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useDateRange = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDateRange outside provider');
  return c;
};
