import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

interface Toast { id: number; kind: 'success' | 'error'; text: string }
const Ctx = createContext<{ success: (t: string) => void; error: (t: string) => void } | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++seq;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const value = useMemo(() => ({ success: (t: string) => push('success', t), error: (t: string) => push('error', t) }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="fixed bottom-20 lg:bottom-4 right-4 left-4 sm:left-auto z-[100] flex flex-col gap-2 sm:w-[380px]" role="region" aria-live="polite" aria-label="Notifications">
        {toasts.map((t) => (
          <div key={t.id} className="card shadow-pop flex items-start gap-2 p-3 text-sm bg-elevated" role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.kind === 'success'
              ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-success shrink-0" aria-hidden />
              : <AlertTriangle className="h-4 w-4 mt-0.5 text-danger shrink-0" aria-hidden />}
            <span className="flex-1">{t.text}</span>
            <button aria-label="Dismiss" className="text-muted hover:text-fg" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast outside provider');
  return c;
};
