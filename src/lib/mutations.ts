import { supabase } from '@/lib/supabase';

/** UPDATE that fails loudly: RLS turns an unauthorized update into "0 rows changed", which we surface as an error. */
export async function updateRow(table: string, id: string, values: Record<string, unknown>, idCol = 'id') {
  const { data, error } = await supabase.from(table).update(values).eq(idCol, id).select();
  if (error) throw error;
  if (!data || data.length === 0) throw Object.assign(new Error('You do not have permission to change this record.'), { code: '42501' });
  return data[0];
}
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
