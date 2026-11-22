import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, Section } from '@/components/ui';
import { supabase } from '@/lib/supabase';

const KEY = 'vcd-whack-best';
const ROUND_S = 45, LIVES = 3, TARGET_EVERY_S = 12, HOLES = 9;

type Product = { name: string; group: string };
type Mole = { id: number; p: Product; until: number } | null;

const FALLBACK: Product[] = [
  { name: 'USB-C Multiport Hub', group: 'Electronics' }, { name: '4K Monitor 27-inch', group: 'Electronics' },
  { name: 'Ergonomic Executive Chair', group: 'Office Furniture' }, { name: 'Mesh Task Chair', group: 'Office Furniture' },
  { name: 'Rackmount Switch 24-Port', group: 'IT Infrastructure' }, { name: 'Enterprise Wi-Fi AP', group: 'IT Infrastructure' },
  { name: 'Air Purifier HEPA', group: 'Breakroom & Facility' }, { name: 'First Aid Kit Enterprise', group: 'Breakroom & Facility' },
  { name: 'Document Scanner', group: 'Office Supplies' }, { name: 'Paper Shredder Cross-Cut', group: 'Office Supplies' },
];

const readBest = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clean = (s: string) => s.replace(/\s*\(Model-\d+\)\s*$/i, '');

/** Hidden easter egg: Sales Whack-a-Mole. Products come from product_dimension (read-only); best score stays in this browser. */
export default function Play() {
  const [products, setProducts] = useState<Product[]>(FALLBACK);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'over'>('idle');
  const [holes, setHoles] = useState<Mole[]>(Array(HOLES).fill(null));
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [combo, setCombo] = useState(0);
  const [left, setLeft] = useState(ROUND_S);
  const [target, setTarget] = useState('');
  const [best, setBest] = useState(readBest);
  const [flash, setFlash] = useState<{ i: number; ok: boolean } | null>(null);
  const g = useRef({ start: 0, id: 0, seg: 0, target: '', score: 0, lives: LIVES, combo: 0, phase: 'idle' as 'idle' | 'playing' | 'over' });

  useEffect(() => {
    supabase.from('product_dimension').select('prod_desc,prod_grp_desc').then(({ data }) => {
      if (data && data.length >= 10) setProducts(data.map((r) => ({ name: clean(String(r.prod_desc)), group: String(r.prod_grp_desc) })));
    });
  }, []);

  const groups = [...new Set(products.map((p) => p.group))];

  const finish = useCallback(() => {
    g.current.phase = 'over'; setPhase('over'); setHoles(Array(HOLES).fill(null));
    if (g.current.score > readBest()) { try { localStorage.setItem(KEY, String(g.current.score)); } catch { /* ignore */ } setBest(g.current.score); }
  }, []);

  const start = useCallback(() => {
    const t = pick(groups);
    Object.assign(g.current, { start: Date.now(), seg: 0, target: t, score: 0, lives: LIVES, combo: 0, phase: 'playing' });
    setTarget(t); setScore(0); setLives(LIVES); setCombo(0); setLeft(ROUND_S); setHoles(Array(HOLES).fill(null)); setPhase('playing');
  }, [groups]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const iv = setInterval(() => {
      const s = g.current, now = Date.now(), el = (now - s.start) / 1000;
      if (el >= ROUND_S) { finish(); return; }
      setLeft(Math.max(0, Math.ceil(ROUND_S - el)));
      const seg = Math.floor(el / TARGET_EVERY_S);
      if (seg !== s.seg) { s.seg = seg; s.target = pick(groups.filter((x) => x !== s.target)); setTarget(s.target); }
      const life = Math.max(750, 1700 - el * 20);   // moles hide faster as the round goes on
      const chance = Math.min(0.6, 0.25 + el / 120);
      setHoles((hs) => {
        const next = hs.map((m) => (m && m.until > now ? m : null));
        if (Math.random() < chance) {
          const free = next.map((m, i) => (m ? -1 : i)).filter((i) => i >= 0);
          if (free.length) {
            const wantTarget = Math.random() < 0.45;
            const pool = products.filter((p) => (p.group === s.target) === wantTarget);
            next[pick(free)] = { id: ++s.id, p: pick(pool.length ? pool : products), until: now + life };
          }
        }
        return next;
      });
    }, 150);
    return () => clearInterval(iv);
  }, [phase, groups, products, finish]);

  const whack = (i: number) => {
    const s = g.current, m = holes[i];
    if (s.phase !== 'playing' || !m) return;
    const ok = m.p.group === s.target;
    if (ok) { s.combo += 1; s.score += 10 + Math.min(s.combo - 1, 10) * 2; }
    else { s.combo = 0; s.lives -= 1; }
    setScore(s.score); setCombo(s.combo); setLives(s.lives);
    setFlash({ i, ok }); setTimeout(() => setFlash(null), 220);
    setHoles((hs) => hs.map((h, k) => (k === i ? null : h)));
    if (s.lives <= 0) finish();
  };

  return (
    <>
      <PageHeader title="Sales Whack-a-Mole" description="You found the hidden game. Click only the products that belong to the target group." />
      <Section className="max-w-md mx-auto">
       <div className="max-w-md mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-3 tabular-nums">
          <span>Score <strong>{score}</strong>{combo > 1 && <span className="text-primary ml-2">x{combo} combo</span>}</span>
          <span aria-label={`${lives} lives left`}>{'❤'.repeat(Math.max(lives, 0))}{'♡'.repeat(LIVES - Math.max(lives, 0))}</span>
          <span>{phase === 'playing' ? `${left}s` : `${ROUND_S}s round`}</span>
          <span className="text-muted">Best {best}</span>
        </div>

        <div className="rounded-ctl border border-line bg-bg p-3 sm:p-4">
          <p className="text-center text-sm mb-3 min-h-[1.5rem]">
            {phase === 'playing' ? <>Whack: <strong className="text-primary">{target}</strong></> : phase === 'over' ? <strong>Game over, final score {score}</strong> : 'Ready?'}
          </p>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {holes.map((m, i) => (
              <button key={i} type="button" onPointerDown={() => whack(i)} disabled={phase !== 'playing'}
                aria-label={m ? `${m.p.name}, ${m.p.group}` : 'Empty hole'}
                className={`h-20 sm:h-24 rounded-ctl border text-xs font-medium px-1 leading-tight transition-transform duration-100 select-none touch-manipulation
                  ${m ? 'bg-primary text-on-primary border-primary scale-100' : 'bg-bg border-line text-muted scale-95'}
                  ${flash?.i === i ? (flash.ok ? 'ring-2 ring-green-500' : 'ring-2 ring-red-500') : ''}`}>
                {m ? m.p.name : ''}
              </button>
            ))}
          </div>
          <div className="mt-4 text-center">
            <button type="button" onClick={start}
              className="rounded-ctl bg-primary text-on-primary px-4 py-2 text-sm font-medium hover:bg-primary-hover">
              {phase === 'playing' ? 'Restart' : phase === 'over' ? 'Play again' : 'Start'}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted text-center mt-3">Each correct hit scores 10 plus a combo bonus. A wrong hit costs a life. The target group changes every {TARGET_EVERY_S} seconds and the moles get faster.</p>
       </div>
      </Section>
    </>
  );
}
