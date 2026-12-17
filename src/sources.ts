import { digits, safeId } from './book.ts'
import type { JSONContent } from '@tiptap/core'
import type { ShamelaRef } from './shamela-contract.ts'

export const QURAN_SOURCE = 'Tanzil Quran Text (Uthmani, Version 1.1)'
// The copyright and terms from the pinned Uthmani text, with its comment prefixes removed.
export const QURAN_NOTICE = "Tanzil Quran Text (Uthmani, Version 1.1)\nCopyright (C) 2007-2026 Tanzil Project\nLicense: Creative Commons Attribution 3.0\n\nThis copy of the Quran text is carefully produced, highly\nverified and continuously monitored by a group of specialists\nat Tanzil Project.\n\nTERMS OF USE:\n\n- Permission is granted to copy and distribute verbatim copies\nof this text, but CHANGING IT IS NOT ALLOWED.\n\n- This Quran text can be used in any website or application,\nprovided that its source (Tanzil Project) is clearly indicated,\nand a link is made to tanzil.net to enable users to keep\ntrack of changes.\n\n- This copyright notice shall be included in all verbatim copies\nof the text, and shall be reproduced appropriately in all files\nderived from or containing substantial portion of this text.\n\nPlease check updates at: http://tanzil.net/updates/\nhttps://tanzil.net/ · https://tanzil.net/docs/Text_License"
const HADITH_SOURCE = 'open-hadith-data by samt-qa (v0.1.0, CC BY 4.0)'
export const HADITH_NOTICE =
  HADITH_SOURCE +
  '\nhttps://github.com/samt-qa/open-hadith-data · https://creativecommons.org/licenses/by/4.0/\nClassical Arabic content only; modern notes, grading and vocalisation not included. Modern honorific glyphs are written out.'
export const collectionLabels = {
  adabmufrad: { title: 'الأدب المفرد للبخاري', edition: 'تحقيق محمد فؤاد عبد الباقي، المطبعة السلفية ومكتبتها', total: 1324, site: 'shamela-adabmufrad' },
  ibnjarud: { title: 'المنتقى لابن الجارود', edition: 'تحقيق أبي إسحاق الحويني، دار التقوى', total: 1199, site: 'shamela-ibnjarud' },
  bukhari: { title: 'صحيح البخاري', edition: 'الطبعة السلطانية، مصوّرة طوق النجاة', total: 7481, site: 'shamela-bukhari' },
  nasai: { title: 'سنن النسائي', edition: 'الطبعة المصرية، المكتبة التجارية الكبرى (١٣٤٨ هـ / ١٩٣٠ م)', total: 5765, site: 'shamela-nasai' },
  abudawud: { title: 'سنن أبي داود', edition: 'تحقيق محمد محيي الدين عبد الحميد، المكتبة العصرية', total: 5274, site: 'shamela-abudawud' },
  ibnmajah: { title: 'سنن ابن ماجه', edition: 'تحقيق محمد فؤاد عبد الباقي، دار إحياء الكتب العربية', total: 4341, site: 'shamela-ibnmajah' },
  malik: { title: 'موطأ مالك', edition: 'رواية يحيى الليثي، طبعة محمد فؤاد عبد الباقي', total: 1903, site: 'shamela-malik' },
  ahmad: { title: 'مسند أحمد', edition: 'طبعة مؤسسة الرسالة، تحقيق شعيب الأرنؤوط وعادل مرشد وآخرين', total: 27757, site: 'shamela-ahmad' },
  darimi: { title: 'مسند الدارمي', edition: 'تحقيق حسين سليم أسد الداراني، دار المغني', total: 3545, site: 'shamela-darimi' },
  tirmidhi: { title: 'سنن الترمذي', edition: 'الجامع الكبير، تحقيق بشار عواد معروف، دار الغرب الإسلامي', total: 4336, site: 'shamela-tirmidhi' },
  muslim: { title: 'صحيح مسلم', edition: 'الطبعة التركية، دار الطباعة العامرة (١٣٣٤ هـ)', total: 7733, site: 'shamela-muslim' },
} as const
export type HadithKind = keyof typeof collectionLabels
export type SourceKind = HadithKind | 'personal' | 'local'
export type QuranRef = { kind: 'tanzil'; surah: number; first: number; last: number; excerpt?: Excerpt }
export type Excerpt = { start: number; end: number; length: number }
export type HadithRef = { kind: HadithKind; record: string; excerpt?: Excerpt; chapter?: string }
export const hadithKind = (kind: unknown): kind is HadithKind => typeof kind === 'string' && Object.hasOwn(collectionLabels, kind)
export const locationOnlyHadith = (kind: HadithKind) => kind !== 'bukhari' && kind !== 'muslim'
export const hadithOrigin = (origin: Origin | undefined): origin is HadithRef => hadithKind(origin?.kind)
export type PersonalRef = { kind: 'personal'; author: string; title: string; locator: string; url: string; excerpt?: Excerpt }
export type Origin = QuranRef | HadithRef | PersonalRef | ShamelaRef
export type Surah = { number: number; name: string; translit: string; count: number }
export type SurahText = Surah & { verses: string[] }
export type Narration = {
  id: string
  number: string
  book: string
  loc: string
  chapter?: string
  text: string
}
export type PersonalQuote = { id: string; text: string; origin: PersonalRef }
export type SourceMatch = {
  id: string
  title: string
  locator: string
  snippet: string
  kind: SourceKind
}
export type SourceFilter = { chapter?: string; volume?: number; page?: number; number?: string }
export type SourceResults = { results: SourceMatch[]; count: number; total: number; books: string[]; chapters?: string[] }
export const sourcePageSize = 35
export type QuoteHit = { text: string; source: string; locator: string; origin: HadithRef | PersonalRef }
const fail = () => {
  throw new Error('Invalid source record.')
}
export function searchKey(value: string) {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\p{M}\u0640\u06dd\u06de\u200e\u200f]/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىی]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) - (c < '۰' ? 0x660 : 0x6f0)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
export function asciiDigits(s: string) {
  return s.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) - (c < '۰' ? 0x660 : 0x6f0)))
}
function str(value: unknown, max: number) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    return fail()
  return value
}
function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return fail()
  return value
}
const isObject = (a: unknown): a is Record<string, unknown> =>
  !!a && typeof a === 'object' && !Array.isArray(a)
