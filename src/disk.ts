import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { localModelName } from './local-translation.ts'
import type { SegmentDraft, SegmentPage, TranslationDraft, TranslationPage } from './translation-draft.ts'
import { dirname, join, relative, resolve as absolute } from 'node:path'
import { safeId, uid } from './book.ts'
import { illustrationsOf, type IllustrationResults } from './illustrations.ts'
import { headingsOf, type ChapterContents } from './contents.ts'
import { chapterRemoval, type ChapterRecovery, type RemovedChapter } from './recovery.ts'
import { credits, displayedQuote } from './sources.ts'
import { indexedProse, manuscriptPattern, manuscriptSearchLimit, matchProse, type ManuscriptResults } from './manuscript-search.ts'
import { outputLimits } from './proof.ts'
import {
  chapterLimit,
  checkProject,
  checkRaster,
  checkSection,
  extractAssets,
  hashLike,
  projectLimit,
  summarize,
  volumes,
  type Bundle,
  type ByteImage,
  type Project,
  type Raster,
  type Section,
} from './project.ts'

type Manifest = { project: Project; refs: Record<string, string>; archive?: string }
export const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT'

export async function atomicWrite(path: string, data: Buffer | string) {
  await mkdir(dirname(path), { recursive: true })
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    const file = await open(temp, 'wx', 0o600)
    try {
      await file.writeFile(data)
      await file.sync()
    } finally {
      await file.close()
    }
    // Never delete the old file as a fallback. The original survives a failed replacement.
    await rename(temp, path)
    if (process.platform !== 'win32') {
      try {
        const parent = await open(dirname(path), 'r')
        try {
          await parent.sync()
        } finally {
          await parent.close()
        }
      } catch {}
    }
  } finally {
    await rm(temp, { force: true }).catch(() => {})
  }
}
export async function limitedRead(path: string, cap: number) {
  const s = await stat(path)
  if (!s.isFile() || s.size > cap) throw new Error('Document exceeds the supported size.')
  const bytes = await readFile(path)
  if (bytes.length > cap) throw new Error('Document increased in size while reading.')
  return bytes
}
function verifyBytes(mime: string, bytes: Buffer) {
  const ok =
    mime === 'image/png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (!ok || bytes.length > 8 * 1024 * 1024) throw new Error('Unsupported image.')
}
export function rasterAsset(
  bytes: Buffer,
  mime: ByteImage['mime'],
  width: number,
  height: number,
): ByteImage {
  verifyBytes(mime, bytes)
  return { ...checkRaster({ id: sha(bytes), width, height }), mime, data: bytes.toString('base64') }
}

