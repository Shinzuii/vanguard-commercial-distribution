import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, type Column } from '@/components/DataTable';
import { DateRangePicker } from '@/components/DateRangePicker';
import { FilterSelect, useDimOptions } from '@/components/DimFilters';
import { Bookmark, Trash2 } from 'lucide-react';
import { Button, Input, Modal, PageHeader, Select } from '@/components/ui';
import { useToast } from '@/contexts/ToastContext';
import { useDateRange } from '@/contexts/DateRangeContext';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { money } from '@/lib/format';

export interface SaleRow {
  sales_id: number; time_key: number; month_year: string; month_name: string; prod_key: number; prod_grp_desc: string; prod_desc: string;
  region_key: number; region_desc: string; account_key: number; account_desc: string; vend_key: number; vendor_desc: string;
  net_sales: number; gross_sales: number; discount: number;
}

interface Saved { name: string; query: string }
const KEY = 'vcd-saved-filters';
const loadSaved = (): Saved[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x?.name === 'string' && typeof x?.query === 'string') : []; } catch { return []; } };
const storeSaved = (v: Saved[]) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable */ } };

const PARAMS = ['account_key', 'vend_key', 'region_key', 'prod_key', 'prod_grp_desc', 'region_desc', 'vendor_desc', 'account_desc', 'prod_desc'] as const;

