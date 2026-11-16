import { supabase } from '@/lib/supabase';

/** Calls a read-only SQL function and throws on error (callers show friendlyError). */
export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
