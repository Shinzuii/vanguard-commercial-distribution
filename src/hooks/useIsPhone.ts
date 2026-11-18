import { useEffect, useState } from 'react';

/** True below Tailwind's `sm` breakpoint (640px). Used where CSS alone cannot change a chart's size. */
export function useIsPhone() {
  const q = '(max-width: 639px)';
  const [v, setV] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const m = window.matchMedia(q);
    const h = () => setV(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  return v;
}
