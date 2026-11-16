import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Activity, Boxes, FileText, LayoutDashboard, LogOut, Menu, Moon, Package, Settings, ShieldAlert, Sun, Truck, Users, UserCog, Wallet, Factory, HeartPulse, X, ShoppingCart } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { GlobalSearch } from '@/components/GlobalSearch';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Badge } from '@/components/ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/anomalies', label: 'Anomaly Center', icon: ShieldAlert },
  { to: '/orders', label: 'Orders', icon: ShoppingCart },
  { to: '/products', label: 'Products & Inventory', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/suppliers', label: 'Suppliers', icon: Factory },
  { to: '/transactions', label: 'Transactions', icon: Wallet },
  { to: '/shipments', label: 'Shipments', icon: Truck },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/users', label: 'Users', icon: UserCog, admin: true },
  { to: '/settings', label: 'Settings', icon: Settings, admin: true },
  { to: '/health', label: 'System Health', icon: HeartPulse, admin: true },
];

export function AppLayout() {
  const { profile, isAdmin, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const items = NAV.filter((n) => !n.admin || isAdmin);

  const nav = (
    <nav aria-label="Main" className="flex-1 overflow-y-auto p-3 space-y-0.5">
      {items.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
                 className={({ isActive }) => clsx('flex items-center gap-3 rounded-ctl px-3 py-2 text-sm font-medium transition-colors',
                   isActive ? 'bg-primary-soft text-primary' : 'text-muted hover:text-fg hover:bg-primary-soft/60')}>
          <n.icon className="h-4 w-4 shrink-0" aria-hidden />{n.label}
        </NavLink>
      ))}
    </nav>
  );
  const brand = (
    <div className="flex items-center gap-2 px-4 h-14 border-b border-line">
      <div className="h-7 w-7 rounded-md bg-primary text-on-primary grid place-items-center"><Boxes className="h-4 w-4" aria-hidden /></div>
      <span className="font-semibold tracking-tight">Vanguard</span>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-2 focus:bg-surface">Skip to content</a>
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-line bg-surface sticky top-0 h-screen">{brand}{nav}</aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-hidden />
          <aside className="relative w-64 flex flex-col bg-surface border-r border-line">
            <button aria-label="Close menu" className="absolute right-3 top-4 text-muted" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
            {brand}{nav}
          </aside>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 flex items-center gap-3 px-3 sm:px-5 border-b border-line bg-surface/95 backdrop-blur">
          <button className="lg:hidden text-muted" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            <button onClick={toggle} className="h-9 w-9 grid place-items-center rounded-ctl text-muted hover:text-fg hover:bg-primary-soft"
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="hidden sm:flex flex-col items-end leading-tight">
              <span className="text-sm font-medium max-w-[160px] truncate">{profile?.full_name || profile?.email}</span>
              <Badge tone="info" icon={<Activity className="h-3 w-3" aria-hidden />}>{profile?.role}</Badge>
            </div>
            <button onClick={() => void signOut()} className="h-9 w-9 grid place-items-center rounded-ctl text-muted hover:text-fg hover:bg-primary-soft" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main id="main" className="flex-1 p-3 sm:p-6 max-w-[1600px] w-full mx-auto">
          <ErrorBoundary key={loc.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
