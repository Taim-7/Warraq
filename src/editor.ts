import { createNoteNumberer, seriesLabels } from './note-series.ts'
import { specialParagraph } from './author-styles.ts'
import { validFirstLine, validBodyIndent, shiftBodyIndent } from './paragraph-indent.ts'
import { Editor, Extension, Node, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { checkBox, checkPicture } from './project.ts'
import { displayedQuote, excerptLabel, hadithOrigin } from './sources.ts'
import { bars, checkDataBlock } from './figures.ts'
import { PageBreak, SceneBreak } from './editor-divisions.ts'
import { t } from './locale.ts'
import { citationPreference } from './publication-preferences.ts'
import { quotationNote, quoteCitation } from './citation-format.ts'
import { copyFromEditor, stripCopiedNotice } from './source-clipboard.ts'
import { Plugin } from '@tiptap/pm/state'
import { citation, digits, emptyNote, parseNote, safeId, uid, type Note } from './book.ts'

export type OutlineEntry = { position: number; level: number; title: string; uid: string }
export type NoteEntry = { position: number; note: Note; immutable?: boolean }
export function inspect(editor: Editor) {
  const outline: OutlineEntry[] = []
  const notes: NoteEntry[] = []
  const quotes: { id: string; scope: string; ref: string; excerpt: string }[] = []
  let words = 0
  editor.state.doc.descendants((n, position) => {
    if (n.isTextblock) words += (n.textContent.match(/[\p{L}\p{N}\p{M}]+/gu) || []).length
    if (n.type.name === 'heading')
      outline.push({
        position,
        level: n.attrs.level,
        uid: n.attrs.uid,
        title: n.textContent.trim() || t('عنوان بلا نص','Untitled heading'),
      })
    if (n.type.name === 'quoteBox' || n.type.name === 'sourceQuote') {
      const box = checkBox(n.attrs)
      words += (box.text.match(/[\p{L}\p{N}\p{M}]+/gu) || []).length
      if (n.type.name === 'sourceQuote') notes.push({ position, note: quotationNote(box, citationPreference()), immutable: true })
      quotes.push({ id: box.id, scope: box.scope, ref: quoteCitation(box, citationPreference()), excerpt: box.text.slice(0, 110) })
    }
    if (n.type.name === 'footnote') notes.push({ position, note: parseNote(n.attrs) })
  })
  return { outline, notes, words, quotes }
}
const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () =>
    Object.fromEntries(
      Object.entries({ ...emptyNote, n: 0, series: null, anchorId: null, noteMark: null }).map(([key, value]) => [
        key,
        { default: value, rendered: false, parseHTML: () => null },
      ]),
    ),
  parseHTML() {
    return [
      {
        tag: 'sup[data-warraq-note]',
        getAttrs: (node) => {
          try {
            const attrs = JSON.parse((node as Element).getAttribute('data-warraq-note')!)
            // Rich paste creates a new location even when pasted before the
            // same existing note. Never reuse its internal identity from HTML.
            if (attrs && typeof attrs === 'object') delete attrs.anchorId
            return parseNote(attrs)
          } catch {
            return false
          }
        },
      },
    ]
  },
  renderHTML({ node }) {
    const n = parseNote(node.attrs)
    const label = n.series && seriesLabels[n.series]
    return [
      'sup',
      {
        class: 'call',
        'data-warraq-note': JSON.stringify(n),
        'data-index': node.attrs.n,
        ...(n.anchorId ? {'data-note-anchor': n.anchorId} : {}),
        'aria-label': `${label ? t(label.ar,label.en) : t('حاشية','Footnote')} ${node.attrs.noteMark || digits(node.attrs.n)}: ${citation(n)}`,
        title: citation(n),
        contenteditable: 'false',
        role: 'button',
        tabindex: '0',
        dir: 'ltr',
      },
      node.attrs.noteMark || `[${digits(node.attrs.n)}]`,
    ]
  },
  renderText({ node }) {
    return node.attrs.noteMark || `[${digits(node.attrs.n)}]`
  },
})

