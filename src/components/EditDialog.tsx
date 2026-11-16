import { useState } from 'react';
import { z } from 'zod';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { friendlyError } from '@/lib/errors';

export type FieldDef =
  | { name: string; label: string; type: 'text' | 'email' | 'textarea'; required?: boolean; max?: number }
  | { name: string; label: string; type: 'number'; required?: boolean; min?: number; max?: number; step?: number; integer?: boolean }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; required?: boolean }
  | { name: string; label: string; type: 'date'; required?: boolean }
  | { name: string; label: string; type: 'checkbox' };

function schemaFor(fields: FieldDef[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    switch (f.type) {
      case 'text': case 'textarea': {
        let s = z.string().trim().max(f.max ?? 500, `Max ${f.max ?? 500} characters`);
        if (f.required) s = s.min(1, 'Required');
        shape[f.name] = s;
        break;
      }
      case 'email': {
        shape[f.name] = f.required ? z.string().trim().email('Enter a valid email') : z.string().trim().email('Enter a valid email').or(z.literal(''));
        break;
      }
      case 'number': {
        let n = z.number({ invalid_type_error: 'Enter a number' });
        if (f.integer) n = n.int('Whole numbers only');
        if (f.min != null) n = n.min(f.min, `Minimum ${f.min}`);
        if (f.max != null) n = n.max(f.max, `Maximum ${f.max}`);
        shape[f.name] = n;
        break;
      }
      case 'select': shape[f.name] = z.string().refine((v) => f.options.some((o) => o.value === v), 'Choose a value'); break;
      case 'date': shape[f.name] = f.required ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date') : z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Choose a date'); break;
      case 'checkbox': shape[f.name] = z.boolean(); break;
    }
  }
  return z.object(shape);
}

export function EditDialog({ open, onClose, title, fields, initial, onSave, submitLabel = 'Save changes' }: {
  open: boolean; onClose: () => void; title: string; fields: FieldDef[];
  initial: Record<string, unknown>; onSave: (values: Record<string, unknown>) => Promise<void>; submitLabel?: string;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => ({ ...initial }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schemaFor(fields).safeParse(values);
    if (!parsed.success) {
      const m: Record<string, string> = {};
      for (const i of parsed.error.issues) m[String(i.path[0])] = i.message;
      setErrors(m); return;
    }
    setErrors({}); setFormError(''); setBusy(true);
    try { await onSave(parsed.data); onClose(); }
    catch (err) { setFormError(friendlyError(err)); }
    finally { setBusy(false); }
  }
  const set = (n: string, v: unknown) => setValues((x) => ({ ...x, [n]: v }));

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {fields.map((f) => {
          const id = `f-${f.name}`;
          const v = values[f.name];
          return (
            <Field key={f.name} label={f.label} htmlFor={id} error={errors[f.name]}>
              {f.type === 'textarea' && <textarea id={id} className="ctl min-h-[90px]" value={String(v ?? '')} onChange={(e) => set(f.name, e.target.value)} />}
              {(f.type === 'text' || f.type === 'email' || f.type === 'date') && <Input id={id} type={f.type} value={String(v ?? '')} onChange={(e) => set(f.name, e.target.value)} />}
              {f.type === 'number' && <Input id={id} type="number" step={f.step ?? (f.integer ? 1 : 0.01)} value={v == null ? '' : String(v)} onChange={(e) => set(f.name, e.target.value === '' ? NaN : Number(e.target.value))} />}
              {f.type === 'select' && <Select id={id} value={String(v ?? '')} onChange={(e) => set(f.name, e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}
              {f.type === 'checkbox' && <label className="flex items-center gap-2 text-sm"><input id={id} type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={Boolean(v)} onChange={(e) => set(f.name, e.target.checked)} />Enabled</label>}
            </Field>
          );
        })}
        {formError && <p className="text-sm text-danger" role="alert">{formError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
