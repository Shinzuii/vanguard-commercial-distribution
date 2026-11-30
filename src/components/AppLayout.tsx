import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { BookOpenCheck, Boxes, ChevronDown, GitCompareArrows, Grid3x3, Percent, LayoutDashboard, ListOrdered, LogOut, Menu, UserPen, Moon, PanelLeftClose, PanelLeftOpen, Shapes, ShieldAlert, Sun, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useDateRange } from '@/contexts/DateRangeContext';
import { GlobalSearch } from '@/components/GlobalSearch';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Button, Input, Modal } from '@/components/ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/anomalies', label: 'Anomaly Monitor', icon: ShieldAlert },
  { to: '/transactions', label: 'Transactions', icon: ListOrdered },
  { to: '/compare', label: 'Compare Periods', icon: GitCompareArrows },
  { to: '/discounts', label: 'Discounts', icon: Percent },
  { to: '/explore', label: 'Explore', icon: Grid3x3 },
  { to: '/scenarios', label: 'Midterm Scenarios', icon: BookOpenCheck },
  { to: '/final', label: 'Midterm vs Final', icon: GitCompareArrows },
  { to: '/mining', label: 'Data Mining', icon: ShieldAlert },
  { to: '/dimensions', label: 'Dimensions', icon: Shapes },
];

const read = () => { try { return localStorage.getItem('vcd-sidebar') === '1'; } catch { return false; } };