// Keep scholarly content structural even though a box is edited in a small form.
function blockAttrs(values: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      { default: value, rendered: false, parseHTML: () => null },
    ]),
  )
}
const QuoteBox = Node.create({
  name: 'quoteBox',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () =>
    blockAttrs({ id: null, text: '', source: '', locator: '', align: 'center', scope: 'ayah', origin: null }),
  parseHTML() {
    return [
      {
        tag: 'figure[data-warraq-box]',
        getAttrs: (node) => {
          try {
            return checkBox(JSON.parse((node as Element).getAttribute('data-warraq-box')!))
          } catch {
            return false
          }
        },
      },
    ]
  },
  renderHTML({ node }) {
    const b = checkBox(node.attrs)
    const ref = quoteCitation(b, citationPreference())
    const name = excerptLabel(b.origin) || (hadithOrigin(b.origin) ? 'حديث' : b.scope === 'quote' ? 'اقتباس' : b.scope === 'ayah' ? 'آية' : 'سورة')
    return [
      'figure',
      {
        class: 'inserted quote-box ' + (b.scope === 'quote' ? 'quote' : 'quran'),
        'data-block': b.id,
        'data-align': b.align,
        'data-warraq-box': JSON.stringify(b),
        'aria-label': ref ? name + ': ' + ref : name,
        role: 'button',
        tabindex: '0',
        contenteditable: 'false',
      },
      ['span', { class: 'block-label' }, (b.scope === 'quote' ? '❝ · ' : '❖ · ') + name],
      ['div', { class: 'quoted-text', dir: 'auto' }, displayedQuote(b.text, b.origin)],
      ...(ref ? [['figcaption', {}, ref]] : []),
    ]
  },
  renderText({ node }) {
    const b = checkBox(node.attrs)
    return [displayedQuote(b.text, b.origin), quoteCitation(b, citationPreference())].filter(Boolean).join('\n')
  },
})
const SourceQuote = Node.create({
  name: 'sourceQuote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => blockAttrs({ id: null, text: '', source: '', locator: '', align: 'start', scope: 'quote', origin: null, n: 0, noteMark: null }),
  parseHTML() {
    return [{
      tag: 'span[data-warraq-source-quote]',
      getAttrs: (node) => {
        try {
          const box = checkBox(JSON.parse((node as Element).getAttribute('data-warraq-source-quote')!))
          return box.origin ? box : false
        } catch { return false }
      },
    }]
  },
  renderHTML({ node }) {
    const b = checkBox(node.attrs)
    const ref = quoteCitation(b, citationPreference())
    const text = displayedQuote(b.text, b.origin).split('\n')
    const spans = text.flatMap((line, i) => (i ? [['br'], line] : [line]))
    return ['span', { 'data-warraq-source-quote': JSON.stringify(b), 'data-block': b.id, class: 'source-quote-inline',
      role: 'button', tabindex: '0', 'aria-label': ref, contenteditable: 'false' },
      ['bdi', { dir: b.origin?.kind === 'personal' ? 'auto' : 'rtl' }, ...spans], ['sup', { class: 'call', 'data-index': node.attrs.n, title: ref, dir: 'ltr' }, node.attrs.noteMark || `[${digits(node.attrs.n)}]`]]
  },
  renderText({ node }) {
    const b = checkBox(node.attrs)
    return displayedQuote(b.text, b.origin) + ' [' + quoteCitation(b, citationPreference()) + ']'
  },
})
const PictureBlock = Node.create({
  name: 'picture',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () =>
    blockAttrs({ id: null, image: null, caption: '', alt: '', align: 'center', width: 70 }),
  parseHTML() {
    return [
      {
        tag: 'figure[data-warraq-picture]',
        getAttrs: (node) => {
          try {
            return checkPicture(JSON.parse((node as Element).getAttribute('data-warraq-picture')!))
          } catch {
            return false
          }
        },
      },
    ]
  },
  renderHTML({ node }) {
    const p = checkPicture(node.attrs)
    return [
      'figure',
      {
        class: 'inserted picture',
        'data-block': p.id,
        'data-align': p.align,
        'data-warraq-picture': JSON.stringify(p),
        'data-width': p.width,
        role: 'button',
        tabindex: '0',
        'aria-label': p.alt || p.caption || 'صورة',
        contenteditable: 'false',
      },
      [
        'img',
        { 'data-raster': JSON.stringify(p.image), alt: p.alt, width: p.image.width, height: p.image.height },
      ],
      ...(p.caption ? [['figcaption', {}, p.caption]] : []),
    ]
  },
  renderText({ node }) {
    return node.attrs.caption || node.attrs.alt || ''
  },
})

