import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { BookOpenCheck, CalendarRange, ChevronDown, Coffee, GitCompareArrows, Grid3x3, Percent, LayoutDashboard, ListOrdered, LogOut, Menu, UserPen, Moon, PanelLeftClose, PanelLeftOpen, Shapes, ShieldAlert, Sun, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useDateRange } from '@/contexts/DateRangeContext';
import { GlobalSearch } from '@/components/GlobalSearch';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Button, Input, Modal } from '@/components/ui';

const NAV_GROUPS = [
  {
    label: 'Analyze',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/anomalies', label: 'Anomaly Monitor', icon: ShieldAlert },
      { to: '/transactions', label: 'Transactions', icon: ListOrdered },
      { to: '/compare', label: 'Compare Periods', icon: GitCompareArrows },
      { to: '/discounts', label: 'Discounts', icon: Percent },
      { to: '/explore', label: 'Explore', icon: Grid3x3 },
    ],
  },
  {
    label: 'Course record',
    items: [
      { to: '/scenarios', label: 'Midterm Scenarios', icon: BookOpenCheck },
      { to: '/final', label: 'Midterm vs Final', icon: GitCompareArrows },
      { to: '/mining', label: 'Data Mining', icon: ShieldAlert },
      { to: '/dimensions', label: 'Dimensions', icon: Shapes },
    ],
  },
];
const NAV = NAV_GROUPS.flatMap((g) => g.items);

const read = () => { try { return localStorage.getItem('vcd-sidebar') === '1'; } catch { return false; } };

