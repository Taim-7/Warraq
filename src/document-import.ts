import { cleanNoteHeading,seriesLabels,type NoteHeadings,type NoteSeries } from './note-series.ts'
import { wordParagraphStyle } from './author-styles.ts'
import { unsupportedWordNumbering, wordNumbering } from './word-numbering.ts'
import { validFirstLine, validBodyIndent } from './paragraph-indent.ts'
import { inflateRawSync, crc32 } from 'node:zlib'
import { SaxesParser } from 'saxes'
import type { JSONContent } from '@tiptap/core'
import { emptyNote, uid } from './book.ts'
import { chapterLimit, projectLimit, checkSection, newProject, summarize, type Bundle, type Section } from './project.ts'

import { importLimits, type ImportWarning, type PdfReviewPage } from './import-contract.ts'
const parts = new Set(['[Content_Types].xml','word/document.xml','word/styles.xml','word/footnotes.xml','word/endnotes.xml','word/numbering.xml'])
const xmlNS = new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main'])
const mimeNS = 'http://schemas.openxmlformats.org/package/2006/content-types'
type Elem = { name: string; ns: string; attrs: Map<string,string>; text: string; children: Elem[] }
export type ImportDraft = { bundle: Bundle; warnings: ImportWarning[]; pages?: number; review?:PdfReviewPage[] }
export type ExtractedLine = {
  text: string
  dir: 'ltr' | 'rtl'
  boundary?: boolean
  geometry?: { left: number; right: number; baseline: number; height: number }
}
export type ExtractedPage = { number: number; lines: ExtractedLine[]; layout?: 'columns' | 'check' }

// Raised/source note labels can start their own row in Arabic/English books.
// Keep these beginnings separate rather than joining them to unfinished prose.
const pdfNoteStart = /^\s*(?:\[(?:[ETR])?[0-9٠-٩۰-۹]+\]|\((?:[ETR])?[0-9٠-٩۰-۹]+\))(?:\s|$)/u
function pdfParagraphs(lines: ExtractedLine[]) {
  const blocks: ExtractedLine[] = []
  let previous: ExtractedLine | undefined
  for (const line of lines) {
    const a = previous?.geometry, b = line.geometry
    const last = blocks.at(-1)
    // Only join a substantial, unfinished line to a nearby line at the
    // same column edge and font size. Keep uncertain boundaries editable.
    const wrapped = !line.boundary && a && b && last && previous && previous.dir === line.dir &&
      previous.text.trim().length >= 30 && a.right - a.left >= a.height * 13 &&
      !/[.!?؟؛…:]\s*$/u.test(previous.text) &&
      !/^\s*(?:[•◦▪]|[0-9٠-٩۰-۹]+[.)])/u.test(line.text) && !pdfNoteStart.test(line.text) &&
      Math.abs(a.height - b.height) <= a.height * .12 &&
      a.baseline - b.baseline >= a.height * .85 && a.baseline - b.baseline <= a.height * 1.75 &&
      Math.abs(line.dir === 'rtl' ? a.right - b.right : a.left - b.left) <= a.height * .45 &&
      Math.min(a.right, b.right) - Math.max(a.left, b.left) >= Math.min(a.right-a.left, b.right-b.left) * .9 &&
      last.text.length + line.text.length < 24000
    if (wrapped) last.text = last.text.trimEnd() + ' ' + line.text.trimStart()
    else blocks.push({ ...line })
    previous = line
  }
  return blocks
}
const bad = () => new Error('This file could not be read as a supported, unencrypted Word document.')
function need(condition: unknown): asserts condition { if (!condition) throw bad() }
const u16 = (b: Buffer,n: number) => b.readUInt16LE(n)
const u32 = (b: Buffer,n: number) => b.readUInt32LE(n)

