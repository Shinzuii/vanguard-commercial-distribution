import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Boxes } from 'lucide-react';
import { supabase, isConfigured } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button, Field, Input } from '@/components/ui';
import { friendlyError } from '@/lib/errors';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

export default function Login() {
  const { session, profile, loading, recovering, clearRecovery, signOut } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const effective: Mode = recovering ? 'reset' : mode;
  if (!loading && session && !recovering) {
    if (profile?.is_active) return <Navigate to="/" replace />;
    if (profile) return <Pending onOut={signOut} />;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setInfo('');
    if (effective !== 'forgot' && effective !== 'reset' && !/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email address.');
    if ((effective === 'signup' || effective === 'reset') && password.length < 10) return setErr('Use at least 10 characters for the password.');
    setBusy(true);
    try {
      if (effective === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (effective === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() || undefined }, emailRedirectTo: window.location.origin } });
        if (error) throw error;
        setInfo(data.session ? 'Account created. An administrator must activate it before you can use the app.' : 'Check your email to confirm your address. An administrator must then activate your account.');
        setMode('signin');
      } else if (effective === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setInfo('If that address has an account, a reset link is on its way.');
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        clearRecovery(); setPassword(''); setInfo('Password updated.');
        setMode('signin');
      }
    } catch (x) { setErr(friendlyError(x)); } finally { setBusy(false); }
  }

  const title = { signin: 'Sign in', signup: 'Request access', forgot: 'Reset your password', reset: 'Choose a new password' }[effective];
  return (
    <div className="min-h-screen grid place-items-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2 justify-center mb-6">
          <div className="h-9 w-9 rounded-lg bg-primary text-on-primary grid place-items-center"><Boxes className="h-5 w-5" aria-hidden /></div>
          <span className="text-xl font-semibold tracking-tight">Vanguard Commercial Distribution</span>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4" noValidate>
          <h1 className="text-lg font-semibold">{title}</h1>
          {!isConfigured && <p className="text-sm text-danger" role="alert">Supabase is not configured. Copy .env.example to .env.local and set the URL and publishable key.</p>}
          {effective === 'signup' && <Field label="Full name" htmlFor="name"><Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
          {effective !== 'reset' && <Field label="Email" htmlFor="email"><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>}
          {effective !== 'forgot' && <Field label={effective === 'reset' ? 'New password' : 'Password'} htmlFor="pw" hint={effective === 'signin' ? undefined : 'At least 10 characters.'}>
            <Input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={effective === 'signin' ? 'current-password' : 'new-password'} required /></Field>}
          {err && <p className="text-sm text-danger" role="alert">{err}</p>}
          {info && <p className="text-sm text-success" role="status">{info}</p>}
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!isConfigured}>
            {{ signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[effective]}
          </Button>
          {!recovering && (
            <div className="flex justify-between text-sm">
              {effective === 'signin' ? (<>
                <button type="button" className="text-primary hover:underline" onClick={() => { setMode('forgot'); setErr(''); setInfo(''); }}>Forgot password?</button>
                <button type="button" className="text-primary hover:underline" onClick={() => { setMode('signup'); setErr(''); setInfo(''); }}>Request access</button>
              </>) : <button type="button" className="text-primary hover:underline" onClick={() => { setMode('signin'); setErr(''); setInfo(''); }}>Back to sign in</button>}
            </div>
          )}
        </form>
        <p className="text-xs text-muted text-center mt-4">New accounts start with no access until an administrator activates them.</p>
      </div>
    </div>
  );
}

function Pending({ onOut }: { onOut: () => Promise<void> }) {
  return (
    <div className="min-h-screen grid place-items-center bg-bg p-4">
      <div className="card p-6 max-w-sm text-center space-y-3">
        <h1 className="text-lg font-semibold">Awaiting activation</h1>
        <p className="text-sm text-muted">Your account exists but has not been activated by an administrator yet.</p>
        <Button onClick={() => void onOut()}>Sign out</Button>
      </div>
    </div>
  );
}
