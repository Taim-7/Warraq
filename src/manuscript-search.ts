import type { JSONContent } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { safeId } from './book.ts'

export const manuscriptSearchLimit = 120
export type ManuscriptHit = {
  chapter: string
  chapterTitle: string
  volume: number
  heading?: string
  headingTitle?: string
  block: number
  run: number
  start: number
  end: number
  before: string
  match: string
  after: string
}
export type ManuscriptResults = { hits: ManuscriptHit[]; more: boolean }
type Run = { raw: string; folded: string; block: number; run: number; heading?: string; headingTitle?: string }
const ignored = /[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed]/g
const fold = (text: string) => text.replace(ignored, '')
const isBlock = (node: string | undefined) => node === 'heading' || node === 'paragraph'
export function indexedProse(doc: JSONContent) {
  const entries: Run[] = []
  let block = -1, heading: string | undefined, headingTitle: string | undefined
  let weight = 0
  const visit = (n: JSONContent) => {
    if (!isBlock(n.type)) { n.content?.forEach(visit); return }
    block++
    if (n.type === 'heading') {
      heading = safeId(n.attrs?.uid) ? n.attrs.uid : undefined
      headingTitle = n.content?.map(n => n.text || '').join('').trim().slice(0, 140)
    }
    let raw = '', run = 0
    const store = () => {
      if (!raw) return
      const folded = fold(raw)
      if (folded) {
        entries.push({ raw, folded, heading, headingTitle, block, run })
        weight += 2 * (raw.length + folded.length) + 256
      }
      run++
      raw = ''
    }
    for (const child of n.content || []) {
      if (child.type === 'text') raw += child.text || ''
      else store()
    }
    store()
  }
  visit(doc)
  return { entries, weight }
}
const originalOffset = (entry: Run, folded: number) => {
  if (entry.raw.length === entry.folded.length) return folded
  let removed = 0
  for (const m of entry.raw.matchAll(ignored)) {
    if (m.index - removed > folded) break
    removed += m[0].length
  }
  return folded + removed
}
export function manuscriptPattern(query: string) {
  const value = fold(query.trim())
  return value ? new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu') : undefined
}
export function* matchProse(entries: Run[], pattern: RegExp): Generator<Omit<ManuscriptHit,'chapter'|'chapterTitle'|'volume'>> {
  for (const line of entries) {
    for (const m of line.folded.matchAll(pattern)) {
      const start = originalOffset(line, m.index), end = originalOffset(line, m.index + m[0].length)
      const before = Math.max(0, start - 28), after = Math.min(line.raw.length, end + 40)
      yield {
        block: line.block, run: line.run, start, end, heading: line.heading, headingTitle: line.headingTitle,
        before: (before ? '…' : '') + line.raw.slice(before,start),
        match: line.raw.slice(start,end),
        after: line.raw.slice(end,after) + (after < line.raw.length ? '…' : ''),
      }
    }
  }
}
export function selectManuscriptHit(editor: Editor, hit: ManuscriptHit) {
  let block = -1, found: { from: number; to: number } | undefined
  editor.state.doc.descendants((node, pos) => {
    if (found) return false
    if (!isBlock(node.type.name)) return true
    if (++block !== hit.block) return false
    let raw = '', base = 0, run = 0
    const inspect = () => {
      if (!raw) return
      if (run++ === hit.run && raw.slice(hit.start,hit.end) === hit.match)
        found = { from: base + hit.start, to: base + hit.end }
      raw = ''
    }
    node.forEach((n, offset) => {
      if (n.isText) {
        if (!raw) base = pos + 1 + offset
        raw += n.text
      } else inspect()
    })
    inspect()
    return false
  })
  if (!found) return false
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, found.from, found.to)).scrollIntoView())
  editor.view.focus()
  return true
}
