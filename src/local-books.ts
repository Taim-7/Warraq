import { lstat, opendir, open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { digits, safeId } from './book.ts'
import { atomicWrite, limitedRead, sha } from './disk.ts'
import { checkOrigin, checkPersonalQuote, personalCitation, searchKey, sourcePageSize, type PersonalRef, type SourceResults } from './sources.ts'

export const localBookLimit = 4 * 1024 * 1024
const shelfLimit = 16 * 1024 * 1024
const editionsLimit = 64
const passageLimit = 12000
const chunkLimit = 8000

type Edition = { id: string; origin: PersonalRef; passages: string[] }
export type LocalEdition = { id: string; author: string; title: string; edition: string; count: number }
export type FolderImport = {
  added: string[]; duplicates: string[]; invalid: string[]; limited: string[];
  unsupported: number; scanLimit: boolean;
}
const folderScanLimit = 2048
const unknownAuthor = 'المؤلف غير معروف'
type Index = { editions: Edition[]; lookup: Map<string, { edition: Edition; index: number }>; words: Map<Edition, string[]> }

export function decodeBookText(bytes: Uint8Array) {
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' :
    bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  return new TextDecoder(bom, { fatal: true }).decode(bytes)
}
function readPassages(text: string) {
  const passages: string[] = []
  for (let block of text.replace(/\r\n?/g, '\n').split(/\n[^\S\n\f]*\n|\f/u)) {
    block = block.trim()
    while (block) {
      let end = block.length
      if (end > chunkLimit) {
        const prefix = block.slice(0, chunkLimit)
        const minimum = Math.floor(chunkLimit / 2)
        const line = prefix.lastIndexOf('\n')
        end = line > minimum ? line : prefix.search(/\s\S*$/u)
        if (end < minimum) throw new Error('A passage contains an overlong unbroken word.')
      }
      passages.push(block.slice(0, end).trimEnd())
      if (passages.length > passageLimit) throw new Error('Too many imported passages.')
      block = block.slice(end).trimStart()
    }
  }
  return passages
}
const makeId = (text: string) => 'b' + sha(text).slice(0, 32)
const passageId = (book: Edition, i: number) => makeId(book.id + ':' + i)
function edition(value: unknown): Edition {
  if (!value || typeof value !== 'object') throw new Error('Invalid local edition.')
  const data = value as Partial<Edition>
  const origin = checkOrigin(data.origin)
  if (origin.kind !== 'personal' || origin.excerpt || !safeId(data.id) || !Array.isArray(data.passages) ||
      !data.passages.length || data.passages.length > passageLimit)
    throw new Error('Invalid local edition.')
  for (const passage of data.passages) {
    if (typeof passage !== 'string' || passage.length > chunkLimit) throw new Error('Invalid passage.')
    checkPersonalQuote({ id: data.id, origin, text: passage })
  }
  if (data.id !== makeId(JSON.stringify([origin, data.passages]))) throw new Error('Local edition checksum mismatch.')
  return { id: data.id, origin, passages: data.passages }
}
function indexOf(editions: Edition[]): Index {
  if (editions.length > editionsLimit || editions.reduce((sum, b) => sum + b.passages.length, 0) > passageLimit ||
      new Set(editions.map(b => b.id)).size !== editions.length)
    throw new Error('Local book shelf limit exceeded.')
  const lookup: Index['lookup'] = new Map()
  for (const edition of editions) edition.passages.forEach((_, index) => lookup.set(passageId(edition, index), { edition, index }))
  return { editions, lookup, words: new Map() }
}
function sourceSnippet(text: string, terms: string[]) {
  if (text.length <= 245 || !terms.length) return text.slice(0, 245)
  // Keep the visible excerpt verbatim. Start near the first matching word, not just the beginning of a long passage.
  const hit = Array.from(text.matchAll(/[^\s]+/gu)).find(m => terms.some(term => searchKey(m[0]) === term))
  const at = hit?.index ?? 0
  const from = at > 70 ? Math.max(0, text.lastIndexOf(' ', at - 65) + 1) : 0
  return (from ? '… ' : '') + text.slice(from, from + 245)
}

export class LocalBooks {
  private cache?: Promise<Index>
  private readonly path: string
  constructor(root: string) { this.path = join(root, 'local-books.json') }
  private load() {
    if (!this.cache) this.cache = (async () => {
      try {
        const raw: unknown = JSON.parse((await limitedRead(this.path, shelfLimit)).toString())
        if (!raw || typeof raw !== 'object' || !('schema' in raw) || raw.schema !== 'warraq-local-books/1' ||
            !('editions' in raw) || !Array.isArray(raw.editions) || raw.editions.length > editionsLimit)
          throw new Error('Invalid local book shelf.')
        return indexOf(raw.editions.map(edition))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return indexOf([])
        throw error
      }
    })().catch(error => { this.cache = undefined; throw error })
    return this.cache
  }
  private async save(editions: Edition[]) {
    const next = indexOf(editions)
    const bytes = JSON.stringify({ schema: 'warraq-local-books/1', editions })
    if (Buffer.byteLength(bytes) > shelfLimit) throw new Error('Local book shelf storage limit exceeded.')
    await atomicWrite(this.path, bytes)
    this.cache = Promise.resolve(next)
  }
  async add(text: string, attribution: unknown) {
    const origin = checkOrigin(attribution)
    if (origin.kind !== 'personal') throw new Error('Invalid edition attribution.')
    const passages = readPassages(text)
    const id = makeId(JSON.stringify([origin, passages]))
    const volume = edition({ id, origin, passages })
    const { editions } = await this.load()
    if (editions.some(b => b.id === id)) return { id, count: passages.length, added: false }
    await this.save([volume, ...editions])
    return { id, count: passages.length, added: true }
  }
  async addFolder(folder: string, signal?: AbortSignal): Promise<FolderImport> {
    signal?.throwIfAborted()
    if (!(await lstat(folder)).isDirectory()) throw new Error('Not a regular directory.')
    const current = (await this.load()).editions
    const next = [...current]
    const result: FolderImport = { added: [], duplicates: [], invalid: [], limited: [], unsupported: 0, scanLimit: false }
    const names: string[] = []
    let scanned = 0
    const directory = await opendir(folder)
    for await (const entry of directory) {
      signal?.throwIfAborted()
      if (++scanned > folderScanLimit) { result.scanLimit = true; break }
      if (entry.isFile() && /[.]txt$/i.test(entry.name)) names.push(entry.name)
      else result.unsupported++
    }
    names.sort()
    let passages = current.reduce((sum, item) => sum + item.passages.length, 0)
    let size = Buffer.byteLength(JSON.stringify({ schema: 'warraq-local-books/1', editions: current }))
    const ids = new Set(current.map(item => item.id))
    // Limit work even when the chosen folder is full of invalid or duplicate large files.
    let bytesRead = 0
    for (const name of names) {
      signal?.throwIfAborted()
      const title = name.slice(0, -4).trim()
      let book: Edition
      try {
        const path = join(folder, name)
        const expected = await lstat(path)
        if (!expected.isFile()) { result.unsupported++; continue }
        if (expected.size > localBookLimit || bytesRead + expected.size > shelfLimit * 2) {
          result.limited.push(name); continue
        }
        const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
        try {
          const stat = await file.stat()
          if (!stat.isFile() || stat.dev !== expected.dev || stat.ino !== expected.ino || stat.size !== expected.size) {
            result.invalid.push(name); continue
          }
          bytesRead += stat.size
          const data = Buffer.alloc(stat.size + 1)
          let n = 0
          while (n < data.length) {
            const { bytesRead: part } = await file.read(data, n, data.length - n, n)
            if (!part) break
            n += part
          }
          if (n !== stat.size) { result.invalid.push(name); continue }
          const origin = checkOrigin({ kind: 'personal', author: unknownAuthor, title, locator: '', url: '' })
          const chunks = readPassages(decodeBookText(data.subarray(0, n)))
          book = edition({ id: makeId(JSON.stringify([origin, chunks])), origin, passages: chunks })
        } finally { await file.close() }
      } catch { result.invalid.push(name); continue }
      if (ids.has(book.id)) { result.duplicates.push(name); continue }
      const extra = Buffer.byteLength(JSON.stringify(book)) + (next.length ? 1 : 0)
      if (next.length >= editionsLimit || passages + book.passages.length > passageLimit || size + extra > shelfLimit) {
        result.limited.push(name); continue
      }
      size += extra; passages += book.passages.length; ids.add(book.id); next.push(book); result.added.push(title)
    }
    signal?.throwIfAborted()
    if (result.added.length) await this.save(next)
    return result
  }
  async remove(id: string) {
    if (!safeId(id)) throw new Error('Invalid edition.')
    const { editions } = await this.load()
    if (!editions.some(b => b.id === id)) return false
    await this.save(editions.filter(b => b.id !== id))
    return true
  }
  async editions(): Promise<LocalEdition[]> {
    const { editions } = await this.load()
    return editions.map(b => ({ id: b.id, author: b.origin.author, title: b.origin.title, edition: b.origin.locator, count: b.passages.length }))
  }
  async search(query: string, id: string, skip: number): Promise<SourceResults> {
    if (typeof query !== 'string' || query.length > 180 || (id !== '' && !safeId(id)) ||
        !Number.isInteger(skip) || skip < 0 || skip > passageLimit)
      throw new Error('Invalid local book search.')
    const key = searchKey(query)
    const { editions, words } = await this.load()
    const scoped = editions.filter(b => !id || b.id === id)
    const results: SourceResults['results'] = []
    let count = 0, total = 0
    const terms = key.split(' ').filter(Boolean)
    for (const b of scoped) {
      total += b.passages.length
      const meta = searchKey([b.origin.author, b.origin.title, b.origin.locator].join(' '))
      const metaMatch = !!key && meta.includes(key)
      if (key && !metaMatch && !words.has(b)) words.set(b, b.passages.map(searchKey))
      const searchable = words.get(b)
      for (let i = 0; i < b.passages.length; i++) {
        if (key && !metaMatch && !searchable![i].includes(key)) continue
        const at = count++
        if (at < skip || results.length >= sourcePageSize) continue
        results.push({
          id: passageId(b, i), kind: 'local', title: b.origin.title,
          locator: [b.origin.author, b.origin.locator, 'مقطع ' + digits(i + 1)].filter(Boolean).join(' · '),
          snippet: sourceSnippet(b.passages[i], terms),
        })
      }
    }
    return { results, count, total, books: [] }
  }
  async detail(id: string) {
    if (!safeId(id)) return undefined
    const hit = (await this.load()).lookup.get(id)
    if (!hit) return undefined
    const { edition, index } = hit
    // Display ordinal only in search results. It is not a page number and must not become a citation.
    return personalCitation({ id, text: edition.passages[index], origin: edition.origin })
  }
}
