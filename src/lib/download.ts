export function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Stops spreadsheets from running a name as a formula, and quotes only what needs it. */
const cell = (v: string | number | null | undefined) => {
  const s = typeof v === 'number' ? String(v) : (v ?? '').replace(/^[=+\-@\t\r]/, "'$&")
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n')
export const downloadCsv = (name: string, rows: Parameters<typeof csv>[0]) => download(name, 'text/csv', `\uFEFF${csv(rows)}`)
