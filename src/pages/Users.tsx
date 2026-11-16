import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterSelect, opts } from '@/components/FilterSelect';
import { EditDialog } from '@/components/EditDialog';
import { Button, PageHeader, StatusBadge } from '@/components/ui';
import { useTable, type Filter, type TableSpec } from '@/hooks/useTable';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { updateRow } from '@/lib/mutations';
import { dateTime } from '@/lib/format';

interface Row { id: string; email: string; full_name: string | null; role: string; is_active: boolean; created_at: string }
const spec: TableSpec = { from: 'profiles', select: 'id,email,full_name,role,is_active,created_at', searchCols: ['email', 'full_name'], defaultSort: { col: 'created_at', asc: false }, tiebreak: 'id' };

export default function Users() {
  const { profile } = useAuth(); const toast = useToast(); const qc = useQueryClient();
  const [role, setRole] = useState(''); const [act, setAct] = useState(''); const [edit, setEdit] = useState<Row | null>(null);
  const filters: Filter[] = [{ col: 'role', op: 'eq', value: role }, { col: 'is_active', op: 'eq', value: act === '' ? '' : act === 'yes' }];
  const table = useTable<Row>(spec, filters);
  const cols: Column<Row>[] = [
    { key: 'e', header: 'Email', sort: 'email', cell: (r) => <span className="font-medium">{r.email}</span>, csv: (r) => r.email },
    { key: 'n', header: 'Name', sort: 'full_name', cell: (r) => r.full_name ?? '—', csv: (r) => r.full_name },
    { key: 'r', header: 'Role', sort: 'role', cell: (r) => r.role, csv: (r) => r.role },
    { key: 's', header: 'Status', sort: 'is_active', cell: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} />, csv: (r) => (r.is_active ? 'active' : 'inactive') },
    { key: 'c', header: 'Created', sort: 'created_at', cell: (r) => dateTime(r.created_at), csv: (r) => r.created_at },
    { key: 'a', header: '', cell: (r) => r.id === profile?.id ? <span className="text-xs text-muted">You</span> : <Button size="sm" onClick={() => setEdit(r)}>Edit</Button> },
  ];
  return (
    <>
      <PageHeader title="User management" description="New sign-ups arrive inactive. Activate them and assign a role. You cannot change your own role or access." />
      <DataTable table={table} columns={cols} rowKey={(r) => r.id} exportName="users" searchPlaceholder="Search email or name…" hasActiveFilters={!!(role || act)} onClear={() => { setRole(''); setAct(''); }}
        filters={<><FilterSelect label="Role" value={role} onChange={setRole} options={opts(['admin', 'analyst', 'viewer'])} />
          <FilterSelect label="Status" value={act} onChange={setAct} options={[{ value: 'yes', label: 'Active' }, { value: 'no', label: 'Inactive' }]} /></>} />
      {edit && <EditDialog open onClose={() => setEdit(null)} title={`Edit ${edit.email}`} initial={{ full_name: edit.full_name ?? '', role: edit.role, is_active: edit.is_active }}
        fields={[{ name: 'full_name', label: 'Full name', type: 'text', max: 100 }, { name: 'role', label: 'Role', type: 'select', options: opts(['admin', 'analyst', 'viewer']) }, { name: 'is_active', label: 'Active', type: 'checkbox' }]}
        onSave={async (v) => { await updateRow('profiles', edit.id, { full_name: v.full_name || null, role: v.role, is_active: v.is_active }); toast.success('User updated.'); await qc.invalidateQueries(); }} />}
    </>
  );
}
