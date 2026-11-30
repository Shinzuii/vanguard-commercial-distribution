import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, Boxes, CheckCircle2, CircleAlert, Database, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { supabase, isConfigured } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Button, Input, Modal } from '@/components/ui';

let kofiLoaded = false;

/** After the third-party script has run, reload so it is not left running inside the signed-in app. */
function HardRedirect() {
  useEffect(() => { window.location.replace('/'); }, []);
  return null;
}

/** Ko-fi widget, loaded on the signed-out login page only. Uses getHTML() because draw() relies on document.write. */
function KofiWidget() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = window as unknown as { kofiwidget2?: { init: (a: string, b: string, c: string) => void; getHTML: () => string } };
    const render = () => { if (box.current && w.kofiwidget2) { w.kofiwidget2.init('Support me on Ko-fi', '#C2410C', 'Q5L62AXQS2'); box.current.innerHTML = w.kofiwidget2.getHTML(); } };
    if (w.kofiwidget2) { render(); return; }
    const sc = document.createElement('script');
    sc.src = 'https://storage.ko-fi.com/cdn/widget/Widget_2.js';
    sc.async = true;
    sc.onload = () => { kofiLoaded = true; render(); };
    document.body.appendChild(sc);
    return () => { sc.onload = null; };
  }, []);
  return <div ref={box} className="relative mt-6 flex min-h-10 justify-center px-5 lg:fixed lg:bottom-4 lg:right-4 lg:z-10 lg:mt-0 lg:block lg:min-h-0 lg:px-0" />;
}

const PLANS = [
  { name: 'Pro', price: '$9.99/mo', perks: ['Read the dashboard', 'Look at charts', 'Blink twice'], quip: 'Pro: you have the power to scroll.' },
  { name: 'Pro Max', price: '$19.99/mo', perks: ['Everything in Pro', 'Click the same chart harder', 'Priority staring'], quip: 'Pro Max: bigger, but still just a student project.' },
  { name: 'Ultra', price: '$49.99/mo', perks: ['Everything in Pro Max', 'Dark mode AND light mode', 'A warm feeling of exclusivity'], quip: 'Ultra: includes absolutely nothing extra.' },
];

const RICK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const WAIT = 10;

