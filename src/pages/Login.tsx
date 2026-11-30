import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Boxes, Eye, EyeOff } from 'lucide-react';
import { supabase, isConfigured } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button, Field, Input, Modal } from '@/components/ui';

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
    const render = () => { if (box.current && w.kofiwidget2) { w.kofiwidget2.init('Support me on Ko-fi', '#e8410e', 'Q5L62AXQS2'); box.current.innerHTML = w.kofiwidget2.getHTML(); } };
    if (w.kofiwidget2) { render(); return; }
    const sc = document.createElement('script');
    sc.src = 'https://storage.ko-fi.com/cdn/widget/Widget_2.js';
    sc.async = true;
    sc.onload = () => { kofiLoaded = true; render(); };
    document.body.appendChild(sc);
    return () => { sc.onload = null; };
  }, []);
  return <div ref={box} className="fixed bottom-4 right-4 z-10" />;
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

  const title = { signin: 'Sign in', forgot: 'Reset your password', reset: 'Choose a new password' }[effective];
  const go = (m: Mode) => { setMode(m); setErr(''); setInfo(''); setFieldErr({}); };
  const sub = { signin: 'Sign in to view your sales dashboard.', forgot: "Enter your email and we'll send you a reset link.", reset: 'Enter a new password for your account.' }[effective];
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-bg">
      <aside className="hidden lg:flex flex-col justify-between bg-primary text-on-primary p-12">
        <div className="flex items-center gap-3 font-semibold text-lg"><Boxes className="h-6 w-6" aria-hidden />Vanguard Commercial Distribution</div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight">Sales analytics and data validation in one place.</h2>
          <p className="mt-4 opacity-90">Track performance across products, regions, accounts and vendors, and catch data problems before they reach a report.</p>
        </div>
        <p className="text-sm opacity-90">&copy; {new Date().getFullYear()} Vanguard Commercial Distribution</p>
      </aside>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 font-semibold mb-8"><div className="h-8 w-8 rounded-lg bg-primary text-on-primary grid place-items-center"><Boxes className="h-5 w-5" aria-hidden /></div>Vanguard Commercial Distribution</div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted mt-1 mb-6">{sub}</p>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {!isConfigured && <p className="text-sm text-danger" role="alert">Supabase is not configured. Copy .env.example to .env.local and set the URL and publishable key.</p>}
            {effective !== 'reset' && (
              <Field label={effective === 'signin' ? 'Email or username' : 'Email'} htmlFor="email" error={fieldErr.email}>
                <Input id="email" type={effective === 'signin' ? 'text' : 'email'} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete={effective === 'signin' ? 'username' : 'email'} placeholder="you@company.com" aria-invalid={!!fieldErr.email} />
              </Field>
            )}
            {effective !== 'forgot' && (
              <Field label={effective === 'reset' ? 'New password' : 'Password'} htmlFor="pw" error={fieldErr.password}>
                <div className="relative">
                  <Input id="pw" type={show ? 'text' : 'password'} className="pr-10" value={password} onChange={(e) => setPassword(e.target.value)}
                         autoComplete={effective === 'signin' ? 'current-password' : 'new-password'} aria-invalid={!!fieldErr.password} />
                  <button type="button" onClick={() => setShow((x) => !x)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
                          className="absolute right-0 top-0 h-full w-10 sm:w-9 grid place-items-center rounded-ctl text-muted hover:text-fg">{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
                </div>
              </Field>
            )}
            {err && <p className="text-sm text-danger" role="alert">{err}</p>}
            {info && <p className="text-sm text-success" role="status">{info}</p>}
            <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!isConfigured}>
              {{ signin: 'Sign in', forgot: 'Send reset link', reset: 'Update password' }[effective]}
            </Button>
            {!recovering && (
              <div className="text-sm text-center">
                {effective === 'signin'
                  ? <button type="button" className="text-primary hover:underline" onClick={() => go('forgot')}>Forgot password?</button>
                  : <button type="button" className="text-primary hover:underline" onClick={() => go('signin')}>Back to sign in</button>}
              </div>
            )}
          </form>
          <p className="text-sm text-muted text-center mt-8">Don't have an account? <button type="button" className="text-primary hover:underline" onClick={() => setJoke(true)}>Register</button></p>
          <RegisterJoke open={joke} onClose={() => setJoke(false)} />
          <p className="text-xs text-muted text-center mt-3">Access is limited to accounts created by the project owner.</p>
        </div>
      </main>
      <KofiWidget />
    </div>
  );
}
