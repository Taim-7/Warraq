import type { JSONContent } from '@tiptap/core'
import { safeId } from './book.ts'
import type { ChapterIndex, Section } from './project.ts'

export type ContentsDepth = 1 | 2 | 3 | 4
export type ContentsHeading = { uid: string; title: string; level: ContentsDepth }
export type ChapterContents = Pick<ChapterIndex, 'id' | 'title' | 'kind'> & { headings: ContentsHeading[] }
export function headingsOf(section: Section) {
  const rows: ContentsHeading[] = []
  const scan = (node: JSONContent) => {
    if (node.type === 'heading' && safeId(node.attrs?.uid)) {
      const title = node.content
        ?.map((n) => n.text || '')
        .join('')
        .trim()
      if (title) rows.push({ uid: node.attrs.uid, title: title.slice(0, 500), level: node.attrs.level })
    }
    node.content?.forEach(scan)
  }
  scan(section.doc)
  return rows
}
export function contentsDepth(a: unknown): ContentsDepth {
  return a === 1 || a === 2 || a === 4 ? a : 3
}
export function subheadings(row: ChapterContents, depth: ContentsDepth) {
  // The first level-one heading usually supplies the chapter name. Show it once.
  let skipped = false
  return row.headings.filter((h) => {
    if (!skipped && h.level === 1 && h.title === row.title) {
      skipped = true
      return false
    }
    return h.level <= depth
  })
}
