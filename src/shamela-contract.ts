import type { Excerpt } from './sources.ts'

export const SHAMELA_ENDPOINT = 'https://mcp.shamela.ws'
// Keep the response guard independent from the provider's per-request size.
// Every character returned in one validated portion can be quoted; no second
// excerpt cap of 500 and no automatic continuation or edition download.
export const SHAMELA_QUOTE_LIMIT = 16_000
export const shamelaPageURL = (bookId: number, pageId: number) => `https://shamela.ws/book/${bookId}/${pageId}`

/** Accept a complete official digital-page address, never a title-only URL,
 * lookalike host, printed folio, or arbitrary fetch target. */
export function shamelaPageAddress(value: unknown) {
  if (typeof value !== 'string' || value.length > 90) return
  const match = /^https:\/\/shamela[.]ws\/book\/([1-9][0-9]{0,8})\/([1-9][0-9]{0,8})\/?$/u.exec(value.trim())
  if (match) return { bookId: Number(match[1]), pageId: Number(match[2]) }
}


// Official categories from tools/list. All sources has no category constraint.
export const shamelaScopes = {
  sunnah:[6],
  books:[1,2,3,4,7,8,9,10,11,12,14,15,16,17,18,22,23,24,25,26],
  tafsir:[3,4,5],
  explanations:[7,8,9,10],
  belief:[1,2,22],
  jurisprudence:[11,12,14,15,16,17,18,19,20,21,22],
  biographies:[23,24,25,26,27,28],
  language:[29,30,31,32,33,34,35,36,37,38,39,40],
} as const
// The live official tools/list lists 1–40 and allows at most twenty IDs
// in one scoped call. Keep primary hadith collections (6) in Sunnah.
export const shamelaBookScopes = [
  shamelaScopes.books,
  Array.from({length:40},(_,i)=>i+1).filter(value=>value!==6 && !(shamelaScopes.books as readonly number[]).includes(value)),
] as const
export type ShamelaScope = keyof typeof shamelaScopes
export const shamelaScope = (value:unknown): value is ShamelaScope =>
  typeof value === 'string' && Object.hasOwn(shamelaScopes,value)
export type ShamelaQuery = { phrase: string; title: string; author: string; scope?: ShamelaScope }
export type ShamelaHit = {
  bookId: number; pageId: number
  title: string; author: string; preview: string; printedPage: string
}
export type ShamelaResults = { hits: ShamelaHit[]; more: boolean; partial: boolean; suggested: boolean }
export type ShamelaPage = {
  token: string; bookId: number; pageId: number
  title: string; author: string; printedPage: string; text: string
  previous?: number; next?: number; remainder: boolean; continued: boolean
}
export type ShamelaRef = {
  kind: 'shamela'; bookId: number; pageId: number; author: string; printedPage: string
  earlier: boolean; later: boolean; signature: string; excerpt?: Excerpt
}
export type ShamelaQuote = { text: string; source: string; locator: string; scope: 'quote'; origin: ShamelaRef }
