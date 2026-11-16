import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { rpc } from '@/lib/mutations';
import { useDebounced } from '@/hooks/useDebounced';

interface Hit { entity_type: string; entity_id: string; label: string; sublabel: string | null }
const ROUTES: Record<string, (id: string) => string> = {
  order: (id) => `/orders/${id}`, product: () => '/products', customer: () => '/customers',
  supplier: () => '/suppliers', transaction: () => '/transactions', shipment: () => '/shipments', anomaly: (id) => `/anomalies/${id}`,
};
const TITLES: Record<string, string> = { order: 'Orders', product: 'Products', customer: 'Customers', supplier: 'Suppliers', transaction: 'Transactions', shipment: 'Shipments', anomaly: 'Anomalies' };

export function GlobalSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const d = useDebounced(q.trim(), 300);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const { data = [], isFetching, error } = useQuery({
    queryKey: ['global-search', d], enabled: d.length >= 2,
    queryFn: () => rpc<Hit[]>('global_search', { p_query: d, p_limit: 5 }),
  });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => setIdx(0), [d]);

  const go = (h: Hit) => { setOpen(false); setQ(''); nav(ROUTES[h.entity_type]?.(h.entity_id) ?? '/'); };
  const show = open && d.length >= 2;

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted" aria-hidden />
      <input className="ctl pl-8" type="search" role="combobox" aria-expanded={show} aria-controls="gs-list" aria-label="Search orders, products, customers, shipments, anomalies"
             placeholder="Search everything…" value={q}
             onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
             onKeyDown={(e) => {
               if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, data.length - 1)); }
               else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
               else if (e.key === 'Enter' && data[idx]) go(data[idx]);
               else if (e.key === 'Escape') setOpen(false);
             }} />
      {show && (
        <div id="gs-list" role="listbox" className="absolute z-40 mt-1 w-full card bg-elevated shadow-pop max-h-96 overflow-y-auto">
          {isFetching && data.length === 0 && <p className="p-3 text-sm text-muted">Searching…</p>}
          {error && <p className="p-3 text-sm text-danger">Search failed. Try again.</p>}
          {!isFetching && !error && data.length === 0 && <p className="p-3 text-sm text-muted">No matches for “{d}”.</p>}
          {data.map((h, i) => (
            <button key={h.entity_type + h.entity_id} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => go(h)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 text-sm ${i === idx ? 'bg-primary-soft' : ''}`}>
              <span className="min-w-0"><span className="font-medium block truncate">{h.label}</span><span className="text-xs text-muted block truncate">{h.sublabel}</span></span>
              <span className="text-xs text-muted shrink-0">{TITLES[h.entity_type] ?? h.entity_type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
