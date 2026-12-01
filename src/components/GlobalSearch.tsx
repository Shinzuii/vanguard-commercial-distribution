import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { cleanTerm } from '@/hooks/useTable';
import { useDebounced } from '@/hooks/useDebounced';
import { useIsPhone } from '@/hooks/useIsPhone';

interface Hit { kind: string; id: string; label: string; sub?: string; to: string }

async function search(term: string): Promise<Hit[]> {
  const t = cleanTerm(term);
  const like = `%${t}%`;
  const [acc, prod, vend, reg, sale] = await Promise.all([
    supabase.from('account_dimension').select('account_key,account_desc').ilike('account_desc', like).limit(4),
    supabase.from('product_dimension').select('prod_key,prod_desc,prod_grp_desc').or(`prod_desc.ilike.${like},prod_grp_desc.ilike.${like}`).limit(4),
    supabase.from('vendor_dimension').select('vend_key,vendor_desc').ilike('vendor_desc', like).limit(4),
    supabase.from('region_dimension').select('region_key,region_desc').ilike('region_desc', like).limit(4),
    /^\d{1,9}$/.test(t) ? supabase.from('sales_fact').select('sales_id,net_sales,gross_sales').eq('sales_id', Number(t)).limit(1) : Promise.resolve({ data: [], error: null }),
  ]);
  const err = [acc, prod, vend, reg, sale].find((r) => r.error)?.error;
  if (err) throw err;
  return [
    ...(sale.data ?? []).map((r: any) => ({ kind: 'Transaction', id: `s${r.sales_id}`, label: `Sales ID ${r.sales_id}`, sub: `Net ${r.net_sales} · Gross ${r.gross_sales}`, to: `/records/${r.sales_id}` })),
    ...(acc.data ?? []).map((r: any) => ({ kind: 'Account', id: `a${r.account_key}`, label: r.account_desc, to: `/accounts/${r.account_key}` })),
    ...(prod.data ?? []).map((r: any) => ({ kind: 'Product', id: `p${r.prod_key}`, label: r.prod_desc, sub: r.prod_grp_desc, to: `/transactions?prod_key=${r.prod_key}` })),
    ...(vend.data ?? []).map((r: any) => ({ kind: 'Vendor', id: `v${r.vend_key}`, label: r.vendor_desc, to: `/transactions?vend_key=${r.vend_key}` })),
    ...(reg.data ?? []).map((r: any) => ({ kind: 'Region', id: `r${r.region_key}`, label: r.region_desc, to: `/transactions?region_key=${r.region_key}` })),
  ];
}

export function GlobalSearch() {
  const phone = useIsPhone();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const d = useDebounced(q.trim(), 300);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const { data = [], isFetching, error } = useQuery({ queryKey: ['global-search', d], enabled: d.length >= 2, queryFn: () => search(d) });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => setIdx(0), [d]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); input.current?.focus(); }
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);

  const go = (h: Hit) => { setOpen(false); setQ(''); nav(h.to); };
  const show = open && d.length >= 2;
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted" aria-hidden />
      <input ref={input} className="ctl pl-8 pr-9" type="search" role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls="gs-list"
             aria-activedescendant={show && data[idx] ? `gs-opt-${idx}` : undefined}
             aria-label="Search accounts, products, vendors, regions or a sales ID"
             placeholder={phone ? 'Search…' : 'Search accounts, products, vendors, sales ID…'} value={q}
             onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
             onKeyDown={(e) => {
               if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, data.length - 1)); }
               else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
               else if (e.key === 'Enter' && data[idx]) go(data[idx]);
               else if (e.key === 'Escape') setOpen(false);
             }} />
      {!phone && <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-alt px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted sm:block" aria-hidden>/</kbd>}
      {show && (
        <div id="gs-list" role="listbox" className="absolute z-40 mt-1 w-full card bg-elevated shadow-pop max-h-96 overflow-y-auto">
          {isFetching && data.length === 0 && <p className="p-3 text-sm text-muted">Searching…</p>}
          {error && <p className="p-3 text-sm text-danger">Search failed. Try again.</p>}
          {!isFetching && !error && data.length === 0 && <p className="p-3 text-sm text-muted">No matches for “{d}”.</p>}
          {data.map((h, i) => (
            <button key={h.id} id={`gs-opt-${i}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => go(h)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 text-sm ${i === idx ? 'bg-primary-soft' : ''}`}>
              <span className="min-w-0"><span className="font-medium block truncate">{h.label}</span>{h.sub && <span className="text-xs text-muted block truncate">{h.sub}</span>}</span>
              <span className="text-xs text-muted shrink-0">{h.kind}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
