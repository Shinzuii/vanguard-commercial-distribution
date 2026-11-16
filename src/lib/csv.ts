export interface CsvColumn<T> { header: string; value: (row: T) => string | number | null | undefined }

/** RFC 4180 quoting plus spreadsheet formula-injection protection (leading = + - @ gets a quote prefix). */
function cell(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], cols: CsvColumn<T>[]): string {
  const head = cols.map((c) => cell(c.header)).join(',');
  const body = rows.map((r) => cols.map((c) => cell(c.value(r))).join(','));
  return [head, ...body].join('\r\n');
}

export function download(filename: string, csv: string) {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