export function AppLayout() {
  const { email, name, updateName, signOut } = useAuth();
  const shown = name ?? email ?? '';
  const [profile, setProfile] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const saveName = async () => {
    setSaving(true);
    try { await updateName(draft); setProfile(false); toast.success(draft.trim() ? 'Display name updated.' : 'Display name removed.'); }
    catch { toast.error('Could not update your name. Please try again.'); }
    finally { setSaving(false); }
  };
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(read);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  const navigate = useNavigate();
  const taps = useRef<number[]>([]);
  /** Easter egg 2: typing the word "match" anywhere (outside a text field) opens the memory game. */
  useEffect(() => {
    let buf = '';
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1) return;
      buf = (buf + e.key.toLowerCase()).slice(-5);
      if (buf === 'match') { buf = ''; navigate('/match'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);
  /** Easter egg: five quick clicks on the logo open the hidden game. */
  const logoTap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 2500), now];
    if (taps.current.length >= 5) { taps.current = []; navigate('/play'); }
  };
  const { range, label, ready } = useDateRange();
  const usesPeriod = ['/', '/anomalies', '/transactions', '/discounts', '/explore'].includes(loc.pathname) || loc.pathname.startsWith('/accounts');

  useEffect(() => { try { localStorage.setItem('vcd-sidebar', collapsed ? '1' : '0'); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const nav = (slim: boolean) => (
    <nav aria-label="Main" className="flex-1 overflow-y-auto p-3 space-y-0.5">
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)} title={slim ? n.label : undefined}
                 className={({ isActive }) => clsx('flex items-center gap-3 rounded-ctl px-3 py-2 text-sm font-medium transition-colors',
                   slim && 'justify-center px-0', isActive ? 'bg-primary-soft text-primary shadow-glow' : 'text-muted hover:text-fg hover:bg-primary-soft/60')}>
          <n.icon className="h-4 w-4 shrink-0" aria-hidden />{slim ? <span className="sr-only">{n.label}</span> : n.label}
        </NavLink>
      ))}
    </nav>
  );
  const brand = (slim: boolean) => (
    <div className={clsx('flex items-center gap-2 h-14 border-b border-line', slim ? 'justify-center' : 'px-4')}>
      <div onClick={logoTap} className="h-7 w-7 rounded-md bg-primary text-on-primary grid place-items-center shrink-0 select-none"><Boxes className="h-4 w-4" aria-hidden /></div>
      {!slim && <span className="font-semibold tracking-tight leading-tight text-sm">Vanguard<br /><span className="text-muted font-normal text-xs">Commercial Distribution</span></span>}
    </div>
  );
  const title = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))?.label ?? (loc.pathname.startsWith('/records') ? 'Record detail' : loc.pathname.startsWith('/accounts') ? 'Account detail' : '');

  return (
    <div className="min-h-screen flex bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-2 focus:bg-surface">Skip to content</a>
      <aside className={clsx('no-print hidden lg:flex shrink-0 flex-col border-r border-line bg-surface sticky top-0 h-screen transition-[width] duration-200', collapsed ? 'w-16' : 'w-60')}>
        {brand(collapsed)}{nav(collapsed)}
        <a href="https://ko-fi.com/Q5L62AXQS2" target="_blank" rel="noopener noreferrer" title="Support me on Ko-fi"
          className="no-print mx-3 mb-2 inline-flex h-9 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold text-white shadow-sm hover:opacity-90" style={{ background: '#e8410e' }}>
          <img src="https://storage.ko-fi.com/cdn/cup-border.png" alt="" height={14} style={{ height: 14 }} />
          {!collapsed && 'Support me on Ko-fi'}
        </a>
        <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="m-3 h-9 flex items-center justify-center gap-2 rounded-ctl text-muted hover:text-fg hover:bg-primary-soft text-sm">
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Collapse</>}
        </button>
      </aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-hidden />
          <aside className="relative w-64 flex flex-col bg-surface border-r border-line">
            <button aria-label="Close menu" className="absolute right-3 top-4 text-muted" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
            {brand(false)}{nav(false)}
          </aside>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-14 flex items-center gap-3 px-3 sm:px-5 border-b border-line bg-surface/95 backdrop-blur">
          <span className="hidden md:block font-semibold shrink-0">{title}</span>
          <GlobalSearch />
          {ready && usesPeriod && <span className="hidden xl:inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft text-primary text-xs font-medium px-2.5 py-1" title="Active date filter">{label(range)}</span>}
          <div className="ml-auto flex items-center gap-1">
            <button onClick={toggle} className="h-9 w-9 grid place-items-center rounded-ctl text-muted hover:text-fg hover:bg-primary-soft"
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div ref={menuRef} className="relative">
              <button onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}
                      className="h-9 flex items-center gap-2 rounded-ctl px-2 text-sm hover:bg-primary-soft">
                <span className="h-6 w-6 rounded-full bg-primary text-on-primary grid place-items-center text-xs font-semibold">{(shown || '?')[0].toUpperCase()}</span>
                <span className="hidden sm:block max-w-[140px] truncate">{shown}</span><ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
              </button>
              {menu && (
                <div role="menu" className="absolute right-0 mt-1 w-56 card bg-elevated shadow-pop p-1 z-40">
                  <p className="px-3 py-2 text-xs text-muted truncate">Signed in as<br />{name && <span className="text-fg text-sm font-medium block truncate">{name}</span>}<span className={name ? 'text-xs' : 'text-fg text-sm'}>{email}</span></p>
                  <button role="menuitem" onClick={() => { setMenu(false); setDraft(name ?? ''); setProfile(true); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-ctl hover:bg-primary-soft"><UserPen className="h-4 w-4" aria-hidden />{name ? 'Edit display name' : 'Add display name'}</button>
                  <button role="menuitem" onClick={() => { setMenu(false); setConfirm(true); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-ctl hover:bg-primary-soft"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 p-3 pb-24 sm:p-6 sm:pb-24 lg:pb-6 max-w-[1600px] w-full mx-auto">
          <ErrorBoundary key={loc.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>

      {/* Phones and tablets: bottom tab bar */}
      <nav aria-label="Quick navigation" className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-surface/95 backdrop-blur grid grid-cols-5"
           style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {[{ to: '/', label: 'Home', icon: LayoutDashboard, end: true }, { to: '/anomalies', label: 'Anomalies', icon: ShieldAlert }, { to: '/transactions', label: 'Sales', icon: ListOrdered }, { to: '/compare', label: 'Compare', icon: GitCompareArrows }].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx('flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-medium transition-colors', isActive ? 'text-primary' : 'text-muted')}>
            {({ isActive }) => (<><span className={clsx('h-7 w-12 grid place-items-center rounded-full transition-colors', isActive && 'bg-primary-soft')}><n.icon className="h-5 w-5" aria-hidden /></span>{n.label}</>)}
          </NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-medium text-muted" aria-label="More pages">
          <span className="h-7 w-12 grid place-items-center"><Menu className="h-5 w-5" aria-hidden /></span>More
        </button>
      </nav>
      <Modal open={profile} onClose={() => setProfile(false)} title="Display name">
        <form onSubmit={(e) => { e.preventDefault(); void saveName(); }} className="space-y-4">
          <div><label htmlFor="dn" className="text-sm font-medium">Name shown in the header</label>
            <Input id="dn" className="mt-1" value={draft} maxLength={60} placeholder="e.g. Emmanuel Olmedillo" onChange={(e) => setDraft(e.target.value)} />
            <p className="text-xs text-muted mt-1.5">Saved to your sign-in account. Your email stays the same. Leave empty to show your email instead.</p></div>
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setProfile(false)}>Cancel</Button><Button type="submit" variant="primary" loading={saving}>Save</Button></div>
        </form>
      </Modal>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Sign out?">
        <p className="text-sm text-muted">You will need to sign in again to view the dashboard.</p>
        <div className="flex justify-end gap-2 mt-5">
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => { setConfirm(false); void signOut().then(() => toast.success('You have been signed out.')); }}>Sign out</Button>
        </div>
      </Modal>
    </div>
  );
}