function checkExcerpt(part: unknown, max: number): Excerpt {
  if (!isObject(part)) return fail()
  const length = integer(part.length, 2, max),
    start = integer(part.start, 0, length - 1), end = integer(part.end, start + 1, length)
  if (start === 0 && end === length) return fail()
  return { start, end, length }
}
export function checkOrigin(value: unknown): Origin {
  if (!isObject(value)) return fail()
  if (value.kind === 'tanzil') {
    const first = integer(value.first, 1, 286)
    return {
      kind: 'tanzil',
      surah: integer(value.surah, 1, 114),
      first,
      last: integer(value.last, first, 286),
      ...(value.excerpt === undefined ? {} : { excerpt: checkExcerpt(value.excerpt, 60_000) }),
    }
  }
  if (hadithKind(value.kind)) {
    const record = str(value.record, 60)
    const id = record.slice(value.kind.length + 1)
    const recordValid = value.kind === 'ahmad' ? /^r[1-9][0-9]{0,4}$/.test(id) && Number(id.slice(1)) <= 27768
      : locationOnlyHadith(value.kind) ? /^r[1-9][0-9]{0,3}$/.test(id)
      : /^(u?[0-9][-0-9a-z:.]{0,35})$/.test(id)
    if (!record.startsWith(value.kind + ':') || !recordValid)
      return fail()
    const ref: HadithRef = { kind: value.kind, record }
    if (value.chapter !== undefined) ref.chapter = str(value.chapter, 180)
    const part = value.excerpt
    if (part !== undefined) ref.excerpt = checkExcerpt(part, 24_000)
    return ref
  }
  if (value.kind === 'shamela') {
    const signature = str(value.signature, 64)
    if (!/^[0-9a-f]{64}$/.test(signature) || typeof value.earlier !== 'boolean' || typeof value.later !== 'boolean') return fail()
    return { kind:'shamela', bookId:integer(value.bookId,1,999_999_999), pageId:integer(value.pageId,1,999_999_999),
      author:str(value.author,180), printedPage:str(value.printedPage,100), earlier:value.earlier, later:value.later, signature,
      ...(value.excerpt === undefined ? {} : { excerpt:checkExcerpt(value.excerpt, 16_000) }),
    }
  }
  if (value.kind === 'personal') {
    const author = str(value.author, 180).trim(),
      title = str(value.title, 260).trim()
    if (!author || !title) return fail()
    const url = str(value.url ?? '', 700).trim()
    if (url) {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return fail()
    }
    return { kind: 'personal', author, title, locator: str(value.locator ?? '', 200).trim(), url,
      ...(value.excerpt === undefined ? {} : { excerpt: checkExcerpt(value.excerpt, 24_000) }),
    }
  }
  return fail()
}
export function checkPersonalQuote(data: unknown): PersonalQuote {
  if (!isObject(data) || !safeId(data.id)) return fail()
  const origin = checkOrigin(data.origin),
    text = str(data.text, 24000)
  if (origin.kind !== 'personal' || !text.trim() || (origin.excerpt && origin.excerpt.end - origin.excerpt.start !== text.length)) return fail()
  return { id: data.id, text, origin }
}
export function parseQuotePack(v: unknown) {
  if (!isObject(v) || v.schema !== 'warraq-quotes/1' || !Array.isArray(v.quotes) || v.quotes.length > 2000)
    return fail()
  const entries = v.quotes.map(checkPersonalQuote)
  if (new Set(entries.map((a) => a.id)).size !== entries.length) return fail()
  return entries
}
export function quranVerses(c: SurahText, first: number, last: number) {
  integer(first, 1, c.count)
  integer(last, first, c.count)
  const verses = c.verses.slice(first - 1, last)
  let preface = ''
  // Tanzil encodes the unnumbered opening basmala on the first line of
  // suwar 2–114 except at-Tawbah. Keep every letter/mark verbatim; put the
  // preface on its own line for a complete surah, never within ayah 1.
  if (first === 1 && c.number !== 1 && c.number !== 9) {
    const parts = /^(\S+ \S+ \S+ \S+) (.+)$/u.exec(verses[0])
    if (parts && searchKey(parts[1]) === 'بسم الله الرحمن الرحيم') {
      verses[0] = parts[2]
      if (last === c.count) preface = parts[1]
    }
  }
  return { verses, preface }
}
export function quranSelection(c: SurahText, first: number, last: number) {
  const { verses, preface } = quranVerses(c, first, last)
  return {
    text: (preface ? [preface, ...verses] : verses).join('\n'),
    source: c.name,
    locator: first === last ? 'الآية ' + digits(first) : 'الآيات ' + digits(first) + '–' + digits(last),
    scope: first === 1 && last === c.count ? ('surah' as const) : ('ayah' as const),
    origin: { kind: 'tanzil' as const, surah: c.number, first, last },
  }
}
type SelectedQuran = Omit<ReturnType<typeof quranSelection>, 'origin'> & { origin: QuranRef }
/** The selectable copy contains only numbered verses. Rebase its UTF-16 selection
 * on the smallest canonical verse range that actually contains the words. */