const DataFigure = Node.create({
  name: 'dataBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => blockAttrs({ id: null, title: '', mode: 'table', label: '', metric: '', rows: null }),
  parseHTML() {
    return [
      {
        tag: 'figure[data-warraq-data]',
        getAttrs: (node) => {
          try {
            return checkDataBlock(JSON.parse((node as Element).getAttribute('data-warraq-data')!))
          } catch {
            return false
          }
        },
      },
    ]
  },
  renderHTML({ node }) {
    const f = checkDataBlock(node.attrs)
    const figure =
      f.mode === 'bars'
        ? [
            'div',
            { class: 'warraq-bars', role: 'list', 'aria-label': f.metric },
            ...bars(f).map((r) => [
              'div',
              { class: 'bar-row', role: 'listitem' },
              ['span', { dir: 'auto' }, r.name],
              [
                'div',
                { class: 'bar-track', 'aria-hidden': 'true' },
                ['div', { class: 'bar-fill', style: 'width:' + r.fill.toFixed(2) + '%' }],
              ],
              ['b', { dir: 'ltr' }, digits(r.value)],
            ]),
          ]
        : [
            'table',
            { class: 'warraq-table' },
            ['thead', {}, ['tr', {}, ['th', { scope: 'col' }, f.label], ['th', { scope: 'col' }, f.metric]]],
            [
              'tbody',
              {},
              ...f.rows.map((r) => [
                'tr',
                {},
                ['th', { scope: 'row', dir: 'auto' }, r.name],
                ['td', { dir: 'ltr' }, digits(r.value)],
              ]),
            ],
          ]
    return [
      'figure',
      {
        class: 'inserted data-figure',
        'data-block': f.id,
        'data-warraq-data': JSON.stringify(f),
        'aria-label': f.title,
        contenteditable: 'false',
        role: 'button',
        tabindex: '0',
      },
      ['figcaption', {}, f.title],
      figure,
      ...(f.mode === 'bars' ? [['small', {}, f.metric]] : []),
    ]
  },
  renderText({ node }) {
    const f = checkDataBlock(node.attrs)
    return [f.title, f.label + '\t' + f.metric, ...f.rows.map((r) => r.name + '\t' + r.value)].join('\n')
  },
})

// Numbering is a projection of document order, never the identity of a source.
// One editor transaction also updates all markers affected by a paste, move or undo.
const BookStructure = Extension.create({
  name: 'bookStructure',
  addGlobalAttributes() {
    return [
      {types:['paragraph'],attributes:{
        authorStyle:{
          default:null,
          keepOnSplit:false,
          parseHTML:el=>specialParagraph(el.getAttribute('data-author-style'))??null,
          renderHTML:a=>specialParagraph(a.authorStyle)?{'data-author-style':a.authorStyle}:{},
        },
        bodyIndent:{
          default:null,
          parseHTML:el=>{
            const value=Number(el.getAttribute('data-body-indent-twips'))
            return validBodyIndent(value)?value:null
          },
          renderHTML:a=>validBodyIndent(a.bodyIndent)?{'data-body-indent-twips':String(a.bodyIndent),style:'margin-inline-start:' + a.bodyIndent / 20 + 'pt'}:{},
        },
        firstLine:{
          default:false,
          parseHTML: el => el.getAttribute('data-first-line') === 'true',
          renderHTML: a => a.firstLine === true ? {'data-first-line':'true'} : {},
        },
        firstLineDistance:{
          default:null,
          parseHTML: el => {
            const value=Number(el.getAttribute('data-first-line-twips'))
            return validFirstLine(value) ? value : null
          },
          renderHTML: a => a.firstLine === true && validFirstLine(a.firstLineDistance)
            ? {'data-first-line-twips':String(a.firstLineDistance),style:'text-indent:' + a.firstLineDistance / 20 + 'pt'} : {},
        },
      }},
      {
        types: ['heading'],
        attributes: {
          uid: {
            default: null,
            keepOnSplit: false,
            renderHTML: (a) => (safeId(a.uid) ? { 'data-hid': a.uid } : {}),
            parseHTML: () => null,
          },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, _old, state) {
          if (!transactions.some((t) => t.docChanged)) return null
          const seen = new Set<string>()
          let n = 0
          const marker = createNoteNumberer()
          const tr = state.tr
          state.doc.descendants((node, pos) => {
            if (node.type.name === 'heading') {
              let id = node.attrs.uid
              if (!safeId(id) || seen.has(id)) {
                id = uid()
                tr.setNodeAttribute(pos, 'uid', id)
              }
              seen.add(id)
            }
            if (
              node.type.name === 'quoteBox' || node.type.name === 'sourceQuote' ||
              node.type.name === 'picture' ||
              node.type.name === 'dataBlock'
            ) {
              let id = node.attrs.id
              if (!safeId(id) || seen.has(id)) {
                id = uid()
                tr.setNodeAttribute(pos, 'id', id)
              }
              seen.add(id)
            }
            if (node.type.name === 'orderedList') {
              const start = node.attrs.start
              if (!Number.isInteger(start) || start < 0 || start >= 1e7) tr.setNodeAttribute(pos, 'start', 1)
            }
            if (node.type.name === 'footnote' || node.type.name === 'sourceQuote') {
              if (node.attrs.n !== ++n) tr.setNodeAttribute(pos, 'n', n)
              if (node.type.name === 'footnote' && node.attrs.series) {
                let id = node.attrs.anchorId
                if (!safeId(id) || seen.has(id)) {
                  id = uid()
                  tr.setNodeAttribute(pos,'anchorId',id)
                }
                seen.add(id)
              }
              const mark = marker(node.type.name === 'footnote' ? {series:node.attrs.series} : {}).label
              if (node.attrs.noteMark !== mark) tr.setNodeAttribute(pos, 'noteMark', mark)
            }
          })
          return tr.docChanged ? tr : null
        },
      }),
    ]
  },
})
export function initialise(document: JSONContent) {
  const seen = new Set<string>()
  let n = 0
  const marker = createNoteNumberer()
  function visit(node: JSONContent) {
    if (node.type === 'heading') {
      node.attrs ||= {}
      if (!safeId(node.attrs.uid) || seen.has(node.attrs.uid)) node.attrs.uid = uid()
      seen.add(node.attrs.uid)
    }
    if (node.type === 'quoteBox' || node.type === 'sourceQuote' || node.type === 'picture' || node.type === 'dataBlock') {
      let id = node.attrs?.id
      if (!safeId(id) || seen.has(id)) id = uid()
      node.attrs = { ...node.attrs, id }
      seen.add(id)
    }
    if (node.type === 'sourceQuote') node.attrs = { ...checkBox(node.attrs), n: ++n, noteMark: marker({}).label }
    if (node.type === 'footnote') {
      const note = parseNote(node.attrs!)
      if (note.series) {
        if (!note.anchorId || seen.has(note.anchorId)) note.anchorId = uid()
        seen.add(note.anchorId)
      }
      node.attrs = { ...note, n: ++n, noteMark: marker(note).label }
    }
    node.content?.forEach(visit)
  }
  visit(document)
  return document
}
/** Apply a single undoable transaction to selected body paragraphs.
 * Headings, lists, table cells and locked figures are untouched. */