/** A star schema reduced to its three-line argument: one fact at the centre, dimensions around it. */
function StarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden>
      <rect x="9.25" y="9.25" width="5.5" height="5.5" rx="1.1" fill="currentColor" stroke="none" />
      <path d="M12 9.25V4.5M14.75 9.25l4.1-4.1M14.75 14.75l4.1 4.1M9.25 14.75l-4.1 4.1M9.25 9.25 5.15 5.15" opacity="0.6" />
      <circle cx="12" cy="3" r="1.45" />
      <circle cx="20" cy="4.5" r="1.45" />
      <circle cx="20" cy="19.5" r="1.45" />
      <circle cx="4" cy="19.5" r="1.45" />
      <circle cx="4" cy="4.5" r="1.45" />
    </svg>
  );
}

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
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-2.5 py-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="mb-5 last:mb-0">
          {!slim && <p className="px-2.5 pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-rail-muted">{group.label}</p>}
          {slim && <div className="mx-2 mb-2 border-t border-rail-line" aria-hidden />}
          <div className="space-y-0.5">
            {group.items.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)} title={slim ? n.label : undefined}
                       className={({ isActive }) => clsx('rail-link group flex items-center gap-3 rounded-ctl px-2.5 py-2 text-[13px] font-medium transition-colors',
                         slim && 'justify-center px-0', isActive ? 'bg-white/[0.08] text-rail-fg' : 'text-rail-muted hover:bg-white/[0.04] hover:text-rail-fg')}>
                {({ isActive }) => (<>
                  <n.icon className={clsx('h-4 w-4 shrink-0 transition-colors', isActive ? 'text-rail-accent' : 'text-rail-muted group-hover:text-rail-fg')} aria-hidden />
                  {slim ? <span className="sr-only">{n.label}</span> : <span className="truncate">{n.label}</span>}
                </>)}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
  const brand = (slim: boolean) => (
    <div className={clsx('flex items-center gap-2.5 h-16 border-b border-rail-line shrink-0', slim ? 'justify-center px-2' : 'px-4')}>
      <div onClick={logoTap} title="Vanguard Commercial Distribution" className="relative grid h-8 w-8 shrink-0 cursor-pointer select-none place-items-center rounded-[9px] bg-primary text-on-primary">
        <StarMark className="h-[18px] w-[18px]" />
        {slim && <span className="sr-only">Vanguard</span>}
        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-signal ring-2 ring-rail" aria-hidden />
      </div>
      {!slim && <span className="min-w-0 leading-tight">
        <span className="block truncate font-display text-[14px] font-semibold tracking-[-0.01em] text-rail-fg">Vanguard</span>
        <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-[0.14em] text-rail-muted">Commercial Distribution</span>
      </span>}
    </div>
  );
  const title = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))?.label ?? (loc.pathname.startsWith('/records') ? 'Record detail' : loc.pathname.startsWith('/accounts') ? 'Account detail' : '');

  return (
    <div className="min-h-screen flex bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-2 focus:bg-surface">Skip to content</a>
      <aside className={clsx('no-print hidden lg:flex shrink-0 flex-col bg-rail text-rail-fg border-r border-rail-line sticky top-0 h-screen transition-[width] duration-200', collapsed ? 'w-[68px]' : 'w-[248px]')}>
        {brand(collapsed)}{nav(collapsed)}
        <div className="px-2.5 pb-3 space-y-2">
          {!collapsed && (
            <div className="rounded-ctl border border-rail-line bg-white/[0.03] px-3 py-2.5">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-rail-muted">
                <span className="live-dot" aria-hidden />Read-only warehouse
              </p>
              <p className="mt-1.5 text-[11px] leading-4 text-rail-muted/80">16,000 sales lines · six star-schema tables</p>
            </div>
          )}
          <a href="https://ko-fi.com/Q5L62AXQS2" target="_blank" rel="noopener noreferrer" title="Support me on Ko-fi"
             aria-label={collapsed ? 'Support me on Ko-fi' : undefined}
             className="rail-link no-print inline-flex h-8 w-full items-center justify-center gap-2 rounded-ctl border border-rail-line px-2.5 text-[11.5px] font-medium text-rail-muted transition-colors hover:border-rail-accent/35 hover:bg-white/[0.04] hover:text-rail-fg">
            <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {!collapsed && 'Support on Ko-fi'}
          </a>
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className={clsx('rail-link flex h-8 w-full items-center gap-2 rounded-ctl text-[12px] text-rail-muted hover:bg-white/[0.04] hover:text-rail-fg', collapsed ? 'justify-center' : 'px-2.5')}>
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Collapse rail</>}
          </button>
        </div>
      </aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={() => setOpen(false)} aria-hidden />
          <aside className="relative w-64 flex flex-col bg-rail text-rail-fg border-r border-rail-line">
            <button aria-label="Close menu" className="absolute right-3 top-4 z-10 grid h-8 w-8 place-items-center rounded-md text-rail-muted hover:bg-white/10 hover:text-rail-fg" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
            {brand(false)}{nav(false)}
            <div className="border-t border-rail-line p-3">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-rail-muted"><span className="live-dot" aria-hidden />Read-only warehouse · live SQL</p>
              <a href="https://ko-fi.com/Q5L62AXQS2" target="_blank" rel="noopener noreferrer" title="Support me on Ko-fi"
                 className="rail-link mt-2.5 inline-flex h-8 w-full items-center justify-center gap-2 rounded-ctl border border-rail-line text-[11.5px] font-medium text-rail-muted transition-colors hover:border-rail-accent/35 hover:bg-white/[0.04] hover:text-rail-fg">
                <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden />Support on Ko-fi
              </a>
            </div>
          </aside>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-14 flex items-center gap-3 px-3 sm:px-5 border-b border-line bg-surface/85 backdrop-blur-md">
          <span className="hidden md:block shrink-0 text-[13px] font-semibold tracking-tight">{title}</span>
          <GlobalSearch />
          {ready && usesPeriod && <span className="hidden xl:inline-flex shrink-0 items-center gap-1.5 rounded-ctl border border-line bg-alt px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted" title="Active date filter">
            <CalendarRange className="h-3 w-3 text-primary" aria-hidden />{label(range)}
          </span>}
          <div className="ml-auto flex items-center gap-1">
            <button onClick={toggle} className="grid h-8 w-8 place-items-center rounded-ctl border border-transparent text-muted transition-colors hover:border-line hover:bg-alt hover:text-fg"
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div ref={menuRef} className="relative">
              <button onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}
                      className="h-8 flex items-center gap-2 rounded-ctl px-1.5 text-sm transition-colors hover:bg-alt">
                <span className="grid h-6 w-6 place-items-center rounded-md bg-primary font-mono text-[10px] font-semibold text-on-primary">{(shown || '?')[0].toUpperCase()}</span>
                <span className="hidden sm:block max-w-[140px] truncate text-[13px]">{shown}</span><ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
              </button>
              {menu && (
                <div role="menu" className="absolute right-0 mt-1 w-60 card bg-elevated shadow-pop p-1 z-40">
                  <p className="px-3 py-2.5 text-[11px] text-muted truncate">Signed in as<br />{name && <span className="text-fg text-[13px] font-medium block truncate">{name}</span>}<span className={name ? 'text-[11px]' : 'text-fg text-[13px]'}>{email}</span></p>
                  <div className="my-1 border-t border-line" aria-hidden />
                  <button role="menuitem" onClick={() => { setMenu(false); setDraft(name ?? ''); setProfile(true); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-[13px] rounded-ctl hover:bg-alt"><UserPen className="h-4 w-4 text-muted" aria-hidden />{name ? 'Edit display name' : 'Add display name'}</button>
                  <button role="menuitem" onClick={() => { setMenu(false); setConfirm(true); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-[13px] rounded-ctl hover:bg-alt"><LogOut className="h-4 w-4 text-muted" aria-hidden />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 p-3 pb-24 sm:p-6 sm:pb-24 lg:px-8 lg:py-7 lg:pb-8 max-w-[1680px] w-full mx-auto">
          <ErrorBoundary key={loc.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>

      {/* Phones and tablets: bottom tab bar */}
      <nav aria-label="Quick navigation" className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md grid grid-cols-5"
           style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {[{ to: '/', label: 'Home', icon: LayoutDashboard, end: true }, { to: '/anomalies', label: 'Anomalies', icon: ShieldAlert }, { to: '/transactions', label: 'Sales', icon: ListOrdered }, { to: '/compare', label: 'Compare', icon: GitCompareArrows }].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx('flex flex-col items-center justify-center gap-0.5 h-14 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors', isActive ? 'text-primary' : 'text-muted')}>
            {({ isActive }) => (<><span className={clsx('h-7 w-12 grid place-items-center rounded-ctl transition-colors', isActive && 'bg-primary-soft')}><n.icon className="h-[18px] w-[18px]" aria-hidden /></span>{n.label}</>)}
          </NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex flex-col items-center justify-center gap-0.5 h-14 font-mono text-[9px] uppercase tracking-[0.08em] text-muted" aria-label="More pages">
          <span className="h-7 w-12 grid place-items-center"><Menu className="h-[18px] w-[18px]" aria-hidden /></span>More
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