export function quranExcerpt(c: SurahText, first: number, last: number, start: number, end: number): SelectedQuran | undefined {
  const { verses } = quranVerses(c, first, last)
  const part = exactExcerpt(verses.join('\n'), start, end)
  if (!part) return
  let from = -1, through = -1, firstOffset = 0, offset = 0
  for (let i = 0; i < verses.length; i++) {
    const next = offset + verses[i].length
    if (part.excerpt.start < next && part.excerpt.end > offset) {
      if (from < 0) { from = i; firstOffset = offset }
      through = i
    }
    offset = next + 1
  }
  if (from < 0) return
  const q = quranSelection(c, first + from, first + through)
  // A slice consisting of complete verse(s) is not an omission from those verses.
  if (q.text === part.text) return q
  const { preface } = quranVerses(c, first + from, first + through)
  const offsetInReceipt = (preface ? preface.length + 1 : 0) - firstOffset
  const rebased = exactExcerpt(q.text, part.excerpt.start + offsetInReceipt, part.excerpt.end + offsetInReceipt)
  if (!rebased || rebased.text !== part.text) return
  return { ...q, text: rebased.text, origin: { ...q.origin, excerpt: rebased.excerpt } }
}

export function hadithCitation(kind: HadithKind, r: Narration): QuoteHit {
  const c = collectionLabels[kind]
  const number = r.number
    ? (kind === 'bukhari' ? 'حديث رقم ' : 'رقم الطبعة ') + digits(r.number)
    : locationOnlyHadith(kind) ? '' : 'بلا رقم في هذه الطبعة'
  const loc = [r.book, number, digits(r.loc), c.edition].filter(Boolean).join('، ')
  return { text: r.text, source: c.title, locator: loc, origin: { kind, record: r.id, ...(r.chapter ? { chapter: r.chapter } : {}) } }
}
export const bukhariCitation = (r: Narration) => hadithCitation('bukhari', r)

