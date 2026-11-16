import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { FilterSelect } from '@/components/FilterSelect';

/** Options for the dimension filters, read from the dimension tables (small: 50 / 25 / 15 / 10 rows). */
export function useDimOptions() {
  return useQuery({
    queryKey: ['dim-options'], staleTime: 5 * 60_000,
    queryFn: async () => {
      const [a, v, r, p] = await Promise.all([
        supabase.from('account_dimension').select('account_key,account_desc').order('account_desc'),
        supabase.from('vendor_dimension').select('vend_key,vendor_desc').order('vendor_desc'),
        supabase.from('region_dimension').select('region_key,region_desc').order('region_desc'),
        supabase.from('product_dimension').select('prod_key,prod_grp_desc,prod_desc').order('prod_desc'),
      ]);
      const e = [a, v, r, p].find((x) => x.error)?.error; if (e) throw e;
      return {
        accounts: (a.data ?? []).map((x) => ({ value: String(x.account_key), label: x.account_desc })),
        vendors: (v.data ?? []).map((x) => ({ value: String(x.vend_key), label: x.vendor_desc })),
        regions: (r.data ?? []).map((x) => ({ value: String(x.region_key), label: x.region_desc })),
        groups: [...new Set((p.data ?? []).map((x) => x.prod_grp_desc as string))].sort().map((g) => ({ value: g, label: g })),
        products: (p.data ?? []).map((x) => ({ value: String(x.prod_key), label: x.prod_desc })),
      };
    },
  });
}

export { FilterSelect };
