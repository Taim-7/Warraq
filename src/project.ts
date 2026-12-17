import type { JSONContent } from '@tiptap/core'
import { specialParagraph } from './author-styles.ts'
import {cleanNoteHeading,noteSeriesOf,type NoteHeadings} from './note-series.ts'
import { validFirstLine, validBodyIndent } from './paragraph-indent.ts'
import {
  applyPreset,
  demoBook,
  presets,
  noteLabels,
  parseNote,
  readBackup,
  safeId,
  uid,
  type Book,
  type Layout,
  type Note,
  type Translation,
} from './book.ts'

import { quoteCitation } from './citation-format.ts'
import { checkOrigin, excerptLabel, hadithOrigin, type Origin } from './sources.ts'
import { SHAMELA_QUOTE_LIMIT } from './shamela-contract.ts'
import { checkDataBlock } from './figures.ts'
import { dividerDesign } from './divisions.ts'

export type Align = 'start' | 'center' | 'end'
export const palettes = [
  { name: 'أخضر حبري', color: '#165449' },
  { name: 'أزرق ليلي', color: '#243a5e' },
  { name: 'عنّابي', color: '#632e39' },
  { name: 'فحمي', color: '#33373a' },
  { name: 'رملي', color: '#735635' },
] as const
export type Raster = { id: string; width: number; height: number }
export type Cover = { template: 'heritage' | 'study' | 'simple'; color: string; image?: Raster }
export type Box = {
  id: string
  text: string
  source: string
  locator: string
  align: Align
  scope: 'ayah' | 'surah' | 'quote'
  origin?: Origin
}
export type Picture = {
  id: string
  image: Raster
  caption: string
  alt: string
  align: Align
  width: 45 | 70 | 100
}
export type ChapterIndex = {
  id: string
  title: string
  words: number
  notes: number
  kind: 'intro' | 'chapter'
}
export type Section = { id: string; doc: JSONContent }
export type Project = {
  schema: 'warraq-project/2'
  id: string
  title: string
  author: string
  subtitle: string
  header: string
  footer?: string
  noteHeadings?: NoteHeadings
  updated: number
  layout: Layout
  cover: Cover
  chapters: ChapterIndex[]
  active: string
  starts: string[] // ID of the first chapter of volume 2, 3, …; first volume always exists.
}
export type ByteImage = Raster & { mime: 'image/png' | 'image/jpeg'; data: string }
export type Bundle = {
  schema: 'warraq-backup/2'
  project: Project
  sections: Section[]
  images: ByteImage[]
  priorTranslations?: Record<string, Translation>
  sourceNotices?: string[]
}
export const projectLimit = 128 * 1024 * 1024
export const chapterLimit = 12 * 1024 * 1024
export const defaultCover: Cover = { template: 'heritage', color: palettes[0].color }
export const badData = 'ملف المشروع غير سليم أو يتجاوز الحدود المدعومة.'
function need(cond: unknown): asserts cond {
  if (!cond) throw new Error(badData)
}
const obj = (a: unknown): a is Record<string, unknown> => !!a && typeof a === 'object' && !Array.isArray(a)
export const hashLike = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
export const lengthUtf8 = (s: string) => new TextEncoder().encode(s).length