// Write out the exact contiguous source slice. The omission notation is rendered separately
// from those UTF-16 offsets; neither the author nor the search normalization can change it.
export function hadithExcerpt(hit: QuoteHit, start: number, end: number): QuoteHit | undefined {
  if (!hadithOrigin(hit.origin) || hit.origin.excerpt || !Number.isInteger(start) || !Number.isInteger(end))
    return
  const part = exactExcerpt(hit.text, start, end)
  return part ? { ...hit, text: part.text, origin: { ...hit.origin, excerpt: part.excerpt } } : undefined
}
export function sourceExcerpt(hit: QuoteHit, start: number, end: number): QuoteHit | undefined {
  if (hadithOrigin(hit.origin)) return hadithExcerpt(hit, start, end)
  if (hit.origin.excerpt) return
  const part = exactExcerpt(hit.text, start, end)
  return part ? { ...hit, text: part.text, origin: { ...hit.origin, excerpt: part.excerpt } } : undefined
}
export function exactExcerpt(text: string, start: number, end: number) {
  if (!Number.isInteger(start) || !Number.isInteger(end)) return
  if (start < 0 || end > text.length || start >= end) return
  const chosen = text.slice(start, end)
  start += chosen.length - chosen.trimStart().length
  end -= chosen.length - chosen.trimEnd().length
  if (start >= end || (start === 0 && end === text.length)) return
  const before = (n: number) => Array.from(text.slice(Math.max(0, n - 2), n)).at(-1) || ''
  const after = (n: number) => String.fromCodePoint(text.codePointAt(n) || 0)
  const word = (s: string) => /[\p{L}\p{M}\p{N}\p{Join_Control}]/u.test(s)
  const split = (n: number) =>
    /[\uDC00-\uDFFF]/u.test(text[n] || '') ||
    /[\p{M}\p{Join_Control}]/u.test(after(n)) ||
    (word(before(n)) && word(after(n)))
  const selected = text.slice(start, end)
  if (split(start) || split(end) || !/[\p{L}\p{N}]/u.test(selected)) return
  return { text: selected, excerpt: { start, end, length: text.length } }
}
export function displayedQuote(text: string, origin: Origin | undefined) {
  const r = origin?.excerpt
  const before = (r?.start ?? 0) > 0 || (origin?.kind === 'shamela' && origin.earlier)
  const after = (!!r && r.end < r.length) || (origin?.kind === 'shamela' && origin.later)
  return (before ? '[…] ' : '') + text + (after ? ' […]' : '')
}
export const excerptLabel = (origin: Origin | undefined) =>
  origin?.kind === 'shamela' ? 'مقتطف من النص' : !origin?.excerpt ? ''
  : hadithOrigin(origin) ? 'مقتطف من الحديث'
    : origin.kind === 'tanzil' ? origin.first === origin.last ? 'جزء من الآية' : 'مقتطف من الآيات' : 'مقتطف من النص'
export function personalCitation(r: PersonalQuote): QuoteHit {
  return {
    text: r.text,
    source: r.origin.author,
    locator: [r.origin.title, r.origin.locator].filter(Boolean).join('، '),
    origin: r.origin,
  }
}
export function creditText(o: Origin | undefined) {
  if (o?.kind === 'tanzil') return 'نصّ تنزيل العثماني · Tanzil Project © 2007–2026 · https://tanzil.net/'
  if (o?.kind === 'personal') return 'من مكتبتي · عزو أدخله الكاتب' + (o.url ? ' · ' + o.url : '')
  return ''
}
export function credits(docs: JSONContent[]) {
  const kinds = new Set<string>()
  const scan = (node: JSONContent) => {
    if ((node.type === 'quoteBox' || node.type === 'sourceQuote') && node.attrs?.origin) kinds.add(node.attrs.origin.kind)
    node.content?.forEach(scan)
  }
  docs.forEach(scan)
  return [...(kinds.has('tanzil') ? [QURAN_NOTICE] : []), ...([...kinds].some(hadithKind) ? [HADITH_NOTICE] : [])]
}
