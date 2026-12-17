import { createNoteNumberer,noteHeading,seriesLabels,seriesWordStyle,type NoteHeadings,type NoteSeries } from './note-series.ts'
import { TypedNoteBody, TypedNoteReference } from './word-note.ts'
import { firstLineDistance,validBodyIndent } from './paragraph-indent.ts'
import {
  AlignmentType as Align,
  Bookmark,
  BorderStyle,
  convertMillimetersToTwip as mm,
  Document,
  Footer,
  ExternalHyperlink,
  FootnoteReferenceRun,
  FootnoteReferenceElement,
  Run,
  FootnotePosition,
  Header,
  HeadingLevel,
  InternalHyperlink,
  ImageRun,
  ShadingType,
  PageNumber,
  SectionType,
  PageReference,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  UnderlineType,
  type ParagraphChild,
  type IRunOptions,
} from 'docx'
import type { JSONContent } from '@tiptap/core'
import { bibliographicSources, citation, digits, presets, textOf, type Book, type Note } from './book.ts'

import {
  checkBox,
  checkPicture,
  type Align as BoxAlign,
  type ByteImage,
  type Cover,
} from './project.ts'
type WordOptions = { cover?: Cover; images?: ByteImage[]; volume?: number; chapterOnly?: boolean;
  groups?: { number?: number; docs: JSONContent[] }[]; style?: CitationStyle; noteHeadings?:NoteHeadings }

import { credits, displayedQuote } from './sources.ts'
import { digitalSourceLinks, sourceLinksHeading } from './source-links.ts'
import { specialParagraph,wordParagraphStyle } from './author-styles.ts'
import { creditHeading } from './proof.ts'
import { quotationNote, quoteCitation, type CitationStyle } from './citation-format.ts'
import { checkDataBlock } from './figures.ts'
import { dividerDesign, dividerGlyph, publicationBlocks } from './divisions.ts'

