import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';

/** time_dimension row. The date filter works on whole months, using time_key (1 = earliest month). */
export interface Month { time_key: number; month_year: string; month_name: string }
export interface Range { from: number; to: number }

export const monthLabel = (m: Month | undefined) => (m ? `${m.month_name.slice(0, 3)} ${m.month_year.slice(3)}` : '—');

interface Ctx {
  months: Month[]; ready: boolean; range: Range; setRange: (r: Range) => void;
  /** equally long period immediately before `range`, or null when the data does not go back that far */
  prev: Range | null; label: (r: Range) => string;
}
const C = createContext<Ctx | null>(null);

export function DateRangeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const q = useQuery({
    queryKey: ['months'], enabled: !!session, staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('time_dimension').select('time_key,month_year,month_name').order('time_key');
      if (error) throw error;
      return (data ?? []) as Month[];
    },
  });
  const months = useMemo(() => q.data ?? [], [q.data]);
  const [range, setRange] = useState<Range>({ from: 1, to: 1 });
  const [init, setInit] = useState(false);
  useEffect(() => {
    if (months.length && !init) { setRange({ from: months[0].time_key, to: months[months.length - 1].time_key }); setInit(true); }
  }, [months, init]);

  const value = useMemo<Ctx>(() => {
    const min = months[0]?.time_key ?? 1;
    const len = range.to - range.from + 1;
    const prev = range.from - len >= min ? { from: range.from - len, to: range.from - 1 } : null;
    const byKey = new Map(months.map((m) => [m.time_key, m]));
    return {
      months, ready: init, range, setRange, prev,
      label: (r) => (r.from === r.to ? monthLabel(byKey.get(r.from)) : `${monthLabel(byKey.get(r.from))} – ${monthLabel(byKey.get(r.to))}`),
    };
  }, [months, range, init]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export const useDateRange = () => {
  const c = useContext(C);
  if (!c) throw new Error('useDateRange outside provider');
  return c;
};