export class Shelf {
  private pending: Promise<unknown> = Promise.resolve()
  readonly root: string
  private readonly collection: 'books' | 'trash'
  constructor(root: string, collection: 'books' | 'trash' = 'books') {
    this.root = root
    this.collection = collection
  }
  locked<T>(task: () => Promise<T>): Promise<T> {
    const run = this.pending.then(task)
    this.pending = run.catch(() => undefined)
    return run
  }
  private folder(id: string) {
    if (!safeId(id)) throw new Error('Invalid project ID.')
    return join(this.root, this.collection, id)
  }
  private object(id: string, version: string) {
    if (!hashLike(version)) throw new Error('Invalid revision reference.')
    return join(this.folder(id), 'chunks', version + '.json')
  }
  private async manifest(id: string, file = 'manifest.json'): Promise<Manifest | undefined> {
    let bytes: Buffer
    try {
      bytes = await limitedRead(join(this.folder(id), file), 2 * 1024 * 1024)
    } catch (e) {
      if (missing(e)) return undefined
      throw e
    }
    const x = JSON.parse(bytes.toString())
    const p = checkProject(x.project)
    if (p.id !== id) throw new Error('Wrong project in manifest.')
    const refs = Object.fromEntries(
      p.chapters.map((c) => {
        if (!hashLike(x.refs?.[c.id])) throw new Error('Invalid chapter reference.')
        return [c.id, x.refs[c.id]]
      }),
    )
    const archive = x.archive
    if (archive !== undefined && !hashLike(archive))
      throw new Error('Invalid archived translation reference.')
    return { project: p, refs, archive }
  }
  private async current(id: string) {
    const value = await this.manifest(id)
    if (value) return { value }
    if (await this.realDirectory(this.folder(id))) throw new Error('Latest project manifest is missing.')
    return undefined
  }
  private readonly verifiedChunks = new Map<string, string>()
  private async validateChapters(m: Manifest, excluded = new Set<string>()) {
    const verify = async (id: string) => {
      const path = this.object(m.project.id, m.refs[id])
      const info = await lstat(path)
      if (!info.isFile() || info.size > chapterLimit) throw new Error('Invalid chapter revision.')
      const stamp = [info.size, info.mtimeMs, info.ctimeMs, info.ino].join(':')
      if (this.verifiedChunks.get(path) !== stamp) {
        await this.readFrom(m, id)
        if (this.verifiedChunks.size >= 4500) this.verifiedChunks.delete(this.verifiedChunks.keys().next().value!)
        this.verifiedChunks.set(path, stamp)
      }
    }
    const chapters = m.project.chapters.filter(c => !excluded.has(c.id))
    for (let i = 0; i < chapters.length; i += 12)
      await Promise.all(chapters.slice(i, i + 12).map(c => verify(c.id)))
  }
  async recoveryCopy(id: string, label: string) {
    const previous = await this.manifest(id, 'previous.json')
    if (!previous) throw new Error('No previous generation is available.')
    const bundle = await this.bundleFrom(previous)
    const project = await this.restore({
      ...bundle, project: { ...bundle.project, title: (bundle.project.title.slice(0, 110) + ' — ' + label).slice(0, 140) },
    })
    return this.open(project.id)
  }
  async list() {
    const root = join(this.root, this.collection)
    if (!(await this.realDirectory(root))) return []
    let names: string[]
    try {
      names = await readdir(root)
    } catch (e) {
      if (missing(e)) return []
      throw e
    }
    const records = await Promise.all(
      names.filter(safeId).map(async (id) => {
        try {
          if (!(await this.realDirectory(this.folder(id)))) return undefined
          return (await this.current(id))?.value.project
        } catch {
          return {
            id,
            title: 'مشروع يحتاج مراجعة',
            author: '',
            updated: 0,
            chapters: [],
            damaged: true as const,
          }
        }
      }),
    )
    return records.filter((a) => a !== undefined).sort((a, b) => b.updated - a.updated)
  }
  private async realDirectory(path: string) {
    try {
      const detail = await lstat(path)
      if (!detail.isDirectory() || detail.isSymbolicLink()) throw new Error('Invalid manuscript directory.')
      return true
    } catch (e) {
      if (missing(e)) return false
      throw e
    }
  }
  async trashList() { return new Shelf(this.root, 'trash').list() }
  async moveBook(id: string, restore = false) {
    if (!safeId(id)) throw new Error('Invalid project ID.')
    const rootOf = (collection: string) => join(this.root, collection)
    const fromRoot = rootOf(restore ? 'trash' : 'books')
    const toRoot = rootOf(restore ? 'books' : 'trash')
    await mkdir(toRoot, { recursive: true })
    if (!(await this.realDirectory(fromRoot)) || !(await this.realDirectory(toRoot)))
      throw new Error('Missing library directory.')
    const from = join(fromRoot, id), to = join(toRoot, id)
    if (!(await this.realDirectory(from))) throw new Error('Book not found.')
    try {
      await lstat(to)
      throw new Error('A book already occupies that slot.')
    } catch (e) { if (!missing(e)) throw e }
    await rename(from, to)
  }
  async deleteTrashedBook(id: string, confirmation: unknown) {
    if (!safeId(id) || (confirmation !== 'DELETE' && confirmation !== 'حذف')) throw new Error('Explicit trash confirmation required.')
    const root = absolute(this.root), bin = join(root,'trash'), item = join(bin,id)
    if (!(await this.realDirectory(bin)) || !(await this.realDirectory(item)))
      throw new Error('Book is not in Trash.')
    const realRoot = await realpath(root), realBin = await realpath(bin), realItem = await realpath(item)
    if (relative(realRoot,realBin) !== 'trash' || relative(realBin,realItem) !== id)
      throw new Error('Invalid Trash directory.')
    // fs.rm unlinks symlinks instead of following them. The only recursive
    // target is the confirmed, canonical app-owned Trash entry.
    await rm(realItem,{recursive:true,force:false,maxRetries:2,retryDelay:120})
  }
  async translation(id: string, chapter: string) {
    const section = await this.chapter(id, chapter)
    const sourceRevision = sha(JSON.stringify(section.doc))
    const parts: TranslationPage['parts'] = []
    let remaining = 300_000, clipped = false
    const push = (text: string, sourceKind?: string) => {
      if (text.length + 2 > remaining) clipped = true
      if (remaining <= 0 || (sourceKind && text.length > remaining)) return
      parts.push({ text: text.slice(0, remaining), sourceKind })
      remaining -= text.length + 2
    }
    const visit = (x: typeof section.doc) => {
      if (x.type === 'paragraph' || x.type === 'heading') {
        const runs: { text: string; sourceKind?: string }[] = []
        const inline = (node: typeof section.doc) => {
          if (node.type === 'sourceQuote' && typeof node.attrs?.text === 'string') runs.push({
            text: displayedQuote(node.attrs.text, node.attrs.origin), sourceKind: node.attrs.origin?.kind,
          })
          else if (node.type === 'hardBreak' || typeof node.text === 'string')
            runs.push({ text: node.type === 'hardBreak' ? '\n' : node.text! })
          else (node.content || []).forEach(inline)
        }
        inline(x)
        if (!runs.some((r) => r.sourceKind)) push(runs.map((r) => r.text).join(''))
        else {
          const before = remaining
          const bounded = []
          for (const run of runs) {
            if (run.text.length > remaining) clipped = true
            if (remaining <= 0) break
            // Do not silently present a clipped source quotation as a full one.
            if (run.sourceKind && run.text.length > remaining) { remaining = 0; break }
            bounded.push({ ...run, text: run.text.slice(0, remaining) })
            remaining -= run.text.length
          }
          if (before > 0 && bounded.length) parts.push({ runs: bounded, text: bounded.map((r) => r.text).join('') })
          remaining -= 2
        }
      } else if (x.type === 'quoteBox' && typeof x.attrs?.text === 'string') {
        push(displayedQuote(x.attrs.text, x.attrs.origin), typeof x.attrs.origin?.kind === 'string' ? x.attrs.origin.kind : undefined)
      } else if (x.type !== 'image') {
        for (const child of x.content || []) visit(child)
      }
    }
    visit(section.doc)
    let draft: TranslationDraft | undefined
    const location = join(this.folder(id), 'translation', chapter + '.json')
    try {
      const data = JSON.parse((await limitedRead(location, 768 * 1024)).toString())
      if (data.version !== 1 || !hashLike(data.sourceRevision) ||
          typeof data.text !== 'string' || !['draft', 'reviewed'].includes(data.status))
        throw new Error('Invalid translation draft.')
      draft = data
    } catch (e) { if (!missing(e)) throw e }
    return { parts, clipped, sourceRevision, draft }
  }
  async saveTranslation(id: string, chapter: string, text: unknown, revision: unknown, reviewed: unknown) {
    if (typeof text !== 'string' || text.length > 100_000 || !hashLike(revision) || typeof reviewed !== 'boolean')
      throw new Error('Invalid translation draft.')
    const current = await this.translation(id, chapter)
    if (revision !== current.sourceRevision || (reviewed && (!text.trim() || current.clipped)))
      throw new Error('Refresh the source chapter before reviewing.')
    const draft: TranslationDraft = {
      version: 1, sourceRevision: reviewed ? revision : current.draft?.sourceRevision || revision,
      text, status: reviewed ? 'reviewed' : 'draft',
    }
    await atomicWrite(join(this.folder(id), 'translation', chapter + '.json'), JSON.stringify(draft))
    return draft
  }
  async translationSegments(id: string, chapter: string): Promise<SegmentPage> {
    const data = await this.translation(id, chapter)
    const hashes = data.parts.map((part, i) =>
      part.text.trim() && !(data.clipped && i === data.parts.length - 1) ? sha(JSON.stringify(part)) : '')
    const totals = new Map<string, number>()
    for (const hash of hashes) totals.set(hash, (totals.get(hash) || 0) + 1)
    const counts = new Map<string, number>()
    const keys = hashes.map(hash => {
      if (!hash) return ''
      // An identical paragraph could occur in several contexts. Do not transfer those
      // translations between occurrences after a source edit, move, or deletion.
      const identity = totals.get(hash)! > 1 ? sha(data.sourceRevision + hash) : hash
      const count = (counts.get(identity) || 0) + 1
      counts.set(identity, count)
      return identity + '-' + count
    })
    let segments: Record<string, SegmentDraft> = {}
    try {
      const value = JSON.parse((await limitedRead(join(this.folder(id), 'translation', chapter + '.segments.json'), 4 * 1024 * 1024)).toString())
      if (value?.version !== 1 || !value.segments || Array.isArray(value.segments) || typeof value.segments !== 'object' ||
          Object.entries(value.segments).some(([k, d]) => {
            const v = d as SegmentDraft
            return !/^[0-9a-f]{64}-[1-9][0-9]*$/.test(k) || typeof v?.text !== 'string' ||
              typeof v.source !== 'string' || typeof v.reviewed !== 'boolean' ||
              (v.generatedBy !== undefined && !localModelName(v.generatedBy)) ||
              (v.sourceKinds !== undefined && (!Array.isArray(v.sourceKinds) || v.sourceKinds.length > 10 ||
                v.sourceKinds.some(kind => typeof kind !== 'string' || !/^[a-z]{1,16}$/u.test(kind))))
          })) throw new Error('Invalid segment draft.')
      segments = value.segments
    } catch (error) { if (!missing(error)) throw error }
    return { ...data, keys, segments }
  }
  async saveTranslationSegment(id: string, chapter: string, key: string, text: unknown, revision: unknown, reviewed: unknown, generated?: {model:string;signal:AbortSignal}) {
    if (typeof text !== 'string' || text.length > 25_000 || typeof reviewed !== 'boolean' || (reviewed && !text.trim()))
      throw new Error('Invalid segment draft.')
    const current = await this.translationSegments(id, chapter)
    const at = current.keys.indexOf(key)
    if (!key || at === -1 || current.sourceRevision !== revision || (current.clipped && at === current.keys.length - 1))
      throw new Error('Refresh the source before saving this paragraph.')
    if (generated && (!localModelName(generated.model) || reviewed || current.segments[key])) throw new Error('Cannot replace a translation draft.')
    generated?.signal.throwIfAborted()
    if (text.trim()) {
      const part = current.parts[at]
      const sourceKinds = [...new Set([part.sourceKind,...(part.runs || []).map(row=>row.sourceKind)]
        .filter((kind): kind is string => !!kind))]
      const generatedBy = generated?.model ?? current.segments[key]?.generatedBy
      current.segments[key] = { text, source: part.text, reviewed, ...(sourceKinds.length ? {sourceKinds} : {}), ...(generatedBy ? {generatedBy} : {}) }
    } else delete current.segments[key]
    const encoded = JSON.stringify({version: 1, segments: current.segments})
    if (Buffer.byteLength(encoded) > 4 * 1024 * 1024) throw new Error('Segment draft storage limit reached.')
    generated?.signal.throwIfAborted()
    await atomicWrite(join(this.folder(id), 'translation', chapter + '.segments.json'), encoded)
    return current.segments
  }
  async open(id: string) {
    const record = await this.current(id)
    if (!record) throw new Error('Project was not found.')
    await this.validateChapters(record.value)
    const section = await this.readFrom(record.value, record.value.project.active)
    return { project: record.value.project, section, recovered: false }
  }
  async chapter(id: string, chapter: string) {
    const got = await this.current(id)
    if (!got) throw new Error('Project was not found.')
    return this.readFrom(got.value, chapter)
  }
  private async readFrom(m: Manifest, id: string): Promise<Section> {
    const version = m.refs[id]
    if (!safeId(id) || !hashLike(version)) throw new Error('Chapter is not a member of this project.')
    const bytes = await limitedRead(this.object(m.project.id, version), chapterLimit)
    if (sha(bytes) !== version) throw new Error('Chapter data does not match its saved revision.')
    const s = checkSection(JSON.parse(bytes.toString()))
    if (s.id !== id) throw new Error('Wrong chapter in revision.')
    return s
  }
  private readonly proseCache = new Map<string, ReturnType<typeof indexedProse>>()
  private proseWeight = 0
  async searchManuscript(id: string, query: string, current: () => boolean = () => true): Promise<ManuscriptResults | undefined> {
    if (typeof query !== 'string' || query.length > 120) throw new Error('Invalid manuscript query.')
    const pattern = manuscriptPattern(query)
    const hits: ManuscriptResults['hits'] = []
    if (!pattern) return { hits, more: false }
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project not found.')
    const maxWeight = 16 * 1024 * 1024
    for (const volume of volumes(m.project)) {
      for (const c of volume.chapters) {
        // Yield even for cached chapters, so a new IPC request can cancel a scan.
        await new Promise<void>((resume) => setImmediate(resume))
        if (!current()) return undefined
        const key = m.refs[c.id]
        let entry = this.proseCache.get(key)
        if (entry) {
          this.proseCache.delete(key)
          this.proseCache.set(key, entry)
        } else {
          const section = await this.readFrom(m,c.id)
          if (!current()) return undefined
          entry = indexedProse(section.doc)
          if (entry.weight <= maxWeight) {
            while (this.proseWeight + entry.weight > maxWeight || this.proseCache.size >= 220) {
              const oldest = this.proseCache.keys().next().value!
              this.proseWeight -= this.proseCache.get(oldest)!.weight
              this.proseCache.delete(oldest)
            }
            this.proseCache.set(key, entry)
            this.proseWeight += entry.weight
          }
        }
        for (const hit of matchProse(entry.entries, pattern)) {
          if (hits.length === manuscriptSearchLimit) return { hits, more: true }
          hits.push({ ...hit, chapter: c.id, chapterTitle: c.title, volume: volume.number })
        }
      }
    }
    return { hits, more: false }
  }
  async illustrations(id:string,current:()=>boolean):Promise<IllustrationResults|undefined> {
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project not found.')
    const rows:IllustrationResults['rows'] = []
    for (const volume of volumes(m.project)) for (const chapter of volume.chapters) {
      await new Promise<void>(resume=>setImmediate(resume))
      if (!current()) return undefined
      const section = await this.readFrom(m,chapter.id)
      if (!current()) return undefined
      for (const object of illustrationsOf(section.doc)) {
        if (rows.length >= 800) return {rows,more:true}
        rows.push({...object,chapter:chapter.id,chapterTitle:chapter.title,volume:volume.number})
      }
    }
    return {rows,more:false}
  }
  async contents(id: string): Promise<ChapterContents[]> {
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project not found.')
    const rows: ChapterContents[] = []
    for (const c of m.project.chapters) {
      const section = await this.readFrom(m, c.id)
      rows.push({ id: c.id, title: c.title, kind: c.kind, headings: headingsOf(section) })
    }
    return rows
  }
  private recoveryFile(projectId: string, token: string) {
    if (!safeId(token)) throw new Error('Invalid recovery ID.')
    return join(this.folder(projectId), 'deleted-chapters', token + '.json')
  }
  async removeChapter(id: string, chapterId: string) {
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project not found.')
    const { copy, chapter, after } = chapterRemoval(m.project, chapterId)
    const section = await this.readFrom(m, chapterId)
    const record: ChapterRecovery = {
      id: uid(),
      title: chapter.title,
      kind: chapter.kind,
      after,
      removedAt: Date.now(),
      section,
    }
    const token = this.recoveryFile(id, record.id)
    // Persist a complete copy before modifying the active chapter list. Never throw away a failed draft.
    await atomicWrite(token, JSON.stringify(record))
    try {
      await this.save(copy, [])
    } catch (error) {
      await rm(token, { force: true }).catch(() => {})
      throw error
    }
    return this.open(id)
  }
  async deleted(id: string): Promise<RemovedChapter[]> {
    const directory = join(this.folder(id), 'deleted-chapters')
    let files: string[]
    try {
      files = await readdir(directory)
    } catch (error) {
      if (missing(error)) return []
      throw error
    }
    const rows: RemovedChapter[] = []
    // Read small recovery headers only; the documents remain on disk until restored.
    for (const f of files.filter((x) => x.endsWith('.json') && safeId(x.slice(0, -5))).slice(0, 1000)) {
      const fd = await open(join(directory, f), 'r')
      try {
        const head = Buffer.alloc(3500)
        const { bytesRead } = await fd.read(head, 0, head.length, 0)
        const text = head.subarray(0, bytesRead).toString()
        const end = text.indexOf(',"section":')
        if (end < 0) continue
        const row = JSON.parse(text.slice(0, end) + '}') as RemovedChapter
        if (row.id === f.slice(0, -5) && typeof row.title === 'string') rows.push(row)
      } finally {
        await fd.close()
      }
    }
    return rows.sort((a, b) => b.removedAt - a.removedAt)
  }
  async undelete(id: string, token: string) {
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project not found.')
    const { project: p } = m
    const path = this.recoveryFile(id, token)
    const record = JSON.parse((await limitedRead(path, chapterLimit + 4000)).toString()) as ChapterRecovery
    if (record.id !== token) throw new Error('Wrong chapter recovery.')
    const s = checkSection(record.section)
    if (!p.chapters.some((c) => c.id === s.id)) {
      const after = p.chapters.findIndex((c) => c.id === record.after)
      const position = record.after ? (after >= 0 ? after + 1 : p.chapters.length) : 0
      const kind =
        record.kind === 'intro' && position === 0 && p.chapters[0]?.kind !== 'intro' ? 'intro' : 'chapter'
      const index = kind === 'chapter' && position === 0 && p.chapters[0]?.kind === 'intro' ? 1 : position
      p.chapters.splice(index, 0, summarize(s, kind, String(record.title || 'فصل مستعاد')))
      p.active = s.id
      await this.save(p, [s])
    }
    await rm(path, { force: true })
    return this.open(id)
  }
  async asset(ref: Raster) {
    ref = checkRaster(ref)
    const path = join(this.root, 'images', ref.id)
    const bytes = await limitedRead(path, 8 * 1024 * 1024)
    const mime = bytes[0] === 137 ? ('image/png' as const) : ('image/jpeg' as const)
    verifyBytes(mime, bytes)
    if (sha(bytes) !== ref.id) throw new Error('Image checksum mismatch.')
    return { ...ref, mime, data: bytes.toString('base64') }
  }
  async putAsset(a: ByteImage) {
    const bytes = Buffer.from(a.data, 'base64')
    const verified = rasterAsset(bytes, a.mime, a.width, a.height)
    if (verified.id !== a.id || verified.data !== a.data) throw new Error('Invalid image data.')
    await atomicWrite(join(this.root, 'images', a.id), bytes)
    return checkRaster(a)
  }
  async save(p: Project, changes: Section[], archiveData?: Bundle['priorTranslations']) {
    p = checkProject(p)
    if (await this.realDirectory(join(this.root, 'trash', p.id))) throw new Error('This project is in Trash.')
    const old = await this.current(p.id)
    if (old) await this.validateChapters(old.value)
    let superseded: Manifest | undefined
    try {
      superseded = await this.manifest(p.id, 'previous.json')
    } catch {}
    const refs: { [key: string]: string } = {}
    const prior = old?.value
    const summaries = new Map(prior?.project.chapters.map((c) => [c.id, c]))
    const edited = new Map(changes.map((c) => [c.id, checkSection(c)]))
    if (edited.size !== changes.length || changes.length > p.chapters.length)
      throw new Error('Duplicate save.')
    for (const c of p.chapters) {
      const edit = edited.get(c.id)
      if (edit) {
        const raw = JSON.stringify(edit),
          version = sha(raw)
        if (Buffer.byteLength(raw) > chapterLimit) throw new Error('Chapter exceeds supported size.')
        if (version !== prior?.refs[c.id]) await atomicWrite(this.object(p.id, version), raw)
        refs[c.id] = version
        Object.assign(c, summarize(edit, c.kind, c.title))
        edited.delete(c.id)
      } else if (prior?.refs[c.id]) {
        // An unchanged chapter keeps the previous bytes and its computed summary.
        refs[c.id] = prior.refs[c.id]
        const saved = summaries.get(c.id)!
        Object.assign(c, { title: saved.title, words: saved.words, notes: saved.notes })
      } else throw new Error('Chapter content was not supplied.')
    }
    if (edited.size) throw new Error('Cannot edit a chapter from another project.')
    let archive = prior?.archive
    if (archiveData && Object.keys(archiveData).length) {
      const raw = JSON.stringify(archiveData)
      if (Buffer.byteLength(raw) > chapterLimit) throw new Error('Archived data exceeds supported size.')
      archive = sha(raw)
      await atomicWrite(this.object(p.id, archive), raw)
    }
    p.updated = Math.max(Date.now(), (prior?.project.updated ?? 0) + 1)
    const next = { project: p, refs, archive }
    if (prior)
      await atomicWrite(join(this.folder(p.id), 'previous.json'), JSON.stringify(prior))
    await atomicWrite(join(this.folder(p.id), 'manifest.json'), JSON.stringify(next))
    // Keep both complete generations. Prune normally superseded chunks; crash orphans are left alone.
    if (superseded) {
      const kept = new Set([
        ...Object.values(refs),
        ...Object.values(prior?.refs || {}),
        archive,
        prior?.archive,
      ])
      await Promise.all(
        [...Object.values(superseded.refs), superseded.archive].map(async (ref) => {
          if (ref && !kept.has(ref)) await rm(this.object(p.id, ref), { force: true }).catch(() => {})
        }),
      )
    }
    return p
  }
  async bundle(id: string): Promise<Bundle> {
    const m = (await this.current(id))?.value
    if (!m) throw new Error('Project was not found.')
    return this.bundleFrom(m)
  }
  private async bundleFrom(m: Manifest): Promise<Bundle> {
    const sections: Section[] = []
    let remaining = projectLimit
    const spend = (n: number) => {
      remaining -= n
      if (remaining < 0) throw new Error('Saved copy exceeds supported size.')
    }
    for (const c of m.project.chapters) {
      spend((await lstat(this.object(m.project.id, m.refs[c.id]))).size)
      sections.push(await this.readFrom(m, c.id))
    }
    let priorTranslations: Bundle['priorTranslations']
    if (m.archive) {
      const bytes = await limitedRead(this.object(m.project.id, m.archive), chapterLimit)
      spend(bytes.length)
      if (sha(bytes) !== m.archive) throw new Error('Archive revision checksum mismatch.')
      priorTranslations = JSON.parse(bytes.toString())
    }
    const images: ByteImage[] = []
    for (const r of extractAssets(m.project, sections).values()) {
      const image = await this.asset(r)
      spend(image.data.length)
      images.push(image)
    }
    return {
      schema: 'warraq-backup/2',
      project: m.project,
      sections,
      images,
      sourceNotices: credits(sections.map((s) => s.doc)),
      priorTranslations,
    }
  }
  async restore(b: Bundle) {
    const project = { ...b.project, id: uid() }
    for (const img of b.images) await this.putAsset(img)
    return this.save(project, b.sections, b.priorTranslations)
  }
  async content(id: string, chapterIds?: string[]) {
    const manifest = (await this.current(id))?.value
    if (!manifest) throw new Error('Project was not found.')
    const project = manifest.project
    const want = new Set(chapterIds || project.chapters.map((c) => c.id))
    const sections: Section[] = []
    let bytes = 0
    const budget = (n: number) => {
      bytes += n
      if (bytes > outputLimits.storedBytes) throw new Error('Export size limit. Choose individual volumes explicitly.')
    }
    for (const c of project.chapters) if (want.has(c.id)) {
      const s = await this.readFrom(manifest, c.id)
      budget(Buffer.byteLength(JSON.stringify(s)))
      sections.push(s)
    }
    if (!sections.length || sections.length !== want.size) throw new Error('Invalid export boundaries.')
    const images: ByteImage[] = []
    for (const r of extractAssets(project, sections).values()) {
      const a = await this.asset(r)
      budget(a.data.length)
      images.push(a)
    }
    return { project, sections, images }
  }
  async last(): Promise<string | undefined> {
    try {
      const id = (await limitedRead(join(this.root, 'active.txt'), 500)).toString()
      return safeId(id) && await this.realDirectory(this.folder(id)) ? id : undefined
    } catch {
      return undefined
    }
  }
  async remember(id: string) {
    if (safeId(id)) await atomicWrite(join(this.root, 'active.txt'), id)
  }
  async writeBackup(file: string, id: string) {
    const raw = JSON.stringify(await this.bundle(id))
    if (Buffer.byteLength(raw) > projectLimit) throw new Error('Backup exceeds supported size.')
    await atomicWrite(file, raw)
  }
}
