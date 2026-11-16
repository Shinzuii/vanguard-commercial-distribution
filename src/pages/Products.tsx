import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect } from '@/components/FilterSelect';
import { EditDialog, type FieldDef } from '@/components/EditDialog';
import { Badge, Button, PageHeader } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { rpc, updateRow } from '@/lib/mutations';
import { int, money } from '@/lib/format';
import { AlertTriangle } from 'lucide-react';

interface Row { id: string; sku: string; name: string; category: string; supplier_name: string | null; unit_price: number; unit_cost: number; stock_quantity: number; reorder_level: number; is_active: boolean; stock_value: number; is_low_stock: boolean; margin_pct: number }
const spec: TableSpec = { from: 'v_products_inventory', select: '*', searchCols: ['sku', 'name', 'category', 'supplier_name'], defaultSort: { col: 'sku', asc: true }, tiebreak: 'id' };
const CATS = ['Beverages', 'Snacks & Confectionery', 'Dairy & Frozen', 'Household Supplies', 'Personal Care', 'Office Supplies', 'Packaging & Pallets', 'Health & Wellness', 'Electronics Accessories', 'Industrial Equipment'];

export default function Products() {
  const { isAdmin } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [cat, setCat] = useState(''); const [stock, setStock] = useState(''); const [active, setActive] = useState('');
  const [editRow, setEditRow] = useState<Row | null>(null); const [adjRow, setAdjRow] = useState<Row | null>(null);
  const filters: Filter[] = [
    { col: 'category', op: 'eq', value: cat }, { col: 'is_low_stock', op: 'eq', value: stock === 'low' ? true : '' },
    { col: 'stock_quantity', op: 'lt', value: stock === 'negative' ? 0 : '' }, { col: 'is_active', op: 'eq', value: active === '' ? '' : active === 'yes' },
  ];
  const table = useTable<Row>(spec, filters);
  const done = async () => { await qc.invalidateQueries(); };
  const cols: Column<Row>[] = [
    { key: 'sku', header: 'SKU', sort: 'sku', cell: (r) => <span className="font-medium">{r.sku}</span>, csv: (r) => r.sku },
    { key: 'n', header: 'Product', sort: 'name', cell: (r) => r.name, csv: (r) => r.name },
    { key: 'c', header: 'Category', sort: 'category', cell: (r) => r.category, csv: (r) => r.category },
    { key: 's', header: 'Supplier', sort: 'supplier_name', cell: (r) => r.supplier_name ?? '—', csv: (r) => r.supplier_name },
    { key: 'p', header: 'Price', sort: 'unit_price', align: 'right', cell: (r) => money(r.unit_price), csv: (r) => r.unit_price },
    { key: 'co', header: 'Cost', sort: 'unit_cost', align: 'right', cell: (r) => money(r.unit_cost), csv: (r) => r.unit_cost },
    { key: 'st', header: 'Stock', sort: 'stock_quantity', align: 'right', csv: (r) => r.stock_quantity,
      cell: (r) => r.stock_quantity < 0 ? <Badge tone="danger" icon={<AlertTriangle className="h-3 w-3" aria-hidden />}>{int(r.stock_quantity)} negative</Badge>
        : r.is_low_stock ? <Badge tone="warning" icon={<AlertTriangle className="h-3 w-3" aria-hidden />}>{int(r.stock_quantity)} low</Badge> : int(r.stock_quantity) },
    { key: 'rl', header: 'Reorder at', sort: 'reorder_level', align: 'right', cell: (r) => int(r.reorder_level), csv: (r) => r.reorder_level },
    { key: 'v', header: 'Stock value', sort: 'stock_value', align: 'right', cell: (r) => money(r.stock_value), csv: (r) => r.stock_value },
    { key: 'a', header: 'Active', cell: (r) => (r.is_active ? 'Yes' : 'No'), csv: (r) => (r.is_active ? 'yes' : 'no') },
    ...(isAdmin ? [{ key: 'act', header: 'Actions', cell: (r: Row) => (
      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" onClick={() => setEditRow(r)}>Edit</Button><Button size="sm" onClick={() => setAdjRow(r)}>Adjust stock</Button>
      </div>) } as Column<Row>] : []),
  ];
  const editFields: FieldDef[] = [
    { name: 'name', label: 'Name', type: 'text', required: true, max: 120 },
    { name: 'category', label: 'Category', type: 'select', options: CATS.map((c) => ({ value: c, label: c })) },
    { name: 'unit_price', label: 'Unit price', type: 'number', min: 0.01 }, { name: 'unit_cost', label: 'Unit cost', type: 'number', min: 0 },
    { name: 'reorder_level', label: 'Reorder level', type: 'number', min: 0, integer: true }, { name: 'is_active', label: 'Active', type: 'checkbox' },
  ];
  return (
    <>
      <PageHeader title="Products & Inventory" description="Stock is maintained by an append-only inventory ledger. Use “Adjust stock” to record a correction with a reason." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="products" searchPlaceholder="Search SKU, name, category, supplier…"
        hasActiveFilters={!!(cat || stock || active)} onClear={() => { setCat(''); setStock(''); setActive(''); }}
        filters={<>
          <FilterSelect label="Category" value={cat} onChange={setCat} options={CATS.map((c) => ({ value: c, label: c }))} />
          <FilterSelect label="Stock" value={stock} onChange={setStock} options={[{ value: 'low', label: 'Low (≤ reorder)' }, { value: 'negative', label: 'Negative' }]} />
          <FilterSelect label="Active" value={active} onChange={setActive} options={[{ value: 'yes', label: 'Active' }, { value: 'no', label: 'Inactive' }]} />
        </>} />
      {editRow && <EditDialog open onClose={() => setEditRow(null)} title={`Edit ${editRow.sku}`} fields={editFields}
        initial={{ name: editRow.name, category: editRow.category, unit_price: editRow.unit_price, unit_cost: editRow.unit_cost, reorder_level: editRow.reorder_level, is_active: editRow.is_active }}
        onSave={async (v) => { await updateRow('products', editRow.id, v); toast.success('Product updated.'); await done(); }} />}
      {adjRow && <EditDialog open onClose={() => setAdjRow(null)} title={`Adjust stock — ${adjRow.sku} (now ${adjRow.stock_quantity})`} submitLabel="Record adjustment"
        fields={[{ name: 'delta', label: 'Change in units (negative to remove)', type: 'number', integer: true, min: -100000, max: 100000 }, { name: 'reason', label: 'Reason (min 5 characters)', type: 'text', required: true, max: 200 }]}
        initial={{ delta: 0, reason: '' }}
        onSave={async (v) => { if (v.delta === 0) throw new Error('Enter a non-zero quantity.'); await rpc('adjust_inventory', { p_product_id: adjRow.id, p_delta: v.delta, p_reason: v.reason }); toast.success('Stock adjusted.'); await done(); }} />}
    </>
  );
}
