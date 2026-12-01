import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { AlertTriangle, Inbox, Loader2, RefreshCw, X, ArrowDown, ArrowUp, Minus, OctagonAlert, CircleAlert, Info, ShieldAlert } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }>(
  ({ variant = 'secondary', loading, size = 'md', className, children, disabled, ...p }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-ctl font-medium text-sm transition duration-150 disabled:opacity-60 disabled:cursor-not-allowed select-none active:translate-y-px',
        size === 'sm' ? 'h-9 sm:h-8 px-2.5' : 'h-10 sm:h-9 px-3.5',
        variant === 'primary' && 'bg-primary text-on-primary shadow-[0_1px_2px_rgb(0_0_0/0.14)] hover:bg-primary-hover',
        variant === 'secondary' && 'bg-surface border border-line text-fg hover:border-primary/40 hover:bg-alt',
        variant === 'ghost' && 'text-muted hover:text-fg hover:bg-alt',
        variant === 'danger' && 'bg-danger text-on-primary hover:opacity-90',
        className,
      )}
      {...p}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={clsx('ctl', className)} {...p} />
));
Input.displayName = 'Input';

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={clsx('ctl pr-8', className)} {...p}>{children}</select>;
}

export function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor?: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-muted mt-1">{hint}</p>}
      {error && <p className="text-xs text-danger mt-1" role="alert">{error}</p>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton', className)} aria-hidden />;
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4 text-muted">
      <span className="grid h-10 w-10 place-items-center rounded-full border border-line bg-alt mb-3">
        <Inbox className="h-4 w-4" aria-hidden />
      </span>
      <p className="font-medium text-fg">{title}</p>
      {hint && <p className="text-sm mt-1 max-w-sm">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4" role="alert">
      <span className="grid h-10 w-10 place-items-center rounded-full border border-danger/25 bg-danger-soft mb-3 text-danger">
        <AlertTriangle className="h-4 w-4" aria-hidden />
      </span>
      <p className="font-medium">We couldn't load this</p>
      <p className="text-sm text-muted mt-1 max-w-sm">{message ?? 'Please try again.'}</p>
      {onRetry && <Button className="mt-4" onClick={onRetry}><RefreshCw className="h-4 w-4" aria-hidden />Retry</Button>}
    </div>
  );
}

const TONES: Record<string, string> = {
  neutral: 'bg-alt text-muted border-line',
  info: 'bg-info-soft text-info border-info/30',
  success: 'bg-success-soft text-success border-success/30',
  warning: 'bg-warning-soft text-warning border-warning/30',
  danger: 'bg-danger-soft text-danger border-danger/30',
};
export function Badge({ tone = 'neutral', children, icon }: { tone?: keyof typeof TONES; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap', TONES[tone])}>
      {icon}{children}
    </span>
  );
}

/** Severity is always conveyed by icon + text as well as colour. */
export function SeverityBadge({ severity }: { severity: string }) {
  const cfg: Record<string, { tone: keyof typeof TONES; icon: ReactNode }> = {
    critical: { tone: 'danger', icon: <OctagonAlert className="h-3 w-3" aria-hidden /> },
    high: { tone: 'danger', icon: <ShieldAlert className="h-3 w-3" aria-hidden /> },
    medium: { tone: 'warning', icon: <CircleAlert className="h-3 w-3" aria-hidden /> },
    low: { tone: 'info', icon: <Info className="h-3 w-3" aria-hidden /> },
  };
  const c = cfg[severity] ?? { tone: 'neutral' as const, icon: null };
  return <Badge tone={c.tone} icon={c.icon}>{severity.charAt(0).toUpperCase() + severity.slice(1)}</Badge>;
}

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  delivered: 'success', completed: 'success', paid: 'success', resolved: 'success', active: 'success', healthy: 'success',
  shipped: 'info', in_transit: 'info', processing: 'info', confirmed: 'info', investigating: 'info',
  pending: 'warning', partial: 'warning', delayed: 'warning', on_hold: 'warning', unpaid: 'warning', new: 'warning', warning: 'warning', overpaid: 'warning',
  cancelled: 'danger', failed: 'danger', returned: 'danger', inactive: 'danger', refund: 'neutral', dismissed: 'neutral', not_applicable: 'neutral', not_checked: 'neutral',
};
export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-muted">—</span>;
  return <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</Badge>;
}

export function Delta({ value, goodWhen = 'up', suffix = '% vs prev. period', size = 'sm', className }: { value: number | null; goodWhen?: 'up' | 'down'; suffix?: string; size?: 'sm' | 'md'; className?: string }) {
  const type = size === 'md' ? 'text-[13px]' : 'text-xs';
  if (value == null) return <span className={clsx(type, 'text-muted', className)}>No prior data</span>;
  if (Math.abs(value) < 0.05) return <span className={clsx('inline-flex items-center gap-1 text-muted', type, className)}><Minus className="h-3 w-3" aria-hidden />0{suffix}</span>;
  const up = value > 0;
  const good = (goodWhen === 'up') === up;
  return (
    <span className={clsx('inline-flex items-center gap-1 font-medium', type, good ? 'text-success' : 'text-danger', className)}>
      {up ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}
      <span className="sr-only">{good ? 'Favourable' : 'Unfavourable'}: </span>
      {Math.abs(value).toFixed(1)}{suffix}
    </span>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the focus effect on every render (that stole focus while typing).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => (ref.current?.querySelector<HTMLElement>('input, select, textarea, .modal-body button') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus(), 0);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="presentation">
      <div className="modal-backdrop absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
           className={clsx('modal-panel relative card bg-elevated shadow-pop w-full max-h-[92vh] overflow-y-auto rounded-b-none sm:rounded-b-card', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line sticky top-0 bg-elevated z-10">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <button aria-label="Close dialog" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-alt hover:text-fg"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 modal-body">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions, crumbs, meta }: { title: string; description?: string; actions?: ReactNode; crumbs?: { label: string; to?: string }[]; meta?: ReactNode }) {
  return (
    <div className="mb-6">
      {crumbs && (
        <nav aria-label="Breadcrumb" className="text-muted mb-2 flex flex-wrap items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em]">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className="text-line-strong">/</span>}
              {c.to ? <Link className="hover:text-primary hover:underline" to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-line pb-5">
        <div className="min-w-0">
          <h1 className="font-display text-[27px] sm:text-[32px] font-semibold leading-[1.06] tracking-[-0.025em] text-balance">{title}</h1>
          {description && <p className="text-sm leading-6 text-muted mt-2 max-w-3xl">{description}</p>}
          {meta && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">{meta}</div>}
        </div>
        {actions && <div className="no-print flex flex-wrap items-center gap-2 w-full sm:w-auto">{actions}</div>}
      </div>
    </div>
  );
}

export function Section({ title, description, actions, children, className }: { title?: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('card overflow-hidden', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-line">
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold tracking-tight">{title}</h2>}
            {description && <p className="text-xs text-muted mt-0.5">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function KeyValue({ items }: { items: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
      {items.map((i) => (
        <div key={i.k} className="min-w-0">
          <dt className="text-xs text-muted">{i.k}</dt>
          <dd className="font-medium break-words">{i.v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
