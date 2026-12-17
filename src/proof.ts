import { specialParagraph } from './author-styles.ts'
import { createNoteNumberer, noteHeading, type SeriesMarker } from './note-series.ts'
import { validFirstLine, validBodyIndent } from './paragraph-indent.ts'
import { bibliographicSources, citation, digits, escape as e, presets, safeId, type Note } from './book.ts'
import { bars, checkDataBlock } from './figures.ts'
import { checkBox, checkPicture, volumes, type ChapterIndex, type Project, type Raster, type Section } from './project.ts'
import { hadithKind, credits, displayedQuote } from './sources.ts'
import { quotationNote, quoteCitation, type CitationStyle } from './citation-format.ts'
import { contentsDepth } from './contents.ts'
import { dividerDesign, dividerGlyph, publicationBlocks } from './divisions.ts'
import { digitalSourceLinks, sourceLinksHeading } from './source-links.ts'
import type { JSONContent } from '@tiptap/core'

export type OutputScope =
  | { kind: 'book' }
  | { kind: 'volume'; volume: number }
  | { kind: 'chapter'; chapter: string }
export type OutputGroup = { number?: number; chapters: ChapterIndex[] }
export const wholeBook: OutputScope = { kind: 'book' }
export function outputPlan(b: Project, scope: unknown = wholeBook): OutputGroup[] {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope) || !('kind' in scope))
    throw new Error('Invalid export scope.')
  const groups = volumes(b)
  const all = groups.map((g) => ({ number: groups.length > 1 ? g.number : undefined, chapters: g.chapters }))
  if (scope.kind === 'book') return all
  if (scope.kind === 'volume' && 'volume' in scope) {
    const matching = all.find((g) => g.number === scope.volume)
    if (matching && typeof scope.volume === 'number') return [matching]
  }
  if (scope.kind === 'chapter' && 'chapter' in scope && safeId(scope.chapter)) {
    const chapter = scope.chapter
    const matching = all.find((g) => g.chapters.some((c) => c.id === chapter))
    if (matching) return [{ ...matching, chapters: matching.chapters.filter((c) => c.id === chapter) }]
  }
  throw new Error('No chapters in the selected export scope.')
}
export const chapterAnchor = (id: string) => 'chapter-' + id
export const volumeAnchor = (n: number) => 'volume-' + n
export const proofImageAttribute = (r: Raster) => 'data-raster="' + e(JSON.stringify(r)) + '"'
type ImageAttribute = (r: Raster) => string
export const outputLimits = { storedBytes: 80 * 1024 * 1024, htmlBytes: 110 * 1024 * 1024 }
const sourceMark = (kind?: string) => kind === 'tanzil' || hadithKind(kind) ? kind : ''
export const copyCreditKinds = (kinds: string[]) => credits(kinds.flatMap((kind) =>
  sourceMark(kind) ? [{ type: 'quoteBox', attrs: { origin: { kind } } }] : [],
))
export const creditHeading = 'إقرار بمصادر النصوص'
export const noticesLabel = 'Source acknowledgements'
export function acknowledgmentHTML(notices: string[], interactive = false, english = false) {
  if (!notices.length) return ''
  return `<section class="proof-ack" id="source-acknowledgements">
    <h2>${english ? noticesLabel : creditHeading}</h2>
    ${notices.map((n) => {
      const q = n.startsWith('Tanzil')
      const url = q ? 'https://tanzil.net/' : 'https://github.com/samt-qa/open-hadith-data'
      return `<p dir="ltr" lang="en">${e(n)}<br><a href="${url}"${interactive ? ' data-credit-link="' + (q ? 'tanzil' : 'samt') + '"' : ''}>${url}</a></p>`
    }).join('')}
  </section>`
}
export function typography(b: Project) {
  const l = b.layout, height = l.trim === 'A4' ? 297 : 210
  return { '--type': '"' + l.font + '"', '--ink': presets[l.preset].color, '--size': l.size + 'pt',
    '--leading': String(l.leading), '--gutter': l.margin / (l.trim === 'A4' ? 210 : 148) * 100 + '%',
    '--page-width': l.trim === 'A4' ? '850px' : '720px', '--trim-height': height + 'mm',
    '--proof-sheet-height': height - 2*l.margin + 'mm', '--proof-sheet-width': (l.trim==='A4'?210:148)-2*l.margin+'mm' }
}
export function runningTitle(b: Project) {
  return b.layout.running
    ? `<span>${e(b.header || b.title)}</span><em></em><b>◆</b><em></em><span>${e(b.author)}</span>`
    : ''
}
export function proofCover(b: Project, number: number | undefined, image: ImageAttribute, anchor = '') {
  const c = b.cover
  const volume = number ? '<p class="paper-volume">المجلد ' + digits(number) + '</p>' : ''
  return `<section ${anchor ? 'id="' + anchor + '"' : ''} class="paper-cover proof-sheet" dir="rtl"
    style="--cover-ink:${e(c.color)}" aria-label="${e(b.title)}">
    <div class="paper-cover-art ${c.template}${c.image ? ' imported' : ''}">
      ${c.image ? `<img ${image(c.image)} width="${c.image.width}" height="${c.image.height}" alt="${e(b.title)}">` :
      `<div class="paper-cover-frame"><span class="paper-mark" aria-hidden="true">${c.template === 'study' ? '┃' : c.template === 'simple' ? '◇' : '◆'}</span>
        <p class="paper-title${b.title.length > 75 ? ' compact' : ''}" dir="auto">${e(b.title)}</p>
        ${b.subtitle ? `<p class="paper-subtitle" dir="auto">${e(b.subtitle)}</p>` : ''}
        ${b.author ? `<p class="paper-byline" dir="auto">${e(b.author)}</p>` : ''}</div>`}
      ${volume}
    </div></section>`
}