const levels = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4]
const isArabic = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/
const latinSpan = /([A-Za-z][A-Za-z0-9+.,_:/@#-]*(?: +[A-Za-z0-9][A-Za-z0-9+.,_:/@#-]*)*)/g
// A real Word footnote follows its anchor through repagination. Screen sizes and print
// drivers do not agree on page breaks, so page numbers are fields, never estimates.
export function toWord(b: Book, options: WordOptions = {}) {
  const l = b.layout
  const accent = presets[l.preset].color.slice(1)
  const size = l.size * 2
  const line = Math.round(240 * l.leading * 0.78)
  const order: Note[] = []
  const footnotes: Record<number,{children:Paragraph[]}> = {}
  const typed: {id:number;paragraph:Paragraph}[] = []
  let nextMark = createNoteNumberer()
  const assets = new Map(options.images?.map((image) => [image.id, image]))
  const bookmarks = new Set<string>()
  const pageWidth = l.trim === 'A5' ? 148 : 210,
    pageHeight = l.trim === 'A5' ? 210 : 297
  const contentPixels = ((pageWidth - 2 * l.margin) * 96) / 25.4
  const font = { ascii: 'Times New Roman', hAnsi: 'Times New Roman', cs: l.font }
  function runs(text: string, half = size, props: IRunOptions = {}) {
    return text.split(/\r?\n/).flatMap((line, index) => [
      ...(index ? [new TextRun({ break: 1 })] : []),
      ...line
        .split(latinSpan)
        .filter(Boolean)
        .map(
          (s) =>
            new TextRun({
              font,
              size: half,
              sizeComplexScript: half,
              text: s,
              rightToLeft: isArabic.test(s) || undefined,
              language: { value: 'en-GB', bidirectional: 'ar-SA' },
              ...props,
            }),
        ),
    ])
  }
  function alignment(a: BoxAlign) {
    return a === 'center' ? Align.CENTER : a === 'end' ? Align.END : Align.START
  }
  function artwork(a: ByteImage, maxWidth: number, maxHeight: number, alt: string) {
    // Word pictures are packed into the OOXML; no network image relationship.
    const scale = Math.min(maxWidth / a.width, maxHeight / a.height, 1.5)
    const w = Math.max(1, Math.round(a.width * scale)),
      h = Math.max(1, Math.round(a.height * scale))
    const bytes = Buffer.from(a.data, 'base64')
    return new ImageRun({
      type: a.mime === 'image/png' ? 'png' : 'jpg',
      data: bytes,
      transformation: { width: w, height: h },
      altText: { name: 'Warraq artwork', title: alt, description: alt },
    })
  }
  function label(text: string, half: number, before: number, after: number, color = accent) {
    return new Paragraph({
      alignment: Align.CENTER,
      bidirectional: true,
      spacing: { before, after },
      children: runs(text, half, { color, bold: true, boldComplexScript: true }),
    })
  }
  function asRun(n: JSONContent, half: number, heading: boolean, quoted: boolean): ParagraphChild[] {
    if (n.type === 'footnote' || n.type === 'sourceQuote') {
      const inline = n.type === 'sourceQuote' ? checkBox(n.attrs) : undefined
      const note = inline ? quotationNote(inline, options.style) : n.attrs as Note
      order.push(note)
      const id = order.length, mark = nextMark(note)
      const text = citation(note)
      const rtl = /^\p{Script_Extensions=Arabic}$/u.test(text.match(/\p{L}/u)?.[0] || '')
      const heading = mark.series ? noteHeading(mark.series,options.noteHeadings,!rtl) : undefined
      const paragraph = new Paragraph({
        spacing: { after: 55, line: 270 },
        bidirectional: heading ? rtl : true,
        alignment: Align.START,
        children: heading
          ? [new Run({ style: 'FootnoteReference', children: [new FootnoteReferenceElement()] }),
              new TextRun({ text: '  ' + heading + ': ', style:seriesWordStyle(mark.series!),
                font, size:22, sizeComplexScript:22, rightToLeft:isArabic.test(heading), bold:true, boldComplexScript:true }),
              ...runs(text, 22)]
          : runs('  ' + text, 22),
      })
      if (heading) typed.push({id,paragraph})
      else footnotes[id] = {children:[paragraph]}
      return [
        ...(inline ? runs(displayedQuote(inline.text, inline.origin), half, { color: accent }) : []),
        heading
          ? new Run({ style:'FootnoteReference', superScript:true, children: [new TypedNoteReference(id), mark.bare] })
          : new FootnoteReferenceRun(id),
      ]
    }
    if (n.type === 'hardBreak') return [new TextRun({ break: 1 })]
    const mark = (type: string) => n.marks?.some((m) => m.type === type)
    const bold = heading || mark('bold')
    return runs(n.text || '', half, {
      bold,
      boldComplexScript: bold,
      color: heading || quoted ? accent : '252C2A',
      italics: mark('italic'),
      italicsComplexScript: mark('italic'),
      strike: mark('strike'),
      underline: mark('underline') ? { type: UnderlineType.SINGLE } : undefined,
    })
  }
  let body: (Paragraph | Table)[] = []
  const toc: Paragraph[] = []
  function visit(n: JSONContent, quoted = false, depth = 0, prefix = '', pageStart = false) {
    if (pageStart && n.type !== 'paragraph' && n.type !== 'heading') body.push(startPage())
    if (n.type === 'sceneBreak') {
      const design = dividerDesign(n.attrs?.design)
      body.push(new Paragraph({ alignment: Align.CENTER, bidirectional: true, keepLines: true,
        spacing: { before: 115, after: 140 }, indent: { left: mm(35), right: mm(35) },
        border: design === 'line' ? { bottom: { style: BorderStyle.SINGLE, color: 'A9874C', size: 5, space: 4 } } : undefined,
        children: runs(dividerGlyph[design] || ' ', 22, { color: 'A9874C' }) }))
      return
    }
    if (n.type === 'dataBlock') {
      const b = checkDataBlock(n.attrs || {})
      function cell(text: string, header = false) {
        return new TableCell({
          children: [
            new Paragraph({
              bidirectional: true,
              spacing: { before: 90, after: 90 },
              children: runs(text, Math.max(20, size - 4), { bold: header, boldComplexScript: header }),
            }),
          ],
        })
      }
      body.push(
        new Paragraph({
          bidirectional: true,
          keepNext: true,
          children: runs(b.title, size, { bold: true, boldComplexScript: true }),
        }),
      )
      body.push(
        new Table({
          visuallyRightToLeft: true,
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ cantSplit: true, tableHeader: true, children: [cell(b.label, true), cell(b.metric, true)] }),
            ...b.rows.map((r) => new TableRow({ cantSplit: true, children: [cell(r.name), cell(digits(r.value))] })),
          ],
        }),
      )
      return
    }
    if (n.type === 'quoteBox') {
      const block = checkBox(n.attrs)
      const reference = quoteCitation(block, options.style)
      // Keep one lightly shaded, RTL paragraph so a long quotation can wrap naturally.
      body.push(
        new Paragraph({
          bidirectional: true,
          alignment: alignment(block.align),
          widowControl: true,
          spacing: { before: 200, after: 200, line },
          indent: { left: 200, right: 200 },
          shading: { type: ShadingType.CLEAR, fill: block.scope === 'quote' ? 'ECF1EF' : 'F7F3E8' },
          border: { right: { style: BorderStyle.SINGLE, color: 'A9874C', size: 14, space: 8 } },
          children: [
            ...runs(displayedQuote(block.text, block.origin), size, { color: accent }),
            ...(reference
              ? [new TextRun({ break: 1 }), ...runs(reference, Math.max(20, size - 6), { color: '686252' })]
              : []),
          ],
        }),
      )
      return
    }
    if (n.type === 'picture') {
      const p = checkPicture(n.attrs)
      const image = assets.get(p.image.id)
      if (!image) throw new Error('An illustration is missing from the project export.')
      const alt = p.alt || p.caption || 'صورة'
      body.push(
        new Paragraph({
          bidirectional: true,
          alignment: alignment(p.align),
          keepNext: !!p.caption,
          spacing: { before: 160, after: 90 },
          children: [artwork(image, (contentPixels * p.width) / 100, 420, alt)],
        }),
      )
      if (p.caption)
        body.push(
          new Paragraph({
            bidirectional: true,
            alignment: alignment(p.align),
            spacing: { after: 160 },
            children: runs(p.caption, Math.max(20, size - 6), { color: '5A635E' }),
          }),
        )
      return
    }
    if (['bulletList', 'orderedList'].includes(n.type!)) {
      n.content?.forEach((item, i) =>
        visit(
          item,
          quoted,
          depth + 1,
          n.type === 'bulletList' ? '•  ' : digits((n.attrs?.start ?? 1) + i) + '.  ',
        ),
      )
      return
    }
    if (!['paragraph', 'heading'].includes(n.type!)) {
      n.content?.forEach((child, i) =>
        visit(child, quoted || n.type === 'blockquote', depth, !i ? prefix : ''),
      )
      return
    }
    const level: number = n.type === 'heading' ? n.attrs!.level : 0
    const special=level?undefined:specialParagraph(n.attrs?.authorStyle)
    const half=size+(level?Math.max(0,4-level)*4:special==='subtitle'?3:0)
    const rtl = n.attrs?.dir !== 'ltr'
    let children: ParagraphChild[] = [
      ...runs(prefix, half),
      ...(n.content || []).flatMap((part) => asRun(part, half, !!level, quoted)),
    ]
    if (level) {
      const base = String(n.attrs!.uid || 'chapter')
      let id = base
      while (bookmarks.has(id)) id = base + '_' + bookmarks.size + '_' + toc.length + '_' + id.length
      bookmarks.add(id)
      children = [new Bookmark({ id, children })]
      if (level <= (l.tocDepth ?? 3))
        toc.push(
          new Paragraph({
            bidirectional: true,
            alignment: Align.START,
            indent: { right: (level - 1) * 280 },
            spacing: { after: 44, line: 263 },
            children: [
              new InternalHyperlink({
                anchor: id,
                children: runs(textOf(n) || 'عنوان بلا نص', 27, {
                  bold: level === 1,
                  boldComplexScript: level === 1,
                  color: level === 1 ? accent : '35443F',
                }),
              }),
              ...runs('   ·   ', 22, { color: '95835D' }),
              new PageReference(id, { hyperlink: true }),
            ],
          }),
        )
    }
    body.push(
      new Paragraph({
        heading: level ? levels[level - 1] : undefined,
        ...(special?{style:wordParagraphStyle[special]}:{}),
        keepNext: !!level||special==='subtitle',
        widowControl: true,
        bidirectional: rtl,
        alignment: quoted ? Align.CENTER : Align.START,
        indent: { ...(n.type === 'paragraph' && !depth && !quoted && validBodyIndent(n.attrs?.bodyIndent)
          ? {start:n.attrs.bodyIndent} : {right:depth * 310 + (quoted ? 200 : 0),left:quoted ? 200 : 0}),
          ...(n.type === 'paragraph' && n.attrs?.firstLine === true ? {firstLine:firstLineDistance(n.attrs?.firstLineDistance)} : {}) },
        spacing: { line: level ? 300 : line, before: level ? 170 : 40, after: level ? 120 : 105 },
        pageBreakBefore: pageStart || (level === 1 && body.length > 0),
        border: quoted||special==='pull-quote'
          ? { right: { style: BorderStyle.SINGLE, color: 'B08B51', size: 12, space: 9 } }
          : undefined,
        children,
      }),
    )
  }

  function startPage() {
    return new Paragraph({ pageBreakBefore: true, keepNext: true,
      spacing: { before: 0, after: 0, line: 32 }, children: [new TextRun({ text: '', size: 2 })] })
  }
  const chapters = options.groups?.length ? options.groups : [{ number: options.volume, docs: [b.document] }]
  const groupBodies = chapters.map((g) => {
    body = []
    if (g.number && l.toc)
      toc.push(
        new Paragraph({
          bidirectional: true,
          spacing: { before: 195, after: 100 },
          children: [
            new InternalHyperlink({ anchor: 'volume_' + g.number, children: runs('المجلد ' + digits(g.number), 26, {
              bold: true, boldComplexScript: true, color: accent,
            }) }),
            ...runs('   ·   ', 20),
            new PageReference('volume_' + g.number, { hyperlink: true }),
          ],
        }),
      )
    for (const doc of g.docs) {
      nextMark = createNoteNumberer()
      for (const { node, newPage } of publicationBlocks(doc)) visit(node, false, 0, '', newPage)
    }
    return { ...g, body }
  })
  function volumeLabel(number: number) {
    return new Paragraph({
      alignment: Align.CENTER, bidirectional: true, spacing: { before: 200, after: 110 }, keepNext: !l.cover,
      children: [new Bookmark({ id: 'volume_' + number, children: runs('المجلد ' + digits(number), 26, {
        color: accent, bold: true, boldComplexScript: true,
      }) })],
    })
  }
  function coverPages(number?: number): Paragraph[] {
    if (!l.cover) return []
    const pages: Paragraph[] = []
    const style = options.cover
    const image = style?.image ? assets.get(style.image.id) : undefined
    if (style?.image && !image) throw new Error('The imported cover image is missing.')
    if (image) {
      pages.push(
        new Paragraph({
          alignment: Align.CENTER, spacing: { before: 100, after: 170 },
          children: [artwork(image, contentPixels, Math.min(620, ((pageHeight - 2 * l.margin - 35) * 96) / 25.4), b.title)],
        }),
      )
    } else {
      const mark = style?.template === 'simple' ? '◇' : style?.template === 'study' ? '┃' : '◆'
      const coverInk = style?.color.slice(1) ?? accent
      pages.push(
        label(mark, 29, mm(l.trim === 'A5' ? 22 : 40), 275, 'A9844D'),
        label(b.title, b.title.length > 75 ? 37 : 54, 55, 215, coverInk),
      )
      if (b.subtitle) pages.push(label(b.subtitle, 30, 30, 270, '39514F'))
      if (b.author) pages.push(label(b.author, 27, 270, 120, coverInk))
    }
    if (number) pages.push(volumeLabel(number))
    return pages
  }
  const bib = bibliographicSources(order)
  const closing: Paragraph[] = []
  if (l.bibliography && bib.length) {
    closing.push(
      new Paragraph({
        pageBreakBefore: true, bidirectional: true, keepNext: true, spacing: { after: 240 },
        children: runs('المصادر والمراجع', 42, { color: accent, bold: true, boldComplexScript: true }),
      }),
    )
    for (const n of bib)
      closing.push(new Paragraph({ bidirectional: true, spacing: { after: 125 }, children: runs(citation(n, true), 28) }))
  }
  const notices = credits(groupBodies.flatMap((g) => g.docs))
  if (notices.length) {
    closing.push(new Paragraph({ pageBreakBefore: true, bidirectional: true, keepNext: true,
      children: runs(creditHeading, 37, { color: accent, bold: true, boldComplexScript: true }) }))
    for (const notice of notices) {
      const isQuran = notice.startsWith('Tanzil')
      const url = isQuran ? 'https://tanzil.net/' : 'https://github.com/samt-qa/open-hadith-data'
      closing.push(
        new Paragraph({
          spacing: { before: 250, after: 125 },
          children: [
            ...runs(notice, 18),
            new TextRun({ break: 1 }),
            new ExternalHyperlink({ link: url, children: [new TextRun({ text: url, style: 'Hyperlink' })] }),
          ],
        }),
      )
    }
  }
  const links = digitalSourceLinks(groupBodies.flatMap(g=>g.docs))
  if (links.length) {
    closing.push(new Paragraph({ pageBreakBefore:true, bidirectional:true, keepNext:true,
      children:runs(sourceLinksHeading,37,{color:accent,bold:true,boldComplexScript:true}) }))
    for (const link of links) closing.push(new Paragraph({ bidirectional:true, spacing:{ after:110 },
      children:[...runs(link.reference,23),new TextRun({break:1}),
        new ExternalHyperlink({link:link.url,children:[new TextRun({text:link.url,style:'Hyperlink'})]})] }))
  }
  const showToc = l.toc && toc.length > 0
  const headers = l.running ? {
    default: new Header({ children: [new Paragraph({
      bidirectional: true,
      alignment: Align.CENTER,
      border: { bottom: { style: BorderStyle.SINGLE, color: 'D2C5AC', size: 5, space: 3 } },
      children: runs(b.header || b.title, 21, { color: accent }),
    })] }),
  } : undefined
  const footers = { default: new Footer({ children: [new Paragraph({
    alignment: Align.CENTER,
    bidirectional: !!b.footer,
    children: [...(b.footer ? runs(b.footer+' · ',21,{color:'51635C'}) : []),
      new TextRun({ children: [PageNumber.CURRENT], size: 21, color: '51635C' })],
  })] }) }
  const width = l.trim === 'A5' ? 148 : 210, height = l.trim === 'A5' ? 210 : 297
  const result = new Document({
    footnotes,
    title: b.title,
    creator: b.author || 'ورّاق',
    description: b.subtitle,
    features: { updateFields: true },
    styles: { default: { document: { run: { font, size, sizeComplexScript: size } } },
      paragraphStyles:[
        {id:wordParagraphStyle.subtitle,name:'Warraq Subtitle',basedOn:'Normal',next:'Normal',quickFormat:true,run:{color:'636D66',italics:true}},
        {id:wordParagraphStyle['pull-quote'],name:'Warraq Pull Quote',basedOn:'Normal',next:'Normal',quickFormat:true,run:{color:'375D51'}},
      ],
      ...(typed.length ? { characterStyles:(Object.keys(seriesLabels) as NoteSeries[]).map(series=>({
        id:seriesWordStyle(series),name:'Warraq footnote heading: '+seriesLabels[series].en,
      })) } : {}),
    },
    sections: groupBodies.map((g, i) => {
      const pages: (Paragraph | Table)[] = coverPages(g.number)
      if (pages.length) pages.push(startPage())
      if (!l.cover && g.number) pages.push(volumeLabel(g.number))
      pages.push(...g.body)
      if (i === groupBodies.length - 1) {
        pages.push(...closing)
        if (showToc) pages.push(new Paragraph({ pageBreakBefore: true, bidirectional: true, keepNext: true, spacing: { after: 240 },
          children: runs('فهرس المحتويات', 41, { color: accent, bold: true, boldComplexScript: true }) }), ...toc)
      }
      return { properties: { type: SectionType.NEXT_PAGE, titlePage: l.cover, footnoteProperties: {position:FootnotePosition.PAGE_BOTTOM}, page: {
          size: { width: mm(width), height: mm(height) },
          margin: { left: mm(l.margin), right: mm(l.margin), top: mm(l.margin), bottom: mm(l.margin), header: mm(9), footer: mm(9) },
        } }, headers, footers, children: pages }
    }),
  })
  for (const {id,paragraph} of typed) result.FootNotes.View.addChildElement(new TypedNoteBody(id,paragraph))
  return result
}
