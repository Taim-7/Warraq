import { quranIndex, searchQuran } from './quran-search.ts'
import { verifyShamelaQuote } from './shamela-capture.ts'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import type { JSONContent } from '@tiptap/core'
import { digits, uid } from './book.ts'
import { atomicWrite, limitedRead } from './disk.ts'
import { checkBox, type Section } from './project.ts'
import {
  asciiDigits,
  collectionLabels,
  hadithCitation,
  hadithExcerpt,
  exactExcerpt,
  hadithKind,
  hadithOrigin,
  locationOnlyHadith,
  checkPersonalQuote,
  parseQuotePack,
  personalCitation,
  quranSelection,
  searchKey,
  type HadithKind,
  type SourceKind,
  type Narration,
  type PersonalQuote,
  type QuoteHit,
  sourcePageSize,
  type SourceResults,
  type SourceFilter,
  type Surah,
  type SurahText,
} from './sources.ts'

const unzip = promisify(gunzip)
const letUiRun = () => new Promise<void>(resolve => setImmediate(resolve))
type RecordSearch = { number: string; haystack?: string; record: Narration }
type HadithIndex = { rows: RecordSearch[]; ids: Map<string, Narration>; books: string[] }
export class Corpora {
  readonly assets: string
  readonly userDir: string
  private qurans?: Promise<SurahText[]>
  private quranSearchIndex?: Promise<ReturnType<typeof quranIndex>>
  private hadiths = new Map<HadithKind, Promise<HadithIndex>>()
  private privateEntries?: Promise<PersonalQuote[]>
  constructor(assets: string, userDir: string) {
    this.assets = assets
    this.userDir = userDir
  }
  private async quranData() {
    const metadata = JSON.parse((await readFile(join(this.assets, 'surahs.json'))).toString()) as Surah[]
    const raw = await readFile(join(this.assets, 'tanzil-uthmani-1.1.txt'), 'utf8')
    const chapters: SurahText[] = metadata.map((s) => ({ ...s, verses: [] }))
    for (const line of raw.split(/\r?\n/)) {
      const m = /^(\d+)\|(\d+)\|(.*)$/.exec(line)
      if (!m) continue
      const chapter = chapters[Number(m[1]) - 1]
      if (!chapter || chapter.verses.length !== Number(m[2]) - 1 || !m[3])
        throw new Error('Invalid Quran data order.')
      chapter.verses.push(m[3])
    }
    if (chapters.length !== 114 || chapters.some((s, i) => s.number !== i + 1 || s.verses.length !== s.count))
      throw new Error('Incorrect Quran data.')
    return chapters
  }
  async surahs(): Promise<Surah[]> {
    const all = await (this.qurans ??= this.quranData())
    return all.map(({ number, name, translit, count }) => ({ number, name, translit, count }))
  }
  async surah(number: number): Promise<SurahText> {
    if (!Number.isInteger(number) || number < 1 || number > 114) throw new Error('Invalid surah.')
    return (await (this.qurans ??= this.quranData()))[number - 1]
  }
  async searchQuran(query: unknown, skip: unknown) {
    const index = await (this.quranSearchIndex ??= (this.qurans ??= this.quranData()).then(quranIndex))
    return searchQuran(index,query,skip)
  }
  private async hadithData(kind: HadithKind): Promise<HadithIndex> {
    const compressed = await limitedRead(join(this.assets, kind + '-classical.json.gz'), (kind === 'ahmad' ? 6 : 4) * 1024 * 1024)
    const records = JSON.parse(
      (await unzip(compressed, { maxOutputLength: (kind === 'ahmad' ? 30 : 24) * 1024 * 1024 })).toString(),
    ) as Narration[]
    if (records.length !== collectionLabels[kind].total) throw new Error('Incorrect narration collection.')
    return {
      rows: records.map((record) => ({
        number: asciiDigits(record.number),
        record,
      })),
      ids: new Map(records.map((r) => [r.id, r])),
      books: [...new Set(records.map((r) => r.book).filter(Boolean))],
    }
  }
  private hadithIndex(kind: HadithKind) {
    let index = this.hadiths.get(kind)
    if (!index) {
      index = this.hadithData(kind).catch((error) => {
        this.hadiths.delete(kind)
        throw error
      })
      this.hadiths.set(kind, index)
    }
    return index
  }
  private wholePersonal() {
    return (this.privateEntries ??= (async () => {
      try {
        return parseQuotePack(
          JSON.parse(
            (await limitedRead(join(this.userDir, 'personal-quotes.json'), 6 * 1024 * 1024)).toString(),
          ),
        )
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
    })())
  }
  async personalPack() {
    return { schema: 'warraq-quotes/1', quotes: await this.wholePersonal() }
  }
  private async savePersonal(all: PersonalQuote[]) {
    const content = JSON.stringify({ schema: 'warraq-quotes/1', quotes: all })
    if (all.length > 2000 || Buffer.byteLength(content) > 6 * 1024 * 1024)
      throw new Error('Personal collection is too large.')
    await atomicWrite(join(this.userDir, 'personal-quotes.json'), content)
    this.privateEntries = Promise.resolve(all)
  }
  async addPersonal(value: unknown) {
    if (!value || typeof value !== 'object') throw new Error('Invalid quote.')
    const entry = checkPersonalQuote({ ...value, id: uid() })
    await this.savePersonal([entry, ...(await this.wholePersonal())])
    return entry.id
  }
  async importPersonalText(text: string, origin: unknown) {
    const passages = text.split(/\r?\n[^\S\r\n]*\r?\n/u).map((p) => p.trim()).filter(Boolean)
    if (!passages.length || passages.length > 1000) throw new Error('Unsupported passage count.')
    return this.importPersonal({ schema: 'warraq-quotes/1', quotes:
      passages.map((text) => ({ id: uid(), text, origin })),
    })
  }
  async importPersonal(value: unknown) {
    const incoming = parseQuotePack(value)
    const existing = await this.wholePersonal()
    const fingerprint = (q: PersonalQuote) => JSON.stringify([q.text, q.origin])
    const seen = new Set(existing.map(fingerprint))
    const additions = incoming
      .filter((q) => {
        const check = fingerprint(q)
        if (seen.has(check)) return false
        seen.add(check)
        return true
      })
      .map((q) => ({ ...q, id: uid() }))
    if (additions.length) await this.savePersonal([...additions, ...existing])
    return additions.length
  }
  async search(
    kind: SourceKind,
    query: string,
    book = '',
    skip = 0,
    filter: SourceFilter = {},
  ): Promise<SourceResults> {
    if (typeof query !== 'string' || query.length > 180 || !(hadithKind(kind) || kind === 'personal') ||
        typeof book !== 'string' || book.length > 45 || (kind === 'personal' && !!book) ||
        !Number.isInteger(skip) || skip < 0 || skip > 30_000)
      throw new Error('Invalid search.')
    const key = searchKey(query)
    if (kind === 'personal') {
      const entries = await this.wholePersonal()
      const records = entries.filter((q) =>
        searchKey([q.origin.author, q.origin.title, q.origin.locator, q.text].join(' ')).includes(key),
      )
      return {
        total: entries.length,
        count: records.length,
        books: [],
        results: records.slice(skip, skip + sourcePageSize).map((q) => ({
          id: q.id,
          kind,
          title: q.origin.author,
          locator: q.origin.title,
          snippet: q.text.slice(0, 200),
        })),
      }
    }
    const { rows: all, books } = await this.hadithIndex(kind)
    const raw = asciiDigits(query).trim()
    const numeric = /^\d+([.\-][0-9]+)?$/.test(raw)
    if (!filter || typeof filter !== 'object' || Array.isArray(filter) ||
        (filter.chapter !== undefined && (typeof filter.chapter !== 'string' || filter.chapter.length > 180)) ||
        [filter.volume, filter.page].some((n) => n !== undefined && (!Number.isInteger(n) || n < 1 || n > 9999)) ||
        (filter.number !== undefined && (typeof filter.number !== 'string' || filter.number.length > 28)))
      throw new Error('Invalid source filters.')
    const displayedNumber = asciiDigits(filter.number || '').trim()
    const chapters = new Set<string>()
    const rows: Narration[] = []
    let count=0
    for (let i=0;i<all.length;i++) {
      // A first wording search may fold tens of thousands of records. Give the
      // desktop IPC/save handlers a turn between batches without dropping hits.
      if (i && i % 768 === 0 && ((key&&!numeric) || filter.volume || filter.page)) await letUiRun()
      const row=all[i], record=row.record
      if (book && record.book !== book) continue
      if (book && record.chapter) chapters.add(record.chapter)
      if (filter.chapter && record.chapter !== filter.chapter) continue
      if (displayedNumber && row.number !== displayedNumber) continue
      if ((filter.volume || filter.page) &&
          ![...record.loc.matchAll(/ج (\d+) ص (\d+)/g)].some(([, v, p]) =>
            (!filter.volume || +v === filter.volume) && (!filter.page || +p === filter.page))) continue
      if (key && (numeric ? row.number !== raw :
        !(row.haystack ??= searchKey(record.book + ' ' + record.text)).includes(key))) continue
      if (count++ >= skip && rows.length < sourcePageSize) rows.push(record)
    }
    return {
      total: all.length,
      count,
      books,
      chapters:[...chapters],
      results: rows.map(r => ({
        id: r.id,
        kind,
        title: collectionLabels[kind].title + (r.number ? ' · '+digits(r.number) : locationOnlyHadith(kind) ? '' : ' · بلا رقم'),
        locator: [r.book, r.chapter, digits(r.loc)].filter(Boolean).join('، '),
        snippet: r.text.slice(0, 245),
      })),
    }
  }
  async detail(kind: SourceKind, id: string): Promise<QuoteHit | undefined> {
    if (typeof id !== 'string' || id.length > 70) return undefined
    if (hadithKind(kind)) {
      const row = (await this.hadithIndex(kind)).ids.get(id)
      if (row) return hadithCitation(kind, row)
    } else if (kind === 'personal') {
      const row = (await this.wholePersonal()).find((a) => a.id === id)
      if (row) return personalCitation(row)
    }
  }
  async verify(changes: Section[]) {
    // Backups and storage must never attach a corpus stamp to a changed text.
    const promises: Promise<void>[] = []
    function visit(n: JSONContent, corpora: Corpora) {
      if ((n.type === 'quoteBox' || n.type === 'sourceQuote') && n.attrs?.origin) {
        const b = checkBox(n.attrs)
        const origin = b.origin!
        if (origin.kind === 'shamela' && !verifyShamelaQuote(b.text, b.source, b.locator, origin))
          throw new Error('Shamela quotation no longer matches its local capture.')
        if (origin.kind === 'tanzil')
          promises.push(
            corpora.surah(origin.surah).then((c) => {
              const q = quranSelection(c, origin.first, origin.last)
              // Accept exact quotations saved by the earlier draft, whose opening
              // basmala was left on the same raw line. Do not rewrite existing text.
              const legacy = c.verses.slice(origin.first - 1, origin.last).join('\n')
              const r = origin.excerpt, part = r && exactExcerpt(q.text, r.start, r.end)
              const exact = r ? !!part && part.excerpt.start === r.start && part.excerpt.end === r.end &&
                part.excerpt.length === r.length && part.text === b.text : q.text === b.text || legacy === b.text
              if (
                !exact ||
                q.source !== b.source ||
                q.locator !== b.locator ||
                q.scope !== b.scope
              )
                throw new Error('Quran text does not match the attributed source.')
            }),
          )
        if (hadithOrigin(origin))
          promises.push(
            corpora.detail(origin.kind, origin.record).then((full) => {
              const range = origin.excerpt
              const q = range && full ? hadithExcerpt(full, range.start, range.end) : full
              if (
                !q ||
                !hadithOrigin(q.origin) ||
                (origin.chapter !== undefined && q.origin.chapter !== origin.chapter) ||
                (range && (!q.origin.excerpt || q.origin.excerpt.start !== range.start ||
                  q.origin.excerpt.end !== range.end || q.origin.excerpt.length !== range.length)) ||
                q.text !== b.text ||
                q.source !== b.source ||
                q.locator !== b.locator ||
                b.scope !== 'quote'
              )
                throw new Error('Hadith text does not match the attributed source.')
            }),
          )
      }
      n.content?.forEach((child) => visit(child, corpora))
    }
    changes.forEach((s) => visit(s.doc, this))
    await Promise.all(promises)
  }
}