export function renderChapter(
  p: Project,
  chapter: Section,
  opts: { style?: CitationStyle; image?: ImageAttribute; english?: boolean; paginated?: boolean } = {},
) {
  const id = chapter.id
  const notes: Note[] = []
  const markers:SeriesMarker[]=[]
  const nextMark=createNoteNumberer()
  const heads: { id: string; title: string; level: number; uid: string }[] = []
  const labels = opts.english
    ? { notes: 'Chapter notes', sources: 'References', note: 'Note', back: 'Back to text' }
    : { notes: 'حواشي الفصل', sources: 'المراجع', note: 'الحاشية', back: 'العودة إلى النص' }
  const image = opts.image ?? proofImageAttribute
  const nodes = (n: JSONContent) => n.content?.map(render).join('') || ''
  function render(n: JSONContent): string {
    const attr = n.attrs ?? {}
    switch (n.type) {
      case 'text': {
        let s = e(n.text)
        for (const mark of n.marks || []) {
          const tag = { bold: 'strong', italic: 'em', underline: 'u', strike: 's' }[mark.type]
          if (tag) s = '<' + tag + '>' + s + '</' + tag + '>'
        }
        return s
      }
      case 'hardBreak': return '<br>'
      case 'pageBreak': return '<div class="flow-page-break" role="separator" aria-label="' + (opts.english ? 'Page break' : 'فاصل صفحات') + '"></div>'
      case 'sceneBreak': {
        const design = dividerDesign(attr.design)
        return '<div class="scene-divider" data-warraq-scene-break="' + design + '" role="separator"><span aria-hidden="true">' + dividerGlyph[design] + '</span></div>'
      }
      case 'sourceQuote':
      case 'footnote': {
        const quote = n.type === 'sourceQuote' ? checkBox(attr) : undefined
        const note = quote ? quotationNote(quote, opts.style) : attr as Note
        const mark = sourceMark(quote?.origin?.kind)
        notes.push(note)
        const marker=nextMark(note)
        markers.push(marker)
        const i=notes.length, ref=id+'-n'+i
        return (quote ? `<bdi class="source-quote-inline" dir="${quote.origin?.kind === 'personal' ? 'auto' : 'rtl'}"${mark ? ' data-source-copy="' + mark + '"' : ''}>${e(displayedQuote(quote.text, quote.origin)).replaceAll('\n', '<br>')}</bdi>` : '') +
          `<a class="paper-call" dir="ltr" href="#note-${ref}" id="call-${ref}"${marker.series&&opts.paginated?' data-page-note="note-'+ref+'"':''}
          title="${e(citation(note))}" aria-label="${labels.note} ${e(marker.bare)}">${e(marker.label)}</a>`
      }
      case 'paragraph': {
        const layout = [
          attr.firstLine === true && validFirstLine(attr.firstLineDistance) ? 'text-indent:' + attr.firstLineDistance / 20 + 'pt' : '',
          validBodyIndent(attr.bodyIndent) ? 'margin-inline-start:' + attr.bodyIndent / 20 + 'pt' : '',
        ].filter(Boolean).join(';')
        return `<p${specialParagraph(attr.authorStyle)?' data-author-style="'+attr.authorStyle+'"':''}${attr.dir === 'ltr' || attr.dir === 'rtl' || attr.dir === 'auto' ? ' dir="' + attr.dir + '"' : ''}${attr.firstLine === true ? ' data-first-line="true"' : ''}${layout ? ' style="'+layout+'"' : ''}>${nodes(n) || '<br>'}</p>`
      }
      case 'heading': {
        const level = typeof attr.level === 'number' && attr.level >= 1 && attr.level <= 4 ? attr.level : 2
        const uid = safeId(attr.uid) ? attr.uid : ''
        const target = id + '-h' + heads.length
        const title = n.content?.map((m) => m.text ?? '').join('').trim() ?? ''
        heads.push({ id: target, title, level, uid })
        return `<h${level} id="${target}"${uid ? ' data-hid="' + uid + '"' : ''}${attr.dir === 'ltr' ? ' dir="ltr"' : ''}>${nodes(n)}</h${level}>`
      }
      case 'blockquote': return '<blockquote>' + nodes(n) + '</blockquote>'
      case 'bulletList': return '<ul>' + nodes(n) + '</ul>'
      case 'orderedList': return '<ol start="' + (Number.isInteger(attr.start) ? attr.start : 1) + '">' + nodes(n) + '</ol>'
      case 'listItem': return '<li>' + nodes(n) + '</li>'
      case 'quoteBox': {
        const b = checkBox(attr), mark = sourceMark(b.origin?.kind)
        const ref = quoteCitation(b, opts.style)
        return `<figure class="inserted quote-box paper-quote ${b.scope === 'quote' ? 'quote' : 'quran'}" data-align="${b.align}"${mark ? ' data-source-copy="' + mark + '"' : ''}>
          <div class="quoted-text" dir="auto">${e(displayedQuote(b.text, b.origin))}</div>
          ${ref ? '<figcaption dir="auto">' + e(ref) + '</figcaption>' : ''}</figure>`
      }
      case 'picture': {
        const b = checkPicture(attr)
        return `<figure class="inserted picture paper-picture" data-align="${b.align}" style="--art-width:${b.width}%">
          <img ${image(b.image)} alt="${e(b.alt || b.caption)}" width="${b.image.width}" height="${b.image.height}">
          ${b.caption ? '<figcaption dir="auto">' + e(b.caption) + '</figcaption>' : ''}</figure>`
      }
      case 'dataBlock': {
        const b = checkDataBlock(attr)
        const content = b.mode === 'bars'
          ? '<ul class="paper-bars" aria-label="' + e(b.metric) + '">' + bars(b).map((v) =>
            `<li><bdi>${e(v.name)}</bdi><span class="bar-track"><span class="bar-fill" style="width:${v.fill}%"></span></span><bdi>${digits(v.value)}</bdi></li>`
          ).join('') + '</ul>'
          : `<table class="paper-table"><colgroup><col class="paper-label-column"><col class="paper-value-column"></colgroup><thead><tr><th scope="col">${e(b.label)}</th><th scope="col">${e(b.metric)}</th></tr></thead>
            <tbody>${b.rows.map((v) => `<tr><td><bdi>${e(v.name)}</bdi></td><td>${digits(v.value)}</td></tr>`).join('')}</tbody></table>`
        return `<figure class="inserted paper-data paper-${b.mode === 'table' ? 'data-table' : 'data-bars'}"><figcaption>${e(b.title)}</figcaption>${content}</figure>`
      }
      default: return nodes(n)
    }
  }
  const body = opts.paginated
    ? publicationBlocks(chapter.doc).map(({ node, newPage }) => {
      const html = render(node)
      return newPage ? '<div class="manual-page-start">' + html + '</div>' : html
    }).join('')
    : nodes(chapter.doc)
  const bibliography = p.layout.bibliography ? bibliographicSources(notes) : []
  const rows=notes.map((note,i)=>{
    const marker=markers[i], ref=id+'-n'+(i+1)
    const heading=marker.series ? noteHeading(marker.series,p.noteHeadings,opts.english) : ''
    const attrs=marker.series ? ` data-series="${marker.series}" data-series-title="${e(heading)}"` : ''
    return {marker,heading,html:`<p id="note-${ref}"${attrs}><a dir="ltr" href="#call-${ref}" title="${labels.back}">${e(marker.label)}</a> ${e(citation(note))}</p>`}
  })
  const ordinary=rows.filter(row=>!row.marker.series), typed=rows.filter(row=>row.marker.series)
  const grouped=opts.paginated
    ? `<template class="page-note-templates">${typed.map(row=>row.html).join('')}</template>`
    : (['explanation','translator','reference'] as const).map(series=>{
        const records=typed.filter(row=>row.marker.series===series)
        return records.length ? `<section class="paper-notes" dir="rtl"><h2 dir="auto">${e(records[0].heading)}</h2>${records.map(row=>row.html).join('')}</section>` : ''
      }).join('')
  return {
    heads, marks: credits([chapter.doc]),
    html: `${!opts.paginated ? '<div class="running paper-running">'+runningTitle(p)+'</div>' : ''}
      <div class="proof-body" dir="rtl">${body}</div>
      ${ordinary.length ? `<section class="paper-notes" dir="rtl"><h2>${labels.notes}</h2>${ordinary.map(row=>row.html).join('')}</section>` : ''}
      ${typed.length ? grouped : ''}
      ${bibliography.length ? `<section class="paper-notes"><h2>${labels.sources}</h2>
        ${bibliography.map((n) => '<p>' + e(citation(n, true)) + '</p>').join('')}</section>` : ''}`,
  }

}

