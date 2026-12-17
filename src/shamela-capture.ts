import { createHash } from 'node:crypto'
import { exactExcerpt } from './sources.ts'
import { SHAMELA_QUOTE_LIMIT, shamelaPageURL, type ShamelaPage, type ShamelaQuote, type ShamelaRef } from './shamela-contract.ts'

const seal = (text: string, source: string, locator: string, ref: Omit<ShamelaRef,'signature'>) => createHash('sha256')
  .update(JSON.stringify([text, source, locator, ref.kind, ref.bookId, ref.pageId, ref.author, ref.printedPage,
    ref.earlier, ref.later, ref.excerpt ? [ref.excerpt.start, ref.excerpt.end, ref.excerpt.length] : null]))
  .digest('hex')

/** Capture exact words from the page the app actually fetched. This is a local
 * integrity checksum, not an attestation of the historical or printed text. */
export function captureShamelaQuote(page: ShamelaPage, start: number, end: number): ShamelaQuote {
  const whole = start === 0 && end === page.text.length && !!page.text.trim()
  const part = whole ? undefined : exactExcerpt(page.text, start, end)
  const text = whole ? page.text : part?.text
  if (!text || text.length > SHAMELA_QUOTE_LIMIT) throw new Error('Select whole words within the quote limit.')
  const { bookId, pageId, title, author, printedPage } = page
  const locator = [author, printedPage, shamelaPageURL(bookId, pageId)].filter(Boolean).join('، ')
  const ref: Omit<ShamelaRef,'signature'> = { kind:'shamela', bookId, pageId, author, printedPage,
    earlier:page.continued, later:page.remainder, ...(part ? {excerpt:part.excerpt} : {}) }
  return { text, source:title, locator, scope:'quote', origin:{ ...ref, signature:seal(text,title,locator,ref) } }
}

export function verifyShamelaQuote(text: string, source: string, locator: string, ref: ShamelaRef) {
  return seal(text, source, locator, ref) === ref.signature
}