export function adjustBodyIndent(editor:Editor, delta:-1|1) {
  if (!editor.isEditable) return false
  const {doc,selection}=editor.state
  const {from,to}=selection
  let matched=false
  const tr=editor.state.tr
  doc.forEach((node,pos)=>{
    if (node.type.name!=='paragraph' || pos>=to || pos+node.nodeSize<=from) return
    matched=true
    const value=shiftBodyIndent(node.attrs.bodyIndent,delta)||null
    if (value!==node.attrs.bodyIndent) tr.setNodeAttribute(pos,'bodyIndent',value)
  })
  if (tr.docChanged) editor.view.dispatch(tr.scrollIntoView())
  return matched
}
// Only one body paragraph. List Tab has its usual nesting semantics and
// a Tab anywhere else remains ordinary keyboard focus navigation.
export function setFirstLineIndent(editor: Editor, wanted?: boolean) {
  if (!editor.isEditable) return false
  const { $from,$to } = editor.state.selection
  if ($from.depth !== 1 || $from.parent !== $to.parent || $from.parent.type.name !== 'paragraph') return false
  const indent = wanted ?? $from.parent.attrs.firstLine !== true
  if ($from.parent.attrs.firstLine === indent) return false
  editor.view.dispatch(editor.state.tr.setNodeAttribute($from.before(), 'firstLine', indent).scrollIntoView())
  return true
}
function authorTab(editor: Editor, event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || editor.view.composing || !editor.isEditable || event.repeat) return false
  const { empty,$from } = editor.state.selection
  if (editor.isActive('listItem'))
    return event.shiftKey ? editor.commands.liftListItem('listItem') : editor.commands.sinkListItem('listItem')
  return empty && $from.parentOffset === 0 && setFirstLineIndent(editor,!event.shiftKey)
}
export function createEditor(target: HTMLElement, content: JSONContent) {
  const instance: Editor = new Editor({
    element: target,
    content: initialise(content),
    textDirection: 'rtl',
    injectCSS: false,
    enableContentCheck: true,
    extensions: [
      StarterKit.configure({
        code: false,
        codeBlock: false,
        link: false,
        horizontalRule: false,
        heading: { levels: [1, 2, 3, 4] },
        trailingNode: false,
      }),
      BookStructure,
      Footnote,
      QuoteBox,
      SourceQuote,
      PictureBlock,
      DataFigure,
      PageBreak,
      SceneBreak,
    ],
    editorProps: {
      transformPastedHTML: stripCopiedNotice,
      handleKeyDown: (_view,event) => authorTab(instance,event),
      handleDOMEvents: {
        copy: (view, event) => copyFromEditor(view, event),
        cut: (view, event) => copyFromEditor(view, event, true),
      },
      attributes: {
        spellcheck: 'false',
        'aria-label': t('نص الكتاب', 'Manuscript text'),
        dir: 'rtl',
        lang: 'ar',
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
  })
  return instance
}
