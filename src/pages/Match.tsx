import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Building2, Globe2, Package, Percent, ShieldAlert, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { PageHeader, Section } from '@/components/ui';

const KEY = 'vcd-match-best';
const PEEK_MS = 2500;

const SYMBOLS: { id: number; label: string; Icon: LucideIcon }[] = [
  { id: 0, label: 'Shipping', Icon: Truck },
  { id: 1, label: 'Stock', Icon: Package },
  { id: 2, label: 'Sales', Icon: BarChart3 },
  { id: 3, label: 'Revenue', Icon: Wallet },
  { id: 4, label: 'Accounts', Icon: Building2 },
  { id: 5, label: 'Regions', Icon: Globe2 },
  { id: 6, label: 'Anomalies', Icon: ShieldAlert },
  { id: 7, label: 'Discounts', Icon: Percent },
];
const PAIRS = SYMBOLS.length;

type Card = { uid: number; sym: number };

const readBest = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
const shuffle = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const deal = (): Card[] => shuffle(SYMBOLS.flatMap((s) => [{ uid: s.id * 2, sym: s.id }, { uid: s.id * 2 + 1, sym: s.id }]));

/** Hidden easter egg: classic Memory Match with dashboard-themed icons. Best score stays in this browser. */
export default function Match() {
  const [cards, setCards] = useState<Card[]>(deal);
  const [open, setOpen] = useState<number[]>([]);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [best, setBest] = useState(readBest);
  const [peek, setPeek] = useState(true);
  const started = useRef(false);
  const lock = useRef(false);
  const won = done.size === PAIRS;

  // Show every card for a moment at the start of each game so the player can look first.
  useEffect(() => {
    if (!peek) return;
    const t = setTimeout(() => setPeek(false), PEEK_MS);
    return () => clearTimeout(t);
  }, [peek]);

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
    setCards(deal()); setOpen([]); setDone(new Set()); setMoves(0); setSecs(0); setPeek(true);
  }, []);

  const flip = (uid: number) => {
    if (peek || lock.current || open.includes(uid)) return;
    const c = cards.find((x) => x.uid === uid)!;
    if (done.has(c.sym)) return;
    started.current = true;
    const next = [...open, uid];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next.map((u) => cards.find((x) => x.uid === u)!);
      if (a.sym === b.sym) { setDone((d) => new Set(d).add(a.sym)); setOpen([]); }
      else { lock.current = true; setTimeout(() => { setOpen([]); lock.current = false; }, 800); }
    }
  };

  const message = won ? `You did it in ${moves} moves and ${secs} seconds!`
    : peek ? 'Memorize the cards...'
    : 'Tap two cards to find a matching pair';

  return (
    <>
      <PageHeader title="Memory Match" description="You found the second hidden game. Find all 8 matching pairs." />
      <Section className="max-w-md mx-auto">
        <div className="max-w-md mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-3 tabular-nums">
            <span>Moves <strong>{moves}</strong></span>
            <span>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
            <span>Pairs {done.size}/{PAIRS}</span>
            <span className="text-muted">Best {best ? `${best} moves` : '-'}</span>
          </div>
          <div className="rounded-ctl border border-line bg-bg p-3 sm:p-4">
            <p className="text-center text-sm mb-3 min-h-[1.5rem]" aria-live="polite">{won ? <strong>{message}</strong> : message}</p>
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {cards.map((c) => {
                const sym = SYMBOLS[c.sym];
                const face = peek || open.includes(c.uid) || done.has(c.sym);
                return (
                  <button key={c.uid} type="button" onClick={() => flip(c.uid)} disabled={done.has(c.sym)}
                    aria-label={face ? sym.label : 'Hidden card'}
                    className={`h-20 sm:h-24 rounded-ctl border flex flex-col items-center justify-center gap-1 select-none touch-manipulation transition-colors duration-200
                      ${done.has(c.sym) ? 'bg-primary-soft text-primary border-primary/40' : face ? 'bg-surface text-primary border-primary' : 'bg-primary text-on-primary border-primary hover:bg-primary-hover'}`}>
                    {face
                      ? <><sym.Icon className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden /><span className="text-[10px] sm:text-[11px] font-medium text-fg">{sym.label}</span></>
                      : <span className="text-xl font-semibold" aria-hidden>?</span>}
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
