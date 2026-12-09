/**
 * CSV that opens cleanly in Excel and Google Sheets: UTF-8 BOM, CRLF, quoting, and no formula injection
 * (a cell starting with = + - @ that is not a plain number gets a leading apostrophe).
 */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: unknown[][]): string {
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

export function downloadCsv(filename: string, rows: unknown[][]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Print the page (the browser's "Save as PDF" makes the PDF) with a file-friendly title. */
export function printAs(title: string) {
  const old = document.title
  document.title = title
  const restore = () => { document.title = old; window.removeEventListener('afterprint', restore) }
  window.addEventListener('afterprint', restore)
  window.print()
}
