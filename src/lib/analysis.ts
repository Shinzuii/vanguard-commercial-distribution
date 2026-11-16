export interface Cell { row_label: string; col_label: string; transactions: number; net_sales: number; gross_sales: number; row_sort: number }
export interface Brk { label: string; transactions: number; net_sales: number; gross_sales: number }
export const discountRate = (net: number, gross: number) => (gross ? ((gross - net) / gross) * 100 : 0);