/** Read only the small fixed subset needed for editing. No file is expanded to the filesystem. */
function selectedParts(b: Buffer) {
  need(b.length >= 22 && b.length <= importLimits.docxBytes)
  let end = b.length - 22
  const min = Math.max(0, end - 65535)
  while (end >= min && (u32(b,end) !== 0x06054b50 || end + 22 + u16(b,end+20) !== b.length)) end--
  need(end >= min && u16(b,end+4) === 0 && u16(b,end+6) === 0)
  const entries = u16(b,end+10), start = u32(b,end+16), size = u32(b,end+12)
  need(entries > 0 && entries <= 8192 && entries === u16(b,end+8) && start + size === end)
  const output = new Map<string,Buffer>()
  let cursor = start, expanded = 0
  for (let i = 0; i < entries; i++) {
    need(cursor + 46 <= end && u32(b,cursor) === 0x02014b50)
    const flags = u16(b,cursor+8), method = u16(b,cursor+10), crc = u32(b,cursor+16)
    const compressed = u32(b,cursor+20), expected = u32(b,cursor+24), off = u32(b,cursor+42)
    const n = u16(b,cursor+28)
    need(n > 0 && cursor + 46 + n <= end)
    const name = b.toString('utf8',cursor+46,cursor+46+n)
    cursor += 46 + n + u16(b,cursor+30) + u16(b,cursor+32)
    need(cursor <= end)
    if (!parts.has(name)) continue
    need(!output.has(name) && (flags & ~(0x800|0x8|0x6)) === 0 && (method === 0 || method === 8))
    if (expected > importLimits.wordPartBytes || (expanded += expected) > importLimits.wordExpandedBytes)
      throw new Error('This Word file exceeds the editable XML limit. Try individual volumes.')
    need(off + 30 + n <= start)
    need(u32(b,off) === 0x04034b50 && flags === u16(b,off+6) && method === u16(b,off+8) && n === u16(b,off+26))
    need(b.toString('utf8',off+30,off+30+n) === name)
    const data = off+30+n+u16(b,off+28)
    need(data + compressed <= start && (method !== 0 || compressed === expected))
    const slice = b.subarray(data,data+compressed)
    const value = method === 0 ? slice : inflateRawSync(slice, { maxOutputLength: Math.max(1,expected) })
    need(value.length === expected && crc32(value) === crc)
    output.set(name,value)
  }
  need(cursor === end && output.has('word/document.xml') && output.has('[Content_Types].xml'))
  return output
}

function xml(buf: Buffer) {
  const doc: Elem = { name: '', ns: '', attrs: new Map(), text: '', children: [] }, stack = [doc]
  let count = 0
  const parser = new SaxesParser({ xmlns: true })
  parser.on('doctype', () => { throw bad() })
  parser.on('error', () => { throw bad() })
  parser.on('opentag', (tag) => {
    if (++count > importLimits.wordElements) throw new Error('This Word file has too many XML elements in an editable part. Try individual volumes.')
    need(stack.length < 64 && Object.keys(tag.attributes).length < 151)
    const item: Elem = { name: tag.local, ns: tag.uri, attrs: new Map(), text: '', children: [] }
    for (const a of Object.values(tag.attributes)) {
      if (xmlNS.has(a.uri) || (!a.uri && tag.uri === mimeNS) ||
          (a.uri === 'http://schemas.microsoft.com/office/word/2012/wordml' && a.local === 'restartNumberingAfterBreak'))
        item.attrs.set(a.local, a.value)
    }
    stack.at(-1)!.children.push(item)
    stack.push(item)
  })
  parser.on('text', (value) => { const e = stack.at(-1)!; if (e.name === 't' && xmlNS.has(e.ns)) e.text += value })
  parser.on('cdata', (value) => { const e = stack.at(-1)!; if (e.name === 't' && xmlNS.has(e.ns)) e.text += value })
  parser.on('closetag', () => { stack.pop() })
  // Office supports UTF-8 and XML parts with a UTF-16 BOM.
  const charset = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8'
  const decoder = new TextDecoder(charset, {fatal:true})
  for (let i=0; i<buf.length; i+=65536)
    parser.write(decoder.decode(buf.subarray(i,i+65536),{stream:true}))
  parser.write(decoder.decode()).close()
  need(stack.length === 1 && doc.children.length === 1)
  return doc.children[0]
}