/** A joke "register" popup. It never creates accounts or collects any details. */
function RegisterJoke({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [piccolo, setPiccolo] = useState(false);
  const [left, setLeft] = useState(WAIT);
  const audio = useRef<HTMLAudioElement | null>(null);

  const stop = () => { audio.current?.pause(); audio.current = null; };
  const close = () => { stop(); setPiccolo(false); setLeft(WAIT); onClose(); };
  const subscribe = () => {
    // Started inside the click so the browser allows the sound.
    stop();
    const a = new Audio('/piccolo-aura.mp3');
    a.loop = true;
    a.play().catch(() => { /* sound blocked: the joke still works silently */ });
    audio.current = a;
    setLeft(WAIT);
    setPiccolo(true);
  };

  useEffect(() => {
    if (!piccolo) return;
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, [piccolo]);
  useEffect(() => { if (piccolo && left <= 0) {
      stop();
      // Browsers often block timer-opened tabs; if so, fall back to redirecting this tab.
      const w = window.open(RICK, '_blank');
      if (w) { w.opener = null; close(); } else window.location.href = RICK;
    } }, [piccolo, left]);
  useEffect(() => stop, []);

  if (piccolo) return (
    <Modal key="piccolo" open={open} onClose={close} title="Payment declined">
      <div className="text-center">
        <img src="/piccolo.png" alt="Piccolo looking unimpressed" className="pic-img mx-auto rounded-xl w-48 max-w-full" />
        <p className="pic-text font-semibold mt-3">Sorry! you don't have enough aura to pay for this. So I'm sending you here.</p>
        <p className="pic-sub text-sm text-muted mt-1" role="status">Redirecting in {Math.max(left, 0)}s…</p>
        <Button size="sm" className="mt-3" onClick={close}>I'll stay here</Button>
      </div>
    </Modal>
  );

  return (
    <Modal key="plans" open={open} onClose={close} title="Choose your plan" wide>
      <div className="grid sm:grid-cols-3 gap-3">
        {PLANS.map((p) => (
          <div key={p.name} className="plan-card rounded-xl border border-line bg-surface p-4 flex flex-col">
            <div className="font-semibold">{p.name}</div>
            <div className="text-xl font-bold my-1">{p.price}</div>
            <ul className="text-sm text-muted space-y-1 mb-3 flex-1 list-disc pl-4">{p.perks.map((x) => <li key={x}>{x}</li>)}</ul>
            <Button variant="primary" size="sm" onClick={subscribe}>Subscribe</Button>
          </div>
        ))}
      </div>
      <p className="text-sm text-center mt-4">Totally serious pricing. Totally not a joke.</p>
    </Modal>
  );
}

/* ── The warehouse diagram ─────────────────────────────────────────────────
   A star schema drawn as line work, not decoration: the fact table holds the
   centre, five dimensions feed it, and short pulses travel along each join.
   Counts come from the loaded warehouse snapshot described in PRODUCT.md. */

const RAYS = [
  { d: 'M260 68 V174', delay: 0 },
  { d: 'M388 130 C 372 158, 352 184, 334 192', delay: -1.6 },
  { d: 'M388 282 C 372 254, 352 228, 334 220', delay: -3.2 },
  { d: 'M132 282 C 148 254, 168 228, 186 220', delay: -4.8 },
  { d: 'M132 130 C 148 158, 168 184, 186 192', delay: -6.4 },
];

const DIMENSIONS = [
  { label: 'TIME', count: '36 months', x: 204, y: 24, delay: 0 },
  { label: 'PRODUCT', count: '50 products', x: 20, y: 108, delay: -1.6 },
  { label: 'ACCOUNT', count: '25 accounts', x: 388, y: 108, delay: -3.2 },
  { label: 'VENDOR', count: '15 vendors', x: 20, y: 268, delay: -4.8 },
  { label: 'REGION', count: '10 regions', x: 388, y: 268, delay: -6.4 },
];

function WarehouseDiagram() {
  return (
    <svg viewBox="0 0 520 360" className="h-auto w-full font-sans" role="img" aria-labelledby="login-schema-title login-schema-desc">
      <title id="login-schema-title">The warehouse star schema</title>
      <desc id="login-schema-desc">The sales_fact table holds 16,000 rows at the centre, joined to five dimensions: time with 36 months, product with 50 products, account with 25 accounts, vendor with 15 vendors, and region with 10 regions. All data is read-only.</desc>
      <defs>
        <radialGradient id="login-core-glow">
          <stop offset="0%" stopColor="#8161FC" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#8161FC" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="login-fact-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6D42F0" />
          <stop offset="100%" stopColor="#3B1D86" />
        </linearGradient>
      </defs>

      <circle cx="260" cy="206" r="150" fill="url(#login-core-glow)" className="schema-core" />

      {RAYS.map((r) => (
        <path key={`base-${r.d}`} d={r.d} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="1" />
      ))}
      {RAYS.map((r) => (
        <path
          key={`flow-${r.d}`}
          d={r.d}
          fill="none"
          stroke="#B9A6FF"
          strokeWidth="1.6"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="1.3 8.7"
          className="schema-flow"
          style={{ animationDelay: `${r.delay}s` }}
          opacity="0.9"
        />
      ))}

      {DIMENSIONS.map((d) => (
        <rect
          key={`halo-${d.label}`}
          x={d.x - 5}
          y={d.y - 5}
          width="122"
          height="54"
          rx="14"
          fill="none"
          stroke="#A78BFA"
          strokeWidth="1"
          className="schema-halo"
          style={{ animationDelay: `${d.delay}s` }}
        />
      ))}

      {DIMENSIONS.map((d) => (
        <g key={d.label}>
          <rect x={d.x} y={d.y} width="112" height="44" rx="9" fill="rgb(255 255 255 / 0.045)" stroke="rgb(255 255 255 / 0.16)" />
          <text x={d.x + 14} y={d.y + 18} fill="rgb(255 255 255 / 0.9)" fontSize="10" fontWeight="600" letterSpacing="0.12em">{d.label}</text>
          <text x={d.x + 14} y={d.y + 32} fill="rgb(255 255 255 / 0.55)" fontSize="10.5">{d.count}</text>
        </g>
      ))}

      <rect x="178" y="166" width="164" height="80" rx="18" fill="none" stroke="#A78BFA" strokeWidth="1" className="schema-halo" />
      <rect x="186" y="174" width="148" height="64" rx="12" fill="url(#login-fact-fill)" stroke="rgb(167 139 250 / 0.6)" />
      <text x="260" y="203" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="600" fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">sales_fact</text>
      <text x="260" y="220" textAnchor="middle" fill="rgb(255 255 255 / 0.8)" fontSize="10.5">16,000 rows</text>
      <circle cx="314" cy="188" r="2.5" fill="#2DD4BF" />
      <circle cx="314" cy="188" r="2.5" fill="none" stroke="#2DD4BF" strokeWidth="1.2" className="schema-live" />
    </svg>
  );
}

/** A condensed version for phones and tablets, drawn with theme tokens. */
function CompactWarehouseDiagram() {
  return (
    <div>
      <svg viewBox="0 0 360 132" aria-hidden="true" focusable="false" className="mx-auto h-auto w-full max-w-[320px] font-sans">
        <defs>
          <linearGradient id="login-fact-fill-compact" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6D42F0" />
            <stop offset="100%" stopColor="#3B1D86" />
          </linearGradient>
        </defs>
        {[
          'M180 24 V46',
          'M76 39 C 94 39, 112 48, 124 55',
          'M284 39 C 266 39, 248 48, 236 55',
          'M76 109 C 96 109, 112 88, 124 81',
          'M284 109 C 264 109, 248 88, 236 81',
        ].map((d) => (
          <path key={d} d={d} fill="none" stroke="rgb(var(--primary) / 0.2)" strokeWidth="1" />
        ))}
        {[
          'M180 24 V46',
          'M76 39 C 94 39, 112 48, 124 55',
          'M284 39 C 266 39, 248 48, 236 55',
          'M76 109 C 96 109, 112 88, 124 81',
          'M284 109 C 264 109, 248 88, 236 81',
        ].map((d, i) => (
          <path
            key={`flow-${d}`}
            d={d}
            fill="none"
            stroke="rgb(var(--primary) / 0.65)"
            strokeWidth="1.2"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="1 9"
            className="schema-flow"
            style={{ animationDelay: `${i * -1.6}s` }}
          />
        ))}
        {[
          { label: 'TIME', x: 150, y: 2, w: 60 },
          { label: 'PRODUCT', x: 8, y: 28, w: 68 },
          { label: 'ACCOUNT', x: 284, y: 28, w: 68 },
          { label: 'VENDOR', x: 18, y: 98, w: 58 },
          { label: 'REGION', x: 284, y: 98, w: 58 },
        ].map((n) => (
          <g key={n.label}>
            <rect x={n.x} y={n.y} width={n.w} height="22" rx="6" fill="rgb(var(--primary) / 0.045)" stroke="rgb(var(--primary) / 0.25)" />
            <text x={n.x + n.w / 2} y={n.y + 15} textAnchor="middle" fill="rgb(var(--fg) / 0.8)" fontSize="10.5" fontWeight="600" letterSpacing="0.06em">{n.label}</text>
          </g>
        ))}
        <rect x="120" y="42" width="120" height="52" rx="14" fill="none" stroke="rgb(var(--primary) / 0.22)" className="schema-halo" />
        <rect x="124" y="46" width="112" height="44" rx="9" fill="url(#login-fact-fill-compact)" />
        <text x="180" y="66" textAnchor="middle" fill="rgb(var(--on-primary))" fontSize="12" fontWeight="600" fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">sales_fact</text>
        <text x="180" y="79" textAnchor="middle" fill="rgb(var(--on-primary) / 0.9)" fontSize="9.5">16,000 rows</text>
        <circle cx="228" cy="56" r="2" fill="rgb(var(--chart-2))" />
      </svg>
      <p className="mt-2 text-center text-[10px] font-medium uppercase tracking-[0.16em] text-muted">Star schema · read-only</p>
      <p className="sr-only">sales_fact holds 16,000 rows, joined to time (36 months), product (50 products), account (25 accounts), vendor (15 vendors), and region (10 regions). The warehouse is read-only.</p>
    </div>
  );
}

type Mode = 'signin' | 'forgot' | 'reset';

function authMessage(e: unknown): string {
  const m = (e as { message?: string })?.message ?? '';
  if (/invalid login credentials/i.test(m)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(m)) return 'Please confirm your email address first.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a minute and try again.';
  if (/failed to fetch|network/i.test(m)) return 'Network problem. Check your connection and try again.';
  return 'Could not complete that request. Please try again.';
}

export default function Login() {
  const { session, loading, recovering, clearRecovery } = useAuth();
  const { theme, toggle } = useTheme();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [joke, setJoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({});

  const effective: Mode = recovering ? 'reset' : mode;
  const title = { signin: 'Sign in', forgot: 'Reset your password', reset: 'Choose a new password' }[effective];

  useEffect(() => {
    document.title = `${title} · Vanguard Commercial Distribution`;
  }, [title]);
  useEffect(() => () => { document.title = 'Vanguard Commercial Distribution'; }, []);

  if (!loading && session && !recovering) return kofiLoaded ? <HardRedirect /> : <Navigate to="/" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setInfo('');
    const fe: { email?: string; password?: string } = {};
    if (effective === 'signin') { if (!email.trim() || /\s/.test(email.trim())) fe.email = 'Enter your email or username.'; }
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) fe.email = 'Enter a valid email address.';
    if (effective === 'signin' && !password) fe.password = 'Enter your password.';
    if (effective === 'reset' && password.length < 8) fe.password = 'Use at least 8 characters.';
    setFieldErr(fe);
    if (fe.email || fe.password) return;
    setBusy(true);
    try {
      if (effective === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().includes('@') ? email.trim() : `${email.trim().toLowerCase()}@vanguard.app`, password });
        if (error) throw error;
      } else if (effective === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/login' });
        if (error) throw error;
        setInfo('If that address has an account, a reset link is on its way.');
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        clearRecovery(); setPassword(''); setMode('signin'); setInfo('Password updated. You are signed in.');
      }
    } catch (x) { setErr(authMessage(x)); } finally { setBusy(false); }
  }

  const sub = {
    signin: 'Sign in to open the sales warehouse.',
    forgot: "Enter your email and we'll send you a reset link.",
    reset: 'Choose a new password with at least 8 characters.',
  }[effective];
  const action = { signin: 'Sign in', forgot: 'Send reset link', reset: 'Update password' }[effective];
  const go = (m: Mode) => { setMode(m); setErr(''); setInfo(''); setFieldErr({}); };
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-surface text-fg lg:grid lg:grid-cols-[1.06fr_1fr]">
      <aside className="login-canvas relative hidden overflow-hidden p-10 text-white lg:flex lg:flex-col xl:p-12">
        <div aria-hidden className="login-grid pointer-events-none absolute inset-0" />
        <header className="relative flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/5"><Boxes className="h-5 w-5" aria-hidden /></span>
            <span className="leading-tight">
              <span className="block text-[15px] font-semibold tracking-tight">Vanguard</span>
              <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.16em] text-white/50">Commercial Distribution</span>
            </span>
          </div>
          <span className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-white/50 xl:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2DD4BF]" aria-hidden />
            Read-only warehouse
          </span>
        </header>

        <div className="login-center relative flex flex-1 flex-col justify-center py-10 xl:py-12">
          <div className="max-w-[520px]">
            <p id="login-thesis" className="text-balance text-[30px] font-semibold leading-[1.12] tracking-[-0.03em] xl:text-[35px]">Every number traces back to the warehouse.</p>
            <p className="mt-4 max-w-[440px] text-sm leading-6 text-white/60">Live sales analytics and data validation over a 16,000-row star schema. Read-only by design.</p>
          </div>
          <div className="login-art mt-7 w-full max-w-[540px] xl:mt-9">
            <WarehouseDiagram />
            <p className="mt-2.5 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.16em] text-white/50">
              <Database className="h-3 w-3" aria-hidden />
              Star schema · 6 tables · read-only
            </p>
          </div>
        </div>

        <footer className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-[11px] leading-5 text-white/50">
          <p><span className="font-medium text-white/70">CS Elective 1: Data Warehousing</span><br />Bicol University Polangui</p>
          <p className="tabular-nums">&copy; {year} Vanguard Commercial Distribution</p>
        </footer>
      </aside>

      <main className="login-form-panel relative flex min-h-screen flex-col px-5 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-16">
        <div className="flex h-9 items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-on-primary"><Boxes className="h-[18px] w-[18px]" aria-hidden /></span>
            <span className="leading-tight">
              <span className="block text-[13px] font-semibold tracking-tight">Vanguard</span>
              <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-muted">Commercial Distribution</span>
            </span>
          </div>
          <button type="button" onClick={toggle}
                  className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors duration-150 hover:border-primary/40 hover:text-fg"
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-7 sm:py-8">
          <div className="mb-8 lg:hidden"><CompactWarehouseDiagram /></div>

          {effective !== 'signin' && !recovering && (
            <button type="button" onClick={() => go('signin')}
                    className="mb-6 inline-flex w-fit items-center gap-1.5 rounded py-1 text-[13px] font-medium text-muted transition-colors hover:text-fg">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Back to sign in
            </button>
          )}

          <h1 id="login-title" className="text-[28px] font-semibold leading-[1.15] tracking-[-0.03em] sm:text-[30px]">{title}</h1>
          <p className="mt-2.5 text-[14px] leading-6 text-muted">{sub}</p>

          <form onSubmit={submit} className="mt-8 space-y-5" noValidate aria-busy={busy} aria-labelledby="login-title">
            {!isConfigured && (
              <div className="flex items-start gap-2.5 rounded-ctl border border-warning/30 bg-warning-soft px-3.5 py-3 text-[13px] leading-5 text-warning" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>Supabase is not configured. Copy <code className="font-mono text-[12px]">.env.example</code> to <code className="font-mono text-[12px]">.env.local</code> and set the URL and publishable key.</p>
              </div>
            )}

            {effective !== 'reset' && (
              <div>
                <label htmlFor="email" className="mb-2 block text-[13px] font-medium text-fg">{effective === 'signin' ? 'Email or username' : 'Email'}</label>
                <Input
                  id="email"
                  name="email"
                  type={effective === 'signin' ? 'text' : 'email'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete={effective === 'signin' ? 'username' : 'email'}
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode={effective === 'signin' ? undefined : 'email'}
                  placeholder="you@company.com"
                  aria-invalid={!!fieldErr.email}
                  aria-describedby={fieldErr.email ? 'email-error' : undefined}
                  className="h-11 bg-bg px-3.5 text-base caret-primary transition-colors focus:border-primary/60 sm:h-11"
                />
                {fieldErr.email && <p id="email-error" role="alert" className="mt-1.5 text-xs text-danger">{fieldErr.email}</p>}
              </div>
            )}

            {effective !== 'forgot' && (
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <label htmlFor="pw" className="text-[13px] font-medium text-fg">{effective === 'reset' ? 'New password' : 'Password'}</label>
                  {effective === 'signin' && (
                    <button type="button" onClick={() => go('forgot')}
                            className="-my-1 rounded py-1 text-xs font-medium text-primary underline-offset-4 transition-colors hover:text-primary-hover hover:underline">
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="pw"
                    name="password"
                    type={show ? 'text' : 'password'}
                    required
                    minLength={effective === 'reset' ? 8 : undefined}
                    className="h-11 bg-bg pl-3.5 pr-12 text-base caret-primary transition-colors focus:border-primary/60 sm:h-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={effective === 'signin' ? 'current-password' : 'new-password'}
                    aria-invalid={!!fieldErr.password}
                    aria-describedby={fieldErr.password ? 'pw-error' : undefined}
                  />
                  <button type="button" onClick={() => setShow((x) => !x)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} aria-controls="pw"
                          className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted transition-colors hover:bg-alt hover:text-fg">
                    {show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                </div>
                {fieldErr.password && <p id="pw-error" role="alert" className="mt-1.5 text-xs text-danger">{fieldErr.password}</p>}
              </div>
            )}

            {err && (
              <div role="alert" className="flex items-start gap-2.5 rounded-ctl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[13px] leading-5 text-danger">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{err}</span>
              </div>
            )}
            {info && (
              <div role="status" className="flex items-start gap-2.5 rounded-ctl border border-success/25 bg-success-soft px-3.5 py-3 text-[13px] leading-5 text-success">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{info}</span>
              </div>
            )}

            <Button type="submit" id="login-submit" variant="primary" className="group !h-11 w-full gap-2 text-[14px] dark:bg-[#6D42F0] dark:hover:bg-[#5B2CD9]" loading={busy} disabled={!isConfigured}>
              <span>{action}</span>
              {!busy && <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />}
            </Button>
          </form>

          {effective === 'signin' && !recovering && (
            <div className="mt-7 border-t border-line pt-6 text-center text-[13px] text-muted">
              Don't have an account?{' '}
              <button type="button" onClick={() => setJoke(true)}
                      className="-my-1 rounded py-1 font-medium text-primary underline-offset-4 transition-colors hover:text-primary-hover hover:underline">
                Register
              </button>
            </div>
          )}

          <p className={`${effective === 'signin' && !recovering ? 'mt-3' : 'mt-6'} flex items-start justify-center gap-1.5 text-center text-[12px] leading-5 text-muted`}>
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Access is limited to accounts created by the project owner.</span>
          </p>
          <RegisterJoke open={joke} onClose={() => setJoke(false)} />
        </div>

        <footer className="mx-auto w-full max-w-[400px] pb-4 text-center text-[11px] leading-5 text-muted lg:hidden">
          <p>CS Elective 1: Data Warehousing · Bicol University Polangui</p>
          <p className="mt-0.5">&copy; {year} Vanguard Commercial Distribution</p>
        </footer>
      </main>

      <KofiWidget />
    </div>
  );
}