export function printHTML(
  p: Project,
  groups: OutputGroup[],
  sections: Section[],
  image: ImageAttribute,
  style: CitationStyle,
  stylesheet: string,
) {
  let count = 0
  let bytes = 0
  const budget = (s: string) => {
    bytes += Buffer.byteLength(s)
    if (bytes > outputLimits.htmlBytes) throw new Error('Export size limit. Choose individual volumes explicitly.')
    return s
  }
  const sectionsById = new Map(sections.map((s) => [s.id, s]))
  if (sectionsById.size !== groups.reduce((total, g) => total + g.chapters.length, 0)) throw new Error('Incomplete book snapshot.')
  const notice = credits(sections.map((s) => s.doc))
  const contents: string[] = []
  const tocLink = (target: string, name: string) =>
    `<a href="#${e(target)}" data-proof-toc-target="${e(target)}"><bdi class="toc-label">${e(name)}</bdi><span class="toc-leader" aria-hidden="true"></span><bdi class="toc-folio" dir="ltr"></bdi></a>`
  const pieces = groups.map((g) => {
    let body = ''
    if (g.number) contents.push(`<h2>${tocLink(volumeAnchor(g.number), 'المجلد ' + digits(g.number))}</h2>`)
    if (p.layout.cover) body += budget(proofCover(p, g.number, image, g.number ? volumeAnchor(g.number) : ''))
    for (let i = 0; i < g.chapters.length; i++) {
      const c = g.chapters[i], s = sectionsById.get(c.id)
      if (!s) throw new Error('Incomplete book snapshot.')
      const target = chapterAnchor(c.id)
      const { html, heads } = renderChapter(p, s, { style, image, paginated: true })
      const entries = [`<p class="toc-chapter">${tocLink(target, c.title)}</p>`]
      let first = true
      for (const h of heads) {
        if (first && h.level === 1 && h.title === c.title) { first = false; continue }
        if (h.title && h.level <= contentsDepth(p.layout.tocDepth))
          entries.push(`<p class="toc-child toc-depth-${h.level}">${tocLink(h.id, h.title)}</p>`)
      }
      contents.push(`<div class="toc-chunk${entries.length <= 8 ? ' short' : ''}">${entries.join('')}</div>`)
      const blankHeading = !heads.some((h) => h.level === 1 && h.title === c.title)
      body += budget(`<article class="print-chapter proof-sheet" id="${target}" data-chapter="${++count}">
        ${!p.layout.cover && i === 0 && g.number ? `<p class="paper-volume-heading" id="${volumeAnchor(g.number)}">المجلد ${digits(g.number)}</p>` : ''}
        ${blankHeading ? `<h1>${e(c.title)}</h1>` : ''}${html}</article>`)
    }
    return body
  })
  if (!count) throw new Error('Nothing to export.')
  const main = Object.entries(typography(p)).map(([k, v]) => k + ':' + v).join(';')
  // CSS escapes keep an author-entered header/footer literal in this stylesheet.
  const cssText=(value:string)=>'"'+Array.from(value,c=>String.fromCharCode(92)+c.codePointAt(0)!.toString(16)+' ').join('')+'"'
  const header=p.layout.running?'@top-center{content:'+cssText(p.header||p.title)+';font:10pt Amiri,serif;color:#45554e;direction:rtl}':''
  const footer=p.footer?cssText(p.footer+' · ')+' ':''
  const page = `@page{size:${p.layout.trim};margin:${p.layout.margin}mm;
    ${header}
    @bottom-center{content:${footer}counter(page);font:9pt Amiri,serif;color:#45554e;direction:rtl}}
    @page cover{margin:0; @top-center{content:none} @bottom-center{content:none}}`
  const toc = p.layout.toc ? budget('<nav class="print-toc" aria-label="فهرس المحتويات" id="book-contents"><h1>فهرس المحتويات</h1>' + contents.join('') + '</nav>') : ''
  const links = digitalSourceLinks(sections.map(s=>s.doc))
  const readBack = links.length ? budget(`<section class="paper-notes paper-source-links" aria-label="${sourceLinksHeading}">
    <h2>${sourceLinksHeading}</h2>${links.map(link=>`<p><span dir="auto">${e(link.reference)}</span><br>
      <a dir="ltr" href="${e(link.url)}">${e(link.url)}</a></p>`).join('')}</section>`) : ''
  const rendered = pieces.join('') + budget(acknowledgmentHTML(notice)) + readBack + toc
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
    <title>${e(p.title)}</title><style>${stylesheet}\n${page}</style></head>
    <body><main class="manuscript-proof print-proof" style='${e(main)}'>${rendered}</main></body></html>`
}
