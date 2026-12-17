import type { JSONContent } from '@tiptap/core'

export const dividerDesigns = ['line', 'diamond', 'stars'] as const
export type DividerDesign = (typeof dividerDesigns)[number]
export function dividerDesign(value: unknown): DividerDesign {
  if (value === 'line' || value === 'diamond' || value === 'stars') return value
  throw new Error('Invalid scene divider design.')
}
export const dividerGlyph = { line: '', diamond: '◆', stars: '✦  ✦  ✦' } as const

// Repeated and edge breaks don't create accidentally blank leafs in publication.
// Keep them in the manuscript where authors can still see, move and undo them.
export function publicationBlocks(doc: JSONContent) {
  const rows: { node: JSONContent; newPage: boolean }[] = []
  let pending = false
  for (const node of doc.content ?? []) {
    if (node.type === 'pageBreak') { pending = rows.length > 0; continue }
    if (pending && node.type === 'paragraph' && !node.content?.length) continue
    rows.push({ node, newPage: pending })
    pending = false
  }
  return rows
}