const is = (e: Elem | undefined, name: string) => !!e && e.name === name && xmlNS.has(e.ns)
const kid = (n: Elem | undefined, name: string) => n?.children.find((c) => is(c,name))
const val = (e: Elem | undefined) => e?.attrs.get('val')
const attr = (e: Elem, name: string) => e.attrs.get(name)
const active = (e: Elem | undefined) => e ? !['0','off','false','none'].includes(val(e) ?? '') : undefined
function clean(t: string) { return t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') }
function direction(s: string): 'rtl' | 'ltr' {
  const first = s.match(/\p{L}/u)?.[0] || ''
  return /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(first) ? 'rtl' : 'ltr'
}
const readable = (s: string) => clean(s).trim().slice(0,180)
function getHeading(p: Elem | undefined, style?: Elem) {
  const code = val(kid(p,'outlineLvl'))
  if (code === '0' || code === '1' || code === '2' || code === '3') return (+code + 1) as 1|2|3|4
  if (code !== undefined) return 0
  const names = [val(kid(style,'name')),style?.attrs.get('styleId')]
  for (const name of names) {
    const n = name?.replace(/\s/g,'').match(/^(?:heading|عنوان)([1234١٢٣٤])$/i)?.[1]
    if (n) return (+'1234١٢٣٤'.split('').indexOf(n) % 4 + 1) as 1|2|3|4
  }
  return undefined
}
const formatterProperties = ['b','bCs','i','iCs','u','strike','dstrike','rtl','cs'] as const
type RunFormat = Partial<Record<(typeof formatterProperties)[number], boolean>>
type Marks = {type:string}[]
function applyRun(base: RunFormat, properties: Elem | undefined, layer: 'default' | 'style' | 'direct'): RunFormat {
  if (!properties) return base
  const result = { ...base }
  for (const key of formatterProperties) {
    const chosen = active(kid(properties,key))
    if (chosen === undefined) continue
    if (layer === 'style' && ['b','bCs','i','iCs','strike','dstrike'].includes(key)) {
      // ISO style toggles invert inherited values when true; false leaves them alone.
      if (chosen) result[key] = !result[key]
    } else result[key] = chosen
  }
  return result
}
function runMarks(s: RunFormat, complex: boolean): Marks {
  return [
    [complex ? s.bCs : s.b,'bold'],
    [complex ? s.iCs : s.i,'italic'],
    [s.u,'underline'],
    [s.strike || s.dstrike,'strike'],
  ].filter(([on]) => on).map(([,type]) => ({type:String(type)}))
}
function styledText(text: string, opts: RunFormat, dir: boolean | undefined, add: (text: string, marks: Marks) => void) {
  const latin = runMarks(opts,false), complex = runMarks(opts,true)
  if (opts.cs || opts.rtl) { add(text,complex); return }
  if (JSON.stringify(latin) === JSON.stringify(complex)) { add(text,latin); return }
  // Split only when needed. Preserve the original code points and ordering;
  // neutral punctuation and inherited marks use the preceding strong script.
  const complexLetter = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u
  let rtl = dir ?? (direction(text) === 'rtl'), offset = 0, start = 0
  for (const ch of text) {
    if (/\p{L}/u.test(ch) && rtl !== complexLetter.test(ch)) {
      if (offset > start) add(text.slice(start, offset),rtl ? complex : latin)
      rtl = !rtl
      start = offset
    }
    offset += ch.length
  }
  if (offset > start) add(text.slice(start),rtl ? complex : latin)
}
function styleChain(styles: Map<string, Elem>, first: Elem | undefined) {
  const chain: Elem[] = [], seen = new Set<Elem>()
  for (let s = first; s && !seen.has(s) && chain.length < 16; s = styles.get(val(kid(s,'basedOn')) || '')) {
    chain.push(s); seen.add(s)
  }
  return chain
}
function noteText(n: Elem, skip?: Elem) {
  const paras: string[] = []
  const walk = (e: Elem, texts?: string[]) => {
    if (e === skip || is(e,'del') || is(e,'moveFrom')) return
    if (is(e,'p')) { const strings: string[] = []; for (const c of e.children) walk(c,strings); paras.push(strings.join('')); return }
    if (is(e,'t')) texts?.push(clean(e.text))
    if (is(e,'br') || is(e,'cr')) texts?.push('\n')
    if (is(e,'tab')) texts?.push(' ')
    if (is(e,'noBreakHyphen')) texts?.push('\u2011')
    if (is(e,'softHyphen')) texts?.push('\u00ad')
    for (const c of e.children) walk(c,texts)
  }
  walk(n)
  return paras.join('\n').trim()
}
type TypedWordNote = {series:NoteSeries; text:string; title?:string}
// Import-only guard for current custom titles. It follows the same constraints
// as the writer; the marker family is established by the style, not the title.
const typedNoteHeadingStyle = 'WarraqFootnoteSeriesHeading'
// A style alone or a lookalike T1 is insufficient. The caller also verifies
// the matching native custom mark after the footnote reference.
function ownTypedNote(n: Elem):TypedWordNote|undefined {
  const p = kid(n,'p'), runs = p?.children.filter(x => is(x,'r'))
  const heading = runs?.[1], style=val(kid(kid(heading,'rPr'),'rStyle'))
  if (!runs || !kid(runs[0],'footnoteRef')) return
  const raw=kid(heading,'t')?.text
  if(!raw||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(raw))return
  const words=raw.trim()
  if(!words.endsWith(':'))return
  for (const [key,label] of Object.entries(seriesLabels)) {
    const stock=words === label.en + ':' || words === label.ar + ':'
    if (style===typedNoteHeadingStyle&&stock)
      return {series:key as NoteSeries,text:noteText(n,heading)}
    if (style===typedNoteHeadingStyle+label.prefix) {
      const title=cleanNoteHeading(words.slice(0,-1))
      if(title)return {series:key as NoteSeries,text:noteText(n,heading),...(stock?{}:{title})}
    }
  }
}
class Draft {
  readonly bundle: Bundle
  readonly warnings = new Set<ImportWarning>()
  private section?: Section
  private chars = 0
  private count = 0
  private chapterChars = 0
  private chapterTitle = ''
  private continued = 0
  private readonly continuationLabels = new Map<string, string>()
  private readonly splitWord: boolean
  constructor(title: string, splitWord = false) {
    this.splitWord = splitWord
    const {project} = newProject({ title: readable(title) || 'Imported document' })
    project.layout.cover = false
    project.layout.running = false
    this.bundle = { schema:'warraq-backup/2', project, sections: [], images: [] }
  }
  push(node: JSONContent, length: number) {
    const heading = node.type === 'heading' && node.attrs?.level === 1
    const subdivide = this.splitWord && !heading && node.type !== 'pageBreak' && !!this.section &&
      (this.chapterChars + length > 720_000 || this.section.doc.content!.length >= 1800)
    if (!this.section || heading || subdivide) {
      if (this.bundle.sections.length >= 2000) throw new Error('Import would create more than 2,000 editable chapters.')
      if (!subdivide) {
        this.chapterTitle = heading ? node.content?.map((c) => c.text || '').join('').trim().slice(0,150) || '' : ''
        this.continued = 0
      }
      this.chapterChars = 0
      this.section = { id: uid(), doc: {type:'doc',content:[]} }
      this.bundle.sections.push(this.section)
      // Continuations are sidebar labels, not invented manuscript text.
      if (subdivide) {
        this.warnings.add('word-chapter-split')
        this.continuationLabels.set(this.section.id, (this.chapterTitle || this.bundle.project.title) + ' · ' + (++this.continued + 1))
        const previous = this.bundle.sections.at(-2)?.doc.content
        if (previous?.length && previous[previous.length - 1].type === 'pageBreak') this.section.doc.content!.push(previous.pop()!)
      }
    }
    if (++this.count > importLimits.draftBlocks || (this.chars += length) > importLimits.draftCharacters)
      throw new Error('The editable draft exceeds the combined text or paragraph limit. Try individual volumes.')
    this.chapterChars += length
    this.section.doc.content!.push(node)
    return this.section.id
  }
  finish(pages?: number): ImportDraft {
    need(this.bundle.sections.length)
    // Reject a too-large draft before the main process writes any chapter.
    let budget = projectLimit - 2 * 1024 * 1024
    this.bundle.sections = this.bundle.sections.map((input) => {
      const section = checkSection(input)
      const bytes = Buffer.byteLength(JSON.stringify(section))
      if (bytes >= chapterLimit || (budget -= bytes + 1) < 0)
        throw new Error('The editable chapters exceed Warraq storage limits. Try individual volumes.')
      return section
    })
    const {project,sections} = this.bundle
    project.active = sections[0].id
    project.chapters = sections.map((s) => summarize(s,'chapter',this.continuationLabels.get(s.id) || project.title))
    return { bundle:this.bundle, warnings:[...this.warnings], ...(pages !== undefined ? {pages} : {}) }
  }
}

export function importWord(bytes: Buffer, title: string): ImportDraft {
  const zip = selectedParts(bytes)
  const types = xml(zip.get('[Content_Types].xml')!)
  need(types.ns === mimeNS && types.name === 'Types' && types.children.some((c) => c.ns === mimeNS &&
    c.name === 'Override' && attr(c,'PartName') === '/word/document.xml' &&
    attr(c,'ContentType') === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))
  const body = kid(xml(zip.get('word/document.xml')!),'body')
  need(body)
  const draft = new Draft(title,true)
  // The 0.6 schema accepts real page-break blocks. If imported into an older
  // build of the same format, retain readable text and report the loss.
  const breakId = uid()
  const pageBreak: JSONContent = {type:'pageBreak'}
  let nativeBreaks = false
  try { nativeBreaks = checkSection({id:breakId,doc:{type:'doc',content:[pageBreak]}}).doc.content?.[0]?.type === pageBreak.type } catch {}
  const styles = new Map<string, Elem>(), characterStyles = new Map<string, Elem>()
  const stylePart = zip.get('word/styles.xml')
  const styleRoot = stylePart ? xml(stylePart) : undefined
  let defaultStyle: Elem | undefined
  for (const s of styleRoot?.children || []) {
    if (!is(s,'style') || !attr(s,'styleId')) continue
    if (attr(s,'type') === 'paragraph') {
      styles.set(attr(s,'styleId')!,s)
      if (['1','true','on'].includes(attr(s,'default') ?? '')) defaultStyle = s
    }
    if (attr(s,'type') === 'character') characterStyles.set(attr(s,'styleId')!,s)
  }
  const defaults = kid(styleRoot,'docDefaults')
  const defaultParagraph = kid(kid(defaults,'pPrDefault'),'pPr')
  const defaultRun = applyRun({},kid(kid(defaults,'rPrDefault'),'rPr'),'default')
  const numberingPart=zip.get('word/numbering.xml')
  const listLabel=wordNumbering(numberingPart?xml(numberingPart):undefined)
  const notes = new Map<string, string>(), endnotes = new Map<string, string>()
  const typedNotes = new Map<string, TypedWordNote>()
  const observedTitles=new Map<NoteSeries,string|null>()
  for (const [part, tag, into] of [['word/footnotes.xml','footnote',notes],['word/endnotes.xml','endnote',endnotes]] as const) {
    const data = zip.get(part)
    if (data) for (const f of xml(data).children) {
      if (is(f,tag) && /^[0-9]+$/.test(attr(f,'id') || '') && (!attr(f,'type') || attr(f,'type') === 'normal')) {
        const id = attr(f,'id')!, typed = tag === 'footnote' ? ownTypedNote(f) : undefined
        into.set(id, noteText(f))
        if (typed?.text) typedNotes.set(id,typed)
      }
    }
  }
  const firstLine = (props:Elem | undefined) => {
    const indent = kid(props,'ind')
    if (!indent) return
    // Character-unit and hanging indents are not equivalent to a positive
    // distance from the first-line margin. Don't guess a measurement.
    if (attr(indent,'hanging') !== undefined || attr(indent,'hangingChars') !== undefined ||
        attr(indent,'firstLineChars') !== undefined) return 0
    const v = attr(indent,'firstLine')
    if (v === undefined) return
    return /^\d{1,4}$/u.test(v) && validFirstLine(Number(v)) ? Number(v) : 0
  }
  const startIndent = (props:Elem|undefined, rtl:boolean) => {
    const ind=kid(props,'ind')
    if (!ind) return
    const edge=rtl?'right':'left'
    if (attr(ind,'startChars') !== undefined || attr(ind,edge+'Chars') !== undefined) return 0
    const value=attr(ind,'start') ?? attr(ind,edge)
    if (value === undefined) return
    return /^\d{1,4}$/u.test(value) && validBodyIndent(Number(value)) ? Number(value):0
  }
  function paragraph(p: Elem, insideTable: boolean) {
    const props = kid(p,'pPr'), id = val(kid(props,'pStyle'))
    let h = getHeading(props), dir = active(kid(props,'bidi')), pageBefore = active(kid(props,'pageBreakBefore'))
    let indent = firstLine(props)
    const style = id ? styles.get(id) : defaultStyle
    const authorStyle=id===wordParagraphStyle.subtitle||id==='Subtitle'?'subtitle':id===wordParagraphStyle['pull-quote']?'pull-quote':undefined
    if (h === undefined && id && !style && /^Heading[1234]$/i.test(id)) h = +id.slice(-1) as 1|2|3|4
    const chain = styleChain(styles, style)
    for (const s of chain) {
      const sp = kid(s,'pPr')
      h ??= getHeading(sp,s)
      dir ??= active(kid(sp,'bidi'))
      pageBefore ??= active(kid(sp,'pageBreakBefore'))
      indent ??= firstLine(sp)
    }
    dir ??= active(kid(defaultParagraph,'bidi'))
    pageBefore ??= active(kid(defaultParagraph,'pageBreakBefore'))
    indent ??= firstLine(defaultParagraph)
    const paragraphRun = chain.slice().reverse().reduce((format,s) => applyRun(format,kid(s,'rPr'),'style'),defaultRun)
    const inheritedNumbering=chain.map(s=>kid(kid(s,'pPr'),'numPr')).filter((n):n is Elem=>!!n)
    const label=listLabel(kid(props,'numPr'),inheritedNumbering,chain.flatMap(s=>attr(s,'styleId')||[]))
    if (label===unsupportedWordNumbering) draft.warnings.add('list-format')
    // A title styled as Heading 1 inside a flattened table cell does not
    // divide the surrounding manuscript into chapters.
    if (insideTable) h = 0
    const content: JSONContent[] = []
    let chars = 0, current = ''
    const append = (text: string, marks: {type:string}[]) => {
      const value = clean(text)
      if (!value) return
      chars += value.length
      need(chars <= 1_000_000 && content.length < 60000)
      const prior = content.at(-1)
      if (prior?.type === 'text' && JSON.stringify(prior.marks || []) === JSON.stringify(marks)) prior.text += value
      else content.push({type:'text',text:value,...(marks.length ? {marks} : {})})
      current += value
    }
    function addNote(text: string | undefined, end: boolean, typed?:TypedWordNote) {
      if (text && text.length <= 3000) {
        chars += text.length
        need(content.length < 60000 && chars <= 1_000_000)
        content.push({type:'footnote',attrs:{...emptyNote,text,...(typed?{series:typed.series}:{})}})
        if(typed) {
          // Empty is the stock title (either language); null is a conflict.
          const before=observedTitles.get(typed.series), title=typed.title||''
          observedTitles.set(typed.series,before===undefined||before===title?title:null)
        }
        if (end) draft.warnings.add('endnotes-to-footnotes')
      } else draft.warnings.add('unsupported-notes')
    }
    function readNode(e: Elem, format: RunFormat) {
      if (!xmlNS.has(e.ns)) {
        if (e.name === 'AlternateContent') draft.warnings.add('pictures')
        return
      }
      if (e.name === 'r') {
        const properties = kid(e,'rPr')
        const styleId = val(kid(properties,'rStyle')) || ''
        const styled = styleChain(characterStyles, characterStyles.get(styleId)).reverse()
          .reduce((acc,s) => applyRun(acc,kid(s,'rPr'),'style'),paragraphRun)
        format = applyRun(styled,properties,'direct')
        const ref = e.children.find(c=>is(c,'footnoteReference') || is(c,'endnoteReference'))
        if (ref && /^(?:1|on|true)$/u.test(attr(ref,'customMarkFollows') || '')) {
          const index = e.children.indexOf(ref), mark = e.children[index+1]
          const typed = is(ref,'footnoteReference') ? typedNotes.get(attr(ref,'id') || '') : undefined
          if (typed && is(mark,'t') && new RegExp('^'+seriesLabels[typed.series].prefix+'[1-9][0-9]{0,7}$','u').test(mark.text)) {
            for (const child of e.children) {
              if (child === ref) addNote(typed.text,false,typed)
              else if (child !== mark) readNode(child,format)
            }
            return
          }
          draft.warnings.add('custom-note-mark')
        }
      }
      if (e.name === 'pPr' || e.name === 'rPr' || e.name === 'sdtPr') return
      if (e.name === 't') { styledText(e.text,format,dir,append); return }
      if (e.name === 'tab') { styledText('  ',format,dir,append); return }
      if (e.name === 'noBreakHyphen') { styledText('\u2011',format,dir,append); return }
      if (e.name === 'softHyphen') { styledText('\u00ad',format,dir,append); return }
      if (e.name === 'br' || e.name === 'cr') {
        if (attr(e,'type') === 'page' && nativeBreaks) content.push(pageBreak)
        else {
          if (attr(e,'type') === 'page' || attr(e,'type') === 'column') draft.warnings.add('page-breaks')
          content.push({type:'hardBreak'})
        }
        current += ' '; return
      }
      if (e.name === 'footnoteReference' || e.name === 'endnoteReference') {
        const end = e.name === 'endnoteReference'
        addNote((end ? endnotes : notes).get(attr(e,'id') || ''),end)
        return
      }
      if (e.name === 'commentReference') { draft.warnings.add('unsupported-notes'); return }
      if (['drawing','pict','object'].includes(e.name)) { draft.warnings.add('pictures'); return }
      if (['instrText','fldChar','fldSimple'].includes(e.name)) draft.warnings.add('fields')
      if (['del','moveFrom','ins','moveTo'].includes(e.name)) draft.warnings.add('revisions')
      if (['del','moveFrom','delText','instrText'].includes(e.name)) return
      for (const c of e.children) readNode(c, format)
    }
    for (const item of p.children) readNode(item,paragraphRun)
    if (!current.trim()) h = 0
    const addPageBreak = () => {
      const activeSection = draft.bundle.sections.at(-1)
      if (activeSection && activeSection.doc.content!.at(-1)?.type !== 'pageBreak') draft.push(pageBreak,0)
    }
    if (pageBefore) {
      if (nativeBreaks && h !== 1) addPageBreak()
      else if (!nativeBreaks) draft.warnings.add('page-breaks')
    }
    const paraDir = dir === undefined ? direction(current) : dir ? 'rtl':'ltr'
    if (typeof label==='string') {
      // Honor an explicit break at the start without orphaning the list label
      // on the previous sheet. A genuinely empty numbered item has a label.
      const firstWord=content.findIndex(x=>x.type!=='pageBreak'&&x.type!=='hardBreak'&&
        (x.type==='footnote'||!!x.text?.trim()))
      content.splice(firstWord<0?content.length:firstWord,0,{type:'text',text:label}); chars+=label.length
      need(chars<=1_000_000&&content.length<60000)
      draft.warnings.add('list-labels-as-text')
    }
    const bodyIndent=[props,...chain.map(s=>kid(s,'pPr')),defaultParagraph]
      .map(p=>startIndent(p,paraDir==='rtl')).find(v=>v!==undefined)
    let carry: JSONContent[] = []
    let first = true
    const addPara = () => {
      draft.push({type:first && h ? 'heading':'paragraph',
        attrs:{dir:paraDir, ...(first && h ? {level:h,uid:uid()} :
          {...(!insideTable && !!indent ? {firstLine:true,firstLineDistance:indent} : {}),
            ...(!insideTable&&bodyIndent?{bodyIndent}:{}),
            ...(!insideTable&&authorStyle?{authorStyle}:{})})},content:carry},first ? chars : 0)
      first = false
      carry = []
    }
    const hasContent = () => carry.some(node => node.type === 'footnote' ||
      (node.type === 'text' && !!node.text?.trim()))
    let explicitBreak = false
    for (const node of content) {
      if (node.type !== 'pageBreak') { carry.push(node); continue }
      if (hasContent()) addPara()
      else carry = []
      addPageBreak()
      explicitBreak = true
    }
    // Empty Word paragraphs can exist solely to carry page breaks. Do not
    // manufacture a blank opening section, but keep normal in-chapter spacing.
    if (hasContent() || (!explicitBreak && first && draft.bundle.sections.length)) addPara()
  }
  function block(e: Elem, insideTable = false) {
    if (!xmlNS.has(e.ns)) {
      if (e.name === 'AlternateContent') draft.warnings.add('pictures')
      return
    }
    if (e.name === 'p') { paragraph(e, insideTable); return }
    if (e.name === 'tbl') draft.warnings.add('tables')
    if (['del','moveFrom','ins','moveTo'].includes(e.name)) draft.warnings.add('revisions')
    if (['altChunk','drawing','object'].includes(e.name)) { draft.warnings.add('pictures'); return }
    if (!['del','moveFrom','sectPr','sdtPr','tblPr'].includes(e.name)) for (const c of e.children) block(c, insideTable || is(e,'tbl'))
  }
  block(body)
  const noteHeadings=Object.fromEntries([...observedTitles].filter(([,title])=>title))
  if (Object.keys(noteHeadings).length) draft.bundle.project.noteHeadings=noteHeadings as NoteHeadings
  if (!draft.bundle.sections.length) throw new Error('No editable Word text or footnotes were found. Pictures and embedded items are not imported.')
  return draft.finish()
}

// Arabic fonts can expose positioned vowel marks as presentation glyphs or
// separate combining marks. A page may have legitimate isolated marks (e.g.
// a grammar lesson). Flag for comparison, never remove or reattach the text.
const arabicPresentationMarks = /[\uFC5E-\uFC63\uFCF2-\uFCF4\uFE70-\uFE7F]/u
const separateArabicMark = /(?:^|[\s\p{P}])(?=\p{Script_Extensions=Arabic})\p{M}/u

export function importPdfDraft(input: ExtractedPage[], title: string): ImportDraft {
  const draft = new Draft(title)
  draft.warnings.add('pdf-text-only')
  const nonempty = input.filter(p=>p.lines.some(l=>l.text.trim()))
  if (!nonempty.length) throw new Error('No selectable text was found. Scanned PDFs need OCR before import.')
  const review = new Map<number,PdfReviewPage>()
  for (const p of input) {
    const issues:PdfReviewPage['issues'] = []
    if (!p.lines.some(l=>l.text.trim())) issues.push('pdf-empty-pages')
    if (p.layout==='columns') issues.push('pdf-columns')
    if (p.layout==='check') issues.push('pdf-layout-check')
    if (p.lines.some(l=>l.dir==='rtl' && /\s[.,،؛:][0-9٠-٩۰-۹]+\s*$/u.test(l.text))) issues.push('pdf-bidi-check')
    if (p.lines.some(l=>/[\uFFFD\p{Co}]/u.test(l.text))) issues.push('pdf-glyph-check')
    if (p.lines.some(l=>arabicPresentationMarks.test(l.text) || separateArabicMark.test(l.text)))
      issues.push('pdf-arabic-marks-check')
    if (issues.length) {
      issues.forEach(issue=>draft.warnings.add(issue))
      review.set(p.number,{number:p.number,issues})
    }
  }
  let previousGroup = -1
  for (const {number,lines} of nonempty) {
    const group = Math.floor((number - 1) / 15)
    // Use editable groups of PDF pages. This is an extraction, not recovered typesetting.
    const first = group !== previousGroup
    previousGroup = group
    const heading = uid()
    const label = first ? title + ' · ' + number : String(number)
    const chapter = draft.push({type:'heading',attrs:{level:first ? 1 : 2,dir:first ? direction(title) : 'ltr',uid:heading},
      content:[{type:'text',text:label}]},label.length)
    const marked = review.get(number)
    if (marked) { marked.chapter = chapter; marked.heading = heading }
    for (const l of pdfParagraphs(lines)) {
      const text = clean(l.text).trim()
      if (text) draft.push({type:'paragraph',attrs:{dir:l.dir},content:[{type:'text',text}]},text.length)
    }
  }
  return {...draft.finish(input.length),...(review.size ? {review:[...review.values()]} : {})}
}