function text(s: unknown, max: number): string {
  need(typeof s === 'string' && s.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))
  return s
}
function n(a: unknown, min: number, max: number, integer = true): number {
  need(
    typeof a === 'number' && Number.isFinite(a) && a >= min && a <= max && (!integer || Number.isInteger(a)),
  )
  return a
}
function direction(s: unknown): Align {
  need(s === 'start' || s === 'center' || s === 'end')
  return s
}
export function checkRaster(a: unknown): Raster {
  need(obj(a) && hashLike(a.id))
  return { id: a.id, width: n(a.width, 1, 8000), height: n(a.height, 1, 8000) }
}
export function checkBox(a: unknown): Box {
  need(obj(a) && safeId(a.id) && (a.scope === 'quote' || a.scope === 'ayah' || a.scope === 'surah'))
  const origin = a.origin ? checkOrigin(a.origin) : undefined
  const b: Box = {
    id: a.id,
    scope: a.scope,
    text: text(a.text, 60_000),
    source: text(a.source, 500),
    locator: text(a.locator, origin?.kind === 'personal' || origin?.kind === 'shamela' ? 500 : 220),
    align: direction(a.align),
    ...(origin ? { origin } : {}),
  }
  need(
    (!origin || (origin.kind !== 'personal' && origin.kind !== 'shamela') || !origin.excerpt || b.text.length === origin.excerpt.end - origin.excerpt.start) &&
    (origin?.kind !== 'shamela' || (b.scope === 'quote' && b.text.length <= SHAMELA_QUOTE_LIMIT)) &&
    b.text.trim() && (!hadithOrigin(b.origin) || b.scope === 'quote') && (a.scope === 'quote' || (b.source.trim() && (a.scope === 'surah' || b.locator.trim()))),
  )
  return b
}
export function checkPicture(a: unknown): Picture {
  need(obj(a) && safeId(a.id) && (a.width === 45 || a.width === 70 || a.width === 100))
  return {
    id: a.id,
    image: checkRaster(a.image),
    caption: text(a.caption, 500),
    alt: text(a.alt, 300),
    align: direction(a.align),
    width: a.width,
  }
}
export function checkCover(a: unknown): Cover {
  need(obj(a) && (a.template === 'heritage' || a.template === 'study' || a.template === 'simple'))
  const color = text(a.color, 7)
  need(/^#[0-9a-f]{6}$/i.test(color))
  const cover: Cover = { template: a.template, color }
  if (a.image) cover.image = checkRaster(a.image)
  return cover
}
function checkLayout(a: unknown): Layout {
  need(
    obj(a) &&
      typeof a.preset === 'string' &&
      Object.hasOwn(presets, a.preset) &&
      (a.trim === 'A4' || a.trim === 'A5'),
  )
  need(Object.values(presets).some((p) => p.font === a.font))
  const flags = ['cover', 'toc', 'running', 'bibliography'] as const
  for (const k of flags) need(typeof a[k] === 'boolean')
  return {
    preset: a.preset as Layout['preset'],
    font: a.font as Layout['font'],
    trim: a.trim,
    size: n(a.size, 11, 23),
    leading: n(a.leading, 1.4, 2.5, false),
    margin: n(a.margin, 12, 34),
    cover: a.cover as boolean,
    toc: a.toc as boolean,
    ...(a.tocDepth === 1 || a.tocDepth === 2 || a.tocDepth === 3 || a.tocDepth === 4 ? { tocDepth: a.tocDepth } : {}),
    running: a.running as boolean,
    bibliography: a.bibliography as boolean,
  }
}
export function checkProject(a: unknown): Project {
  need(obj(a) && a.schema === 'warraq-project/2' && safeId(a.id) && safeId(a.active))
  need(Array.isArray(a.chapters) && a.chapters.length >= 1 && a.chapters.length <= 2000)
  const ids = new Set<string>()
  const chapters: ChapterIndex[] = a.chapters.map((c: unknown, i: number) => {
    need(
      obj(c) && safeId(c.id) && !ids.has(c.id) && (c.kind === 'chapter' || (c.kind === 'intro' && i === 0)),
    )
    ids.add(c.id)
    return {
      id: c.id,
      title: text(c.title, 500),
      kind: c.kind,
      words: n(c.words, 0, 9e6),
      notes: n(c.notes, 0, 1e5),
    }
  })
  need(ids.has(a.active) && Array.isArray(a.starts))
  const starts = a.starts
  need(
    starts.length <= 99 &&
      starts.every((id) => typeof id === 'string' && ids.has(id) && id !== chapters[0].id),
  )
  need(new Set(starts).size === starts.length)
  const headings:NoteHeadings={}
  if (a.noteHeadings!==undefined) {
    need(obj(a.noteHeadings)&&Object.keys(a.noteHeadings).length<=3)
    for (const [key,raw] of Object.entries(a.noteHeadings)) {
      const series=noteSeriesOf(key), title=cleanNoteHeading(raw)
      need(series&&title)
      headings[series]=title
    }
  }
  return {
    schema: a.schema,
    id: a.id,
    active: a.active,
    chapters,
    starts: chapters.filter((c) => starts.includes(c.id)).map((c) => c.id),
    title: text(a.title, 180),
    author: text(a.author, 180),
    subtitle: text(a.subtitle, 300),
    header: text(a.header, 180),
    ...(a.footer===undefined?{}:{footer:text(a.footer,180)}),
    ...(Object.keys(headings).length?{noteHeadings:headings}:{}),
    updated: n(a.updated, 0, Number.MAX_SAFE_INTEGER),
    cover: checkCover(a.cover),
    layout: checkLayout(a.layout),
  }
}

const blockTypes = [
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'quoteBox',
  'picture',
  'dataBlock',
  'pageBreak',
  'sceneBreak',
]
const inlineTypes = ['text', 'hardBreak', 'footnote', 'sourceQuote']
const allTypes = ['doc', ...blockTypes, 'listItem', ...inlineTypes]
const marks = ['bold', 'italic', 'underline', 'strike']
function sanitizeNode(a: unknown, level = 0): JSONContent {
  need(
    level < 30 &&
      obj(a) &&
      typeof a.type === 'string' &&
      allTypes.includes(a.type) &&
      (level === 0) === (a.type === 'doc'),
  )
  const x: JSONContent = { type: a.type }
  const attrs = obj(a.attrs) ? a.attrs : {}
  if (a.type === 'text') {
    x.text = text(a.text, 1_000_000)
    need(x.text.length)
    if (a.marks !== undefined) {
      need(Array.isArray(a.marks) && a.marks.length <= 4)
      x.marks = a.marks.map((m) => {
        need(obj(m) && typeof m.type === 'string' && marks.includes(m.type))
        return { type: m.type }
      })
    }
    return x
  }
  if (a.type === 'sourceQuote') { const box = checkBox(attrs); need(!!box.origin); return { ...x, attrs: box } }
  if (a.type === 'quoteBox') return { ...x, attrs: checkBox(attrs) }
  if (a.type === 'picture') return { ...x, attrs: checkPicture(attrs) }
  if (a.type === 'dataBlock') return { ...x, attrs: checkDataBlock(attrs) }
  if (a.type === 'footnote') {
    need(Object.hasOwn(noteLabels, String(attrs.kind)))
    return { ...x, attrs: parseNote(attrs) }
  }
  if (attrs.dir !== undefined && attrs.dir !== null) {
    need(attrs.dir === 'rtl' || attrs.dir === 'ltr' || attrs.dir === 'auto')
    x.attrs = { dir: attrs.dir }
  }
  if (a.type === 'paragraph' && validBodyIndent(attrs.bodyIndent)) x.attrs = {...x.attrs,bodyIndent:attrs.bodyIndent}
  if (a.type === 'paragraph' && attrs.firstLine === true) x.attrs = { ...x.attrs, firstLine:true,
    ...(validFirstLine(attrs.firstLineDistance) ? {firstLineDistance:attrs.firstLineDistance} : {}) }
  if (a.type==='paragraph' && specialParagraph(attrs.authorStyle)) x.attrs={...x.attrs,authorStyle:attrs.authorStyle}
  if (a.type === 'heading') {
    need(attrs.level === 1 || attrs.level === 2 || attrs.level === 3 || attrs.level === 4)
    x.attrs = { ...x.attrs, level: attrs.level, uid: safeId(attrs.uid) ? attrs.uid : uid() }
  }
  if (a.type === 'orderedList') {
    x.attrs = { ...x.attrs, start: n(attrs.start ?? 1, 0, 1e7 - 1) }
    if (['a', 'A', 'i', 'I', '1'].includes(String(attrs.type))) x.attrs.type = attrs.type
  }
  if (a.type === 'pageBreak' || a.type === 'sceneBreak') {
    need(level === 1 && a.content === undefined && a.marks === undefined)
    return a.type === 'sceneBreak' ? { ...x, attrs: { design: dividerDesign(attrs.design) } } : x
  }
  if (a.type === 'hardBreak') return x
  const list = a.content ?? []
  need(Array.isArray(list) && list.length <= 60_000)
  const child = list.map((b) => sanitizeNode(b, level + 1))
  if (a.type === 'paragraph' || a.type === 'heading') need(child.every((c) => inlineTypes.includes(c.type!)))
  if (a.type === 'orderedList' || a.type === 'bulletList')
    need(child.length && child.every((c) => c.type === 'listItem'))
  if (a.type === 'listItem')
    need(child[0]?.type === 'paragraph' && child.every((c) => blockTypes.includes(c.type!)))
  if (a.type === 'doc' || a.type === 'blockquote')
    need(child.length && child.every((c) => blockTypes.includes(c.type!)))
  if (child.length) x.content = child
  return x
}
export function checkSection(s: unknown): Section {
  need(obj(s) && safeId(s.id))
  return { id: s.id, doc: sanitizeNode(s.doc) }
}
const wordsOf = (s: string) => (s.match(/[\p{L}\p{N}\p{M}]+/gu) || []).length
export function summarize(s: Section, kind: ChapterIndex['kind'], fallback: string): ChapterIndex {
  let words = 0,
    notes = 0,
    title = ''
  function visit(x: JSONContent) {
    if (x.type === 'text') words += wordsOf(x.text || '')
    if (x.type === 'heading' && x.attrs?.level === 1 && !title)
      title =
        x.content
          ?.map((c) => c.text || '')
          .join('')
          .trim() || ''
    if (x.type === 'quoteBox' || x.type === 'sourceQuote') words += wordsOf(String(x.attrs?.text || ''))
    if (x.type === 'footnote' || x.type === 'sourceQuote') notes++
    x.content?.forEach(visit)
  }
  visit(s.doc)
  return { id: s.id, kind, title: (title || fallback || 'فصل بلا عنوان').slice(0, 500), words, notes }
}
export function newSection(title: string): Section {
  const id = uid()
  return {
    id,
    doc: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1, uid: uid() }, content: [{ type: 'text', text: title }] },
        { type: 'paragraph' },
      ],
    },
  }
}
export function newProject(
  details: Partial<Pick<Project, 'title' | 'author' | 'subtitle' | 'header' | 'cover'>> = {},
) {
  const intro = newSection('المقدمة')
  const project: Project = {
    schema: 'warraq-project/2',
    id: uid(),
    title: details.title || 'كتاب بلا عنوان',
    author: details.author || '',
    subtitle: details.subtitle || '',
    header: details.header || '',
    updated: Date.now(),
    layout: applyPreset('heritage'),
    cover: details.cover || { ...defaultCover },
    chapters: [summarize(intro, 'intro', 'المقدمة')],
    active: intro.id,
    starts: [],
  }
  return { project, sections: [intro] }
}

