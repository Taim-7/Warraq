import { safeId } from './book.ts'

export type DataBlock = {
  id: string
  mode: 'bars' | 'table'
  title: string
  label: string
  metric: string
  rows: { name: string; value: number }[]
}
export function checkDataBlock(a: Record<string, unknown>): DataBlock {
  function text(s: unknown, length: number) {
    if (typeof s !== 'string' || !s.trim() || s.length > length || /[\u0000-\u001f]/.test(s))
      throw new Error('Invalid figure text')
    return s.trim()
  }
  if (
    !safeId(a.id) ||
    !(a.mode === 'bars' || a.mode === 'table') ||
    !Array.isArray(a.rows) ||
    !a.rows.length ||
    a.rows.length > 18
  )
    throw new Error('Invalid data figure')
  const rows = a.rows.map((row: unknown) => {
    if (
      !row ||
      typeof row !== 'object' ||
      !('name' in row) ||
      !('value' in row) ||
      typeof row.value !== 'number' ||
      !Number.isFinite(row.value) ||
      Math.abs(row.value) > 1e9 ||
      (a.mode === 'bars' && row.value < 0)
    )
      throw new Error('Invalid data row')
    return { name: text(row.name, 140), value: row.value }
  })
  return {
    id: a.id,
    mode: a.mode,
    title: text(a.title, 200),
    label: text(a.label, 100),
    metric: text(a.metric, 100),
    rows,
  }
}
export function bars(b: DataBlock) {
  const max = Math.max(...b.rows.map((r) => r.value))
  return b.rows.map((r) => ({ ...r, fill: max > 0 ? (r.value / max) * 100 : 0 }))
}