export default function Transactions() {
  const { range } = useDateRange();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const opts = useDimOptions();
  const o = opts.data;
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

  const filters = useMemo<Filter[]>(() => PARAMS.map((k) => ({ col: k, op: 'eq' as const, value: sp.get(k) ?? '' })), [sp]);
  const spec = useMemo<TableSpec>(() => ({
    from: 'bi_sales_detail', rpc: { fn: 'bi_sales_detail', args: { p_from: range.from, p_to: range.to } },
    select: '*', searchCols: ['account_desc', 'prod_desc', 'prod_grp_desc', 'vendor_desc', 'region_desc'], idCol: 'sales_id',
    defaultSort: { col: 'sales_id', asc: true },
  }), [range.from, range.to]);
  const table = useTable<SaleRow>(spec, filters);
  const active = PARAMS.some((k) => sp.get(k));
  const toast = useToast();
  const [saved, setSaved] = useState<Saved[]>(loadSaved);
  const [dlg, setDlg] = useState(false);
  const [nm, setNm] = useState('');
  const [sel, setSel] = useState('');
  const nameOf = (k: string, v: string) => {
    const find = (arr?: { value: string; label: string }[]) => arr?.find((x) => x.value === v)?.label ?? v;
    return { account_key: find(o?.accounts), vend_key: find(o?.vendors), region_key: find(o?.regions), prod_key: find(o?.products) }[k as 'account_key'] ?? v;
  };
  const LABEL: Record<string, string> = { account_key: 'Account', account_desc: 'Account', vend_key: 'Vendor', vendor_desc: 'Vendor', region_key: 'Region', region_desc: 'Region', prod_key: 'Product', prod_desc: 'Product', prod_grp_desc: 'Group' };
  const chips = PARAMS.filter((k) => sp.get(k)).map((k) => ({ label: `${LABEL[k]}: ${nameOf(k, sp.get(k)!)}`, onRemove: () => set(k, '') }));
  const current = PARAMS.filter((k) => sp.get(k)).map((k) => `${k}=${encodeURIComponent(sp.get(k)!)}`).join('&');
  const save = () => {
    const name = nm.trim().slice(0, 40); if (!name) return;
    const next = [...saved.filter((x) => x.name !== name), { name, query: current }]; setSaved(next); storeSaved(next); setDlg(false); setNm(''); toast.success(`Saved filter “${name}”.`);
  };
  const remove = () => { const next = saved.filter((x) => x.name !== sel); setSaved(next); storeSaved(next); setSel(''); toast.success('Saved filter deleted.'); };
  const apply = (name: string) => { setSel(name); const f = saved.find((x) => x.name === name); if (f) setSp(new URLSearchParams(f.query), { replace: true }); };

  const cols: Column<SaleRow>[] = [
    { key: 'id', header: 'Sales ID', sort: 'sales_id', cell: (r) => r.sales_id, csv: (r) => r.sales_id },
    { key: 'm', header: 'Month', sort: 'time_key', cell: (r) => `${r.month_name.slice(0, 3)} ${r.month_year.slice(3)}`, csv: (r) => r.month_year },
    { key: 'a', header: 'Account', sort: 'account_desc', cell: (r) => r.account_desc, csv: (r) => r.account_desc },
    { key: 'g', header: 'Product group', hideOnPhone: true, sort: 'prod_grp_desc', cell: (r) => r.prod_grp_desc, csv: (r) => r.prod_grp_desc },
    { key: 'p', header: 'Product', sort: 'prod_desc', cell: (r) => r.prod_desc, csv: (r) => r.prod_desc },
    { key: 'r', header: 'Region', hideOnPhone: true, sort: 'region_desc', cell: (r) => r.region_desc, csv: (r) => r.region_desc },
    { key: 'v', header: 'Vendor', hideOnPhone: true, sort: 'vendor_desc', cell: (r) => r.vendor_desc, csv: (r) => r.vendor_desc },
    { key: 'n', header: 'Net sales', sort: 'net_sales', align: 'right', cell: (r) => money(r.net_sales), csv: (r) => r.net_sales },
    { key: 'gs', header: 'Gross sales', sort: 'gross_sales', align: 'right', cell: (r) => money(r.gross_sales), csv: (r) => r.gross_sales },
  ];

  return (
    <>
      <PageHeader title="Transactions" description="Every sales line in sales_fact, joined to its dimensions. Click a row for the full record." actions={<DateRangePicker />} />
      <DataTable table={table} columns={cols} rowKey={(r) => String(r.sales_id)} onRowClick={(r) => nav(`/records/${r.sales_id}`)}
        searchPlaceholder="Search account, product, vendor, region or sales ID" exportName="transactions"
        chips={chips} hasActiveFilters={active} onClear={() => setSp({}, { replace: true })}
        toolbarExtra={<>
          <Select aria-label="Saved filters" className="!w-auto h-8 max-w-[160px]" value={sel} onChange={(e) => apply(e.target.value)}>
            <option value="">Saved filters{saved.length ? '' : ' (none)'}</option>{saved.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}</Select>
          {sel && <Button size="sm" variant="ghost" aria-label="Delete saved filter" onClick={remove}><Trash2 className="h-4 w-4" /></Button>}
          <Button size="sm" disabled={!active} onClick={() => setDlg(true)} title={active ? undefined : 'Choose at least one filter first'}><Bookmark className="h-4 w-4" aria-hidden />Save filters</Button></>}
        emptyTitle="No transactions match" emptyHint="Nothing matches these filters in the selected months. Clear a filter chip or widen the date range."
        filters={<>
          <FilterSelect label="Group" value={sp.get('prod_grp_desc') ?? ''} onChange={(v) => set('prod_grp_desc', v)} options={o?.groups ?? []} />
          <FilterSelect label="Region" value={sp.get('region_key') ?? ''} onChange={(v) => set('region_key', v)} options={o?.regions ?? []} />
          <FilterSelect label="Account" value={sp.get('account_key') ?? ''} onChange={(v) => set('account_key', v)} options={o?.accounts ?? []} />
          <FilterSelect label="Vendor" value={sp.get('vend_key') ?? ''} onChange={(v) => set('vend_key', v)} options={o?.vendors ?? []} />
          {sp.get('prod_key') && <FilterSelect label="Product" value={sp.get('prod_key') ?? ''} onChange={(v) => set('prod_key', v)} options={o?.products ?? []} />}
        </>} />
      <Modal open={dlg} onClose={() => setDlg(false)} title="Save current filters">
        <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
          <Input aria-label="Name for this filter" placeholder="e.g. Pacific Rim furniture" value={nm} maxLength={40} onChange={(e) => setNm(e.target.value)} />
          <p className="text-xs text-muted">Saved in this browser only.</p>
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setDlg(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!nm.trim()}>Save</Button></div>
        </form>
      </Modal>
    </>
  );
}
