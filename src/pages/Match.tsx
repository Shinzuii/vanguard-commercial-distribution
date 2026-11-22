import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, Section } from '@/components/ui';
import { supabase } from '@/lib/supabase';

const KEY = 'vcd-match-best';
const PAIRS = 8;

type Pair = { id: number; name: string; code: string };
type Card = { uid: number; pair: number; label: string; kind: 'name' | 'code' };

const FALLBACK: Pair[] = [
  ['Global Logistics Corp', 'VND-501'], ['TechSupply Direct', 'VND-502'], ['Premier Freight Services', 'VND-503'],
  ['Industrial Components Inc', 'VND-504'], ['Universal Office Wholesalers', 'VND-505'], ['Apex Electronics Supply', 'VND-506'],
  ['Metro Distribution Hub', 'VND-507'], ['National Hardware Depot', 'VND-508'], ['Elite IT Hardware Distributors', 'VND-509'],
].map(([name, code], id) => ({ id, name, code }));

const readBest = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
const shuffle = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

function deal(source: Pair[]): Card[] {
  const chosen = shuffle(source).slice(0, PAIRS);
  return shuffle(chosen.flatMap((p, n) => [
    { uid: n * 2, pair: p.id, label: p.name, kind: 'name' as const },
    { uid: n * 2 + 1, pair: p.id, label: p.code, kind: 'code' as const },
  ]));
}

/** Hidden easter egg: Vendor Memory Match. Match each vendor with its code. Vendors are read from vendor_dimension; best score stays in this browser. */
export default function Match() {
  const [vendors, setVendors] = useState<Pair[]>(FALLBACK);
  const [cards, setCards] = useState<Card[]>(() => deal(FALLBACK));
  const [open, setOpen] = useState<number[]>([]);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [best, setBest] = useState(readBest);
  const started = useRef(false);
  const lock = useRef(false);
  const won = done.size === PAIRS;

  useEffect(() => {
    supabase.from('vendor_dimension').select('vend_key,vendor_desc').then(({ data }) => {
      if (!data) return;
      const parsed = data.map((r) => {
        const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(String(r.vendor_desc));
        return m ? { id: Number(r.vend_key), name: m[1], code: m[2] } : null;
      }).filter((x): x is Pair => x !== null);
      if (parsed.length >= PAIRS) { setVendors(parsed); if (!started.current) setCards(deal(parsed)); }
    });
  }, []);

  useEffect(() => {
    if (!started.current || won) return;
    const iv = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [moves, won]);

  useEffect(() => {
    if (!won) return;
    if (!readBest() || moves < readBest()) { try { localStorage.setItem(KEY, String(moves)); } catch { /* ignore */ } setBest(moves); }
  }, [won, moves]);

  const reset = useCallback(() => {
    started.current = false; lock.current = false;
    setCards(deal(vendors)); setOpen([]); setDone(new Set()); setMoves(0); setSecs(0);
  }, [vendors]);

  const flip = (uid: number) => {
    if (lock.current || open.includes(uid)) return;
    const c = cards.find((x) => x.uid === uid)!;
    if (done.has(c.pair)) return;
    started.current = true;
    const next = [...open, uid];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next.map((u) => cards.find((x) => x.uid === u)!);
      if (a.pair === b.pair) { setDone((d) => new Set(d).add(a.pair)); setOpen([]); }
      else { lock.current = true; setTimeout(() => { setOpen([]); lock.current = false; }, 850); }
    }
  };

  return (
    <>
      <PageHeader title="Vendor Memory Match" description="You found the second hidden game. Flip two cards to match each vendor with its code." />
      <Section>
        <div className="max-w-md mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-3 tabular-nums">
            <span>Moves <strong>{moves}</strong></span>
            <span>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
            <span>Pairs {done.size}/{PAIRS}</span>
            <span className="text-muted">Best {best ? `${best} moves` : '-'}</span>
          </div>
          <div className="rounded-ctl border border-line bg-bg p-3 sm:p-4">
            <p className="text-center text-sm mb-3 min-h-[1.5rem]">{won ? <strong>Cleared in {moves} moves and {secs}s</strong> : 'Match each vendor name with its code'}</p>
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {cards.map((c) => {
                const face = open.includes(c.uid) || done.has(c.pair);
                return (
                  <button key={c.uid} type="button" onClick={() => flip(c.uid)} disabled={done.has(c.pair)}
                    aria-label={face ? c.label : 'Hidden card'}
                    className={`h-20 sm:h-24 rounded-ctl border px-1 text-[11px] sm:text-xs font-medium leading-tight select-none touch-manipulation transition-colors duration-200
                      ${done.has(c.pair) ? 'bg-primary-soft text-primary border-primary/40' : face ? 'bg-surface text-fg border-primary' : 'bg-primary text-on-primary border-primary hover:bg-primary-hover'}
                      ${c.kind === 'code' && face ? 'tabular-nums tracking-wide' : ''}`}>
                    {face ? c.label : '?'}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 text-center">
              <button type="button" onClick={reset} className="rounded-ctl bg-primary text-on-primary px-4 py-2 text-sm font-medium hover:bg-primary-hover">
                {won ? 'Play again' : 'New game'}
              </button>
            </div>
          </div>
          <p className="text-xs text-muted text-center mt-3">Fewer moves is better. Your best score is saved in this browser only.</p>
        </div>
      </Section>
    </>
  );
}
