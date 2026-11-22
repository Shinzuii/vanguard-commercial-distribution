import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, Section } from '@/components/ui';

const W = 720, H = 200, GROUND = 160;
const GRAVITY = 0.7, JUMP = -12.5;
const KEY = 'vcd-runner-best';

type Obstacle = { x: number; w: number; h: number };

function readBest(): number {
  try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; }
}

/** Hidden easter egg: a tiny endless runner. Local high score only (browser storage), no database writes. */
export default function Play() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [best, setBest] = useState(readBest);
  const [status, setStatus] = useState<'idle' | 'running' | 'over'>('idle');
  const [score, setScore] = useState(0);
  const g = useRef({ y: GROUND, vy: 0, obs: [] as Obstacle[], speed: 6, dist: 0, next: 60, status: 'idle' as 'idle' | 'running' | 'over', best: readBest() });
  const raf = useRef(0);

  const jump = useCallback(() => {
    const s = g.current;
    if (s.status === 'idle' || s.status === 'over') {
      Object.assign(s, { y: GROUND, vy: 0, obs: [], speed: 6, dist: 0, next: 60, status: 'running' });
      setStatus('running'); setScore(0);
    } else if (s.y >= GROUND) s.vy = JUMP;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); jump(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jump]);

  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; ctx.scale(dpr, dpr);
    const css = getComputedStyle(cv);
    const fg = css.color;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    const primary = accent ? (accent.startsWith('#') || accent.startsWith('rgb') ? accent : `rgb(${accent})`) : '#6D42F0';

    const frame = () => {
      const s = g.current;
      if (s.status === 'running') {
        s.vy += GRAVITY; s.y = Math.min(GROUND, s.y + s.vy); if (s.y >= GROUND) s.vy = 0;
        s.dist += s.speed; s.speed = Math.min(14, 6 + s.dist / 2500);
        s.next -= s.speed;
        if (s.next <= 0) {
          const h = 24 + Math.random() * 26;
          s.obs.push({ x: W + 10, w: 14 + Math.random() * 16, h });
          s.next = 260 + Math.random() * 260 + s.speed * 12;
        }
        s.obs.forEach((o) => { o.x -= s.speed; });
        s.obs = s.obs.filter((o) => o.x + o.w > -10);
        // collision: player box 28x28 at x=60
        const px = 60, pw = 28, py = s.y - 28;
        if (s.obs.some((o) => px + pw - 4 > o.x && px + 4 < o.x + o.w && py + 28 - 2 > GROUND - o.h)) {
          s.status = 'over'; setStatus('over');
          const final = Math.floor(s.dist / 10);
          if (final > s.best) { s.best = final; setBest(final); try { localStorage.setItem(KEY, String(final)); } catch { /* ignore */ } }
        }
        setScore(Math.floor(s.dist / 10));
      }
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, GROUND + 1); ctx.lineTo(W, GROUND + 1); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = fg; ctx.globalAlpha = 0.8;
      s.obs.forEach((o) => ctx.fillRect(o.x, GROUND - o.h, o.w, o.h));
      ctx.globalAlpha = 1;
      // player: rounded box with an eye
      ctx.fillStyle = primary;
      ctx.beginPath(); ctx.roundRect(60, s.y - 28, 28, 28, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(78, s.y - 21, 5, 5);
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  return (
    <>
      <PageHeader title="Take a break" description="You found the hidden game. Press Space, the up arrow, or tap the track to jump." />
      <Section>
        <div className="flex items-center justify-between text-sm mb-2 tabular-nums">
          <span>Score <strong>{score}</strong></span>
          <span className="text-muted">Best {best}</span>
        </div>
        <canvas
          ref={canvas}
          onPointerDown={jump}
          role="img"
          aria-label="Endless runner game. Press space to jump over obstacles."
          className="w-full rounded-ctl border border-line bg-surface touch-none select-none text-fg"
          style={{ aspectRatio: `${W} / ${H}`, maxWidth: W }}
        />
        <p className="text-xs text-muted mt-3">
          {status === 'idle' && 'Press Space to start.'}
          {status === 'running' && 'Jump over the blocks. It speeds up the longer you survive.'}
          {status === 'over' && 'Game over. Press Space or tap to try again.'}
        </p>
      </Section>
    </>
  );
}
