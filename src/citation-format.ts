import { emptyNote, type Note } from './book.ts'
import { publishedEdition } from './shamela-editions.ts'
import { collectionLabels, excerptLabel, hadithOrigin, type Origin } from './sources.ts'
export type CitationStyle = 'standard' | 'brief' | 'page'
type Quotation = { source: string; locator: string; origin?: Origin; scope?: string }

/** Format the reader-facing citation without changing the verified receipt. */
export function quoteCitation(box: Quotation, style: CitationStyle = 'standard'): string {
  const { source, locator, origin } = box
  const join = (parts: string[]) => parts.filter(Boolean).join('، ')
  if (origin?.kind === 'tanzil' || box.scope === 'ayah' || box.scope === 'surah') {
    const surah = source && !source.startsWith('سورة ') ? 'سورة ' + source : source
    return join([surah, locator, excerptLabel(origin)])
  }
  if (origin?.kind === 'shamela') {
    // A digital read-back address belongs in provenance, not this reference.
    // Keep old stored receipts unchanged so their offline signatures still match.
    const known = publishedEdition(origin.bookId)
    const name = known?.title || source
    if (style === 'page' && origin.printedPage) return origin.printedPage
    if (style === 'brief') return join([name,origin.printedPage])
    return join([origin.author || known?.author || '',name,known?.edition || '',origin.printedPage])
  }
  if (!hadithOrigin(origin)) return join([source, locator, excerptLabel(origin)])
  const edition = collectionLabels[origin.kind].edition
  const base = locator.endsWith('، ' + edition) ? locator.slice(0, -(edition.length + 2)) : locator
  const parts = base.split('، ')
  const pages = parts.find((p) => /^ج [٠-٩0-9]+ ص [٠-٩0-9]+/u.test(p)) || ''
  const number = parts.find((p) => /^(?:حديث رقم|رقم الطبعة) /u.test(p)) || ''
  const omission = excerptLabel(origin)
  if (style === 'page' && pages) return join([pages, omission])
  if (style === 'brief' || style === 'page') return join([source, number, pages, omission])
  return join([source, ...(origin.chapter ? [...parts.slice(0, 1), origin.chapter, ...parts.slice(1), edition] : [locator]), omission])
}

export function quotationNote(box: Quotation, style?: CitationStyle): Note {
  return { ...emptyNote, kind: 'comment', text: quoteCitation(box, style) }
}