export function migrateV1(source: Book) {
  const p = newProject().project
  const sections: Section[] = []
  let active: Section | undefined
  for (const node of source.document.content || []) {
    if (!active || (node.type === 'heading' && node.attrs?.level === 1)) {
      active = { id: uid(), doc: { type: 'doc', content: [] } }
      sections.push(active)
    }
    active.doc.content!.push(node)
  }
  if (!sections.length) sections.push(newSection('المقدمة'))
  Object.assign(p, {
    title: source.title || p.title,
    author: source.author,
    subtitle: source.subtitle,
    header: source.header,
    ...(source.footer ? {footer:source.footer} : {}),
    layout: source.layout,
    cover: { template: source.layout.preset, color: presets[source.layout.preset].color },
    active: sections[0].id,
    chapters: sections.map((s, i) =>
      summarize(
        s,
        i === 0 && s.doc.content?.[0].type !== 'heading' ? 'intro' : 'chapter',
        i === 0 ? 'المقدمة' : 'فصل بلا عنوان',
      ),
    ),
  })
  return {
    schema: 'warraq-backup/2' as const,
    project: p,
    sections,
    images: [],
    priorTranslations: source.translations,
  }
}
export function extractAssets(project: Project, sections: Section[]) {
  const assets = new Map<string, Raster>()
  if (project.cover.image) assets.set(project.cover.image.id, project.cover.image)
  const visit = (s: JSONContent) => {
    if (s.type === 'picture') {
      const p = checkPicture(s.attrs)
      assets.set(p.image.id, p.image)
    }
    s.content?.forEach(visit)
  }
  sections.forEach((s) => visit(s.doc))
  return assets
}
export function readProjectBackup(input: string): Bundle {
  need(input.length <= projectLimit && lengthUtf8(input) <= projectLimit)
  const a = JSON.parse(input)
  if (a?.schema === 'warraq/1') return migrateV1(readBackup(input))
  need(obj(a) && a.schema === 'warraq-backup/2' && Array.isArray(a.sections) && Array.isArray(a.images))
  const p = checkProject(a.project)
  const sections = a.sections.map(checkSection)
  need(sections.length === p.chapters.length && sections.every((s, i) => s.id === p.chapters[i].id))
  const refs = extractAssets(p, sections)
  need(a.images.length === refs.size && a.images.length <= 5000)
  const images = a.images.map((x: unknown): ByteImage => {
    const ref = checkRaster(x)
    need(
      obj(x) &&
        (x.mime === 'image/png' || x.mime === 'image/jpeg') &&
        typeof x.data === 'string' &&
        x.data.length < 12e6,
    )
    need(/^[A-Za-z0-9+/]+={0,2}$/.test(x.data) && refs.has(ref.id))
    refs.delete(ref.id)
    return { ...ref, mime: x.mime, data: x.data }
  })
  let priorTranslations: Record<string, Translation> | undefined
  if (a.priorTranslations !== undefined) {
    // Preserve valid v1 data as an archive. It is never in the reader or a public edition.
    const old = demoBook()
    old.translations = a.priorTranslations as Record<string, Translation>
    priorTranslations = readBackup(JSON.stringify(old)).translations
  }
  return { schema: 'warraq-backup/2', project: p, sections, images, priorTranslations }
}
export type Volume = { number: number; chapters: ChapterIndex[]; words: number }
export function volumes(p: Pick<Project, 'chapters' | 'starts'>): Volume[] {
  const groups: Volume[] = []
  for (const c of p.chapters) {
    if (!groups.length || p.starts.includes(c.id))
      groups.push({ number: groups.length + 1, chapters: [], words: 0 })
    const g = groups.at(-1)!
    g.chapters.push(c)
    g.words += c.words
  }
  return groups
}
export function suggestVolumeCount(cs: ChapterIndex[], targetWords: number) {
  const sum = cs.reduce((t, c) => t + c.words, 0)
  if (!Number.isFinite(targetWords) || targetWords < 1) return 1
  return Math.max(1, Math.min(100, cs.length, Math.ceil(sum / targetWords)))
}
export function suggestVolumes(cs: ChapterIndex[], wanted: number): string[] {
  if (cs.length < 2) return []
  // Use whole chapters, weighting equally only where a draft has no text.
  const weight = cs.map((c) => Math.max(1, c.words))
  const prefix = [0]
  weight.forEach((w) => prefix.push(prefix.at(-1)! + w))
  const count = Math.max(1, Math.min(cs.length, 100, Math.floor(wanted) || 1))
  const ends: string[] = []
  let from = 0
  for (let remaining = count; remaining > 1; remaining--) {
    const goal = prefix[from] + (prefix.at(-1)! - prefix[from]) / remaining
    let k = from + 1
    while (k < cs.length - remaining + 1 && Math.abs(prefix[k + 1] - goal) <= Math.abs(prefix[k] - goal)) k++
    ends.push(cs[k].id)
    from = k
  }
  return ends
}
export function volumeWordBook(p: Project, sections: Section[], number?: number) {
  return {
    schema: 'warraq/1' as const,
    id: p.id,
    title: p.title,
    subtitle: p.subtitle,
    author: p.author,
    header: p.header,
    ...(p.footer ? {footer:p.footer} : {}),
    updated: p.updated,
    layout: p.layout,
    document: { type: 'doc', content: sections.flatMap((s) => s.doc.content || []) },
    translations: {},
    volume: number && volumes(p).length > 1 ? number : undefined,
  }
}
export function boxProvenance(b: Box) {
  if (b.origin?.kind === 'shamela') return quoteCitation(b)
  return [
    b.scope === 'quote'
      ? b.source
      : b.source
        ? b.source.startsWith('سورة ')
          ? b.source
          : 'سورة ' + b.source
        : '',
    b.locator,
    excerptLabel(b.origin),
  ]
    .filter(Boolean)
    .join('، ')
}
export function collectNotes(s: Section) {
  const notes: Note[] = []
  function visit(n: JSONContent) {
    if (n.type === 'footnote') notes.push(parseNote(n.attrs || {}))
    n.content?.forEach(visit)
  }
  visit(s.doc)
  return notes
}
