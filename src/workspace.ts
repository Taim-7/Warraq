import { createNoteNumberer,noteHeading,noteSeriesOf,type NoteHeadings,type NoteSeries } from './note-series.ts'
import { isEnglish,t } from './locale.ts'
import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import { Fragment, type Node as DocumentNode } from '@tiptap/pm/model'
import { citation, digits, emptyNote, escape as e, parseNote, uid, type Note } from './book.ts'
import { inspect } from './editor.ts'
import { boxProvenance, checkBox, checkPicture, type Box, type Picture, type Raster } from './project.ts'
import { $, action, endForm, field, icon, noteForm, options, smallButton } from './view.ts'
import { loadImages } from './setup-view.ts'
import { creditText, asciiDigits, displayedQuote, excerptLabel } from './sources.ts'
import { checkDataBlock, type DataBlock } from './figures.ts'
import { quoteCitation } from './citation-format.ts'
import { shamelaPageURL } from './shamela-contract.ts'
import { asInline, quoteFormatField, setupQuoteFormat } from './quote-format.ts'

export const modal = $<HTMLDialogElement>('modal')
let toastTimer = 0
export function toast(message: string) {
  const t = $('toast')
  if (modal.open) modal.append(t)
  else document.body.append(t)
  t.textContent = message
  t.hidden = false
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (t.hidden = true), 4400)
}
export function dialog(
  title: string,
  html: string,
  kind = '',
  submit?: (f: HTMLFormElement) => void | Promise<void>,
) {
  document.body.append($('toast'))
  $('toast').hidden = true
  modal.className = kind
  modal.innerHTML = `<div class="modal-header"><h2 id="modal-title">${e(title)}</h2>${smallButton('close', t("إغلاق", "Close"), 'close')}</div>
    <form id="modal-form" autocomplete="off">${html}</form>`
  const form = $<HTMLFormElement>('modal-form')
  let submitting = false
  form.onsubmit = async (ev) => {
    ev.preventDefault()
    if (submitting || !submit) return
    submitting = true
    try {
      await submit(form)
    } catch {
      toast(t("تعذّرت العملية. بقي عملك السابق كما هو.", "The operation failed. Your previous work was not changed."))
    } finally {
      submitting = false
    }
  }
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  form.querySelector<HTMLElement>('[autofocus]')?.focus()
  // Replacing an open dialog removes its focused control without re-running showModal().
  // Keep keyboard focus in the new view; don't close/reopen and lose the original opener.
  if (!modal.contains(document.activeElement))
    modal.querySelector<HTMLButtonElement>('.modal-header [data-action=close]')?.focus()
  return form
}
function separateUndo(editor: Editor) {
  editor.view.dispatch(closeHistory(editor.state.tr))
}
const val = (f: FormData, k: string) => String(f.get(k) || '').trim()

export function editNote(editor: Editor,index?:number,initialSeries?:NoteSeries,headings?:NoteHeadings) {
  const notes = inspect(editor).notes
  const current = index === undefined ? undefined : notes[index]
  if (current?.immutable) {
    dialog(t('مرجع النص المنقول','Quotation reference'), '<p>' + e(citation(current.note)) + '</p>')
    return
  }
  if (index !== undefined && !current) return
  const at = current?.position ?? editor.state.selection.to
  const anchorId = current?.note.anchorId || uid()
  const form = dialog(
    current ? t("تعديل الحاشية", "Edit footnote") : t("حاشية جديدة", "New footnote"),
    noteForm(
      current?.note || { ...emptyNote, ...(initialSeries?{series:initialSeries}:{}) },
      notes.map((t) => t.note),
      !!current,headings,
    ),
    '',
    () => {
      try {
        const n = parseNote(values())
        modal.close()
        separateUndo(editor)
        if (current)
          editor.view.dispatch(editor.state.tr.setNodeMarkup(at, undefined, { ...n, n: index! + 1 }))
        else editor.chain().insertContentAt(at, { type: 'footnote', attrs: n }).run()
        editor.commands.focus()
      } catch {
        toast(t("راجع الحقول المطلوبة للحاشية.", "Check the required footnote fields."))
      }
    },
  )
  const select = form.elements.namedItem('kind') as HTMLSelectElement
  const input = (key: string) => form.elements.namedItem(key) as HTMLInputElement
  function values() {
    const series = noteSeriesOf(input('series').value)
    const n: Note = { ...emptyNote, kind: select.value as Note['kind'], ...(series ? { series, anchorId } : {}) }
    for (const key of ['source', 'author', 'edition', 'volume', 'page', 'number', 'text'] as const)
      n[key] = input(key).disabled ? '' : input(key).value.trim()
    return n
  }
  const sample = () => {
    const note=values(), number=createNoteNumberer()
    for (const prior of notes) { if(prior.position>=at) break;number(prior.note) }
    const mark=number(note)
    $('sample-note-marker').textContent=mark.label
    $('sample-note-section').textContent=note.series?noteHeading(note.series,headings,isEnglish())+' · ':t('حواشٍ رقمية · ','Numbered notes · ')
    $('sample-note-text').textContent=citation(note)||t('يظهر نص الحاشية هنا.','Your footnote text appears here.')
  }
  function update() {
    for (const el of form.querySelectorAll<HTMLElement>('[data-when]')) {
      el.hidden = !el.dataset.when!.split(' ').includes(select.value)
      el.querySelectorAll('input').forEach((i) => (i.disabled = el.hidden))
    }
    const k = select.value
    input('source').required = k !== 'comment'
    input('source').previousElementSibling!.textContent = k === 'verse' ? t("اسم السورة", "Surah name") : t("اسم الكتاب", "Book title")
    input('number').required = k === 'verse' || k === 'hadith'
    input('number').previousElementSibling!.textContent = k === 'verse' ? t("رقم الآية", "Ayah number") : t("رقم الحديث", "Hadith number")
    input('text').required = k === 'comment'
    sample()
  }
  select.onchange = update
  form.oninput = sample
  const past = form.elements.namedItem('previous') as HTMLSelectElement | null
  if (past)
    past.onchange = () => {
      if (past.value === '') return
      const n = notes[Number(past.value)].note
      select.value = n.kind
      for (const k of ['source', 'author', 'edition']) input(k).value = n[k as 'source'].toString()
      for (const k of ['volume', 'page', 'number']) input(k).value = ''
      update()
    }
  form.querySelector('[data-action=remove-note]')?.addEventListener('click', () => {
    if (!current) return
    modal.close()
    separateUndo(editor)
    editor
      .chain()
      .focus()
      .deleteRange({ from: at, to: at + 1 })
      .run()
    toast(t("حُذفت الحاشية. يمكن التراجع.", "Footnote deleted. You can undo this."))
  })
  update()
  input(select.value === 'comment' ? 'text' : 'source').focus()
}
function locate(editor: Editor, id: string) {
  let found:
    { at: number; index: number; size: number; type: string; attrs: any; parent: DocumentNode } | undefined
  editor.state.doc.descendants((n, at, parent, index) => {
    if (!found && parent && n.attrs.id === id)
      found = { at, index, size: n.nodeSize, type: n.type.name, attrs: n.attrs, parent }
  })
  return found
}
export const alignField = (align: string) =>
  `<label class="field"><span>${t("المحاذاة", "Alignment")}</span><select name="align">${options(
    [
      ['start', t("يمين", "Right")],
      ['center', t("وسط", "Centre")],
      ['end', t("يسار", "Left")],
    ],
    align,
  )}</select></label>`
export const placeField = () =>
  `<label class="field"><span>${t("مكان الإدراج", "Place in chapter")}</span><select name="place">${options(
    [
      ['before', t("قبل الفقرة الحالية", "Before current paragraph")],
      ['after', t("بعد الفقرة الحالية", "After current paragraph")],
      ['end', t("في نهاية الفصل", "At end of chapter")],
    ],
    'after',
  )}</select></label>`
const moveControls = (isEdit: boolean) =>
  isEdit
    ? `<div class="block-move">
  <span class="muted">${t("موضع العنصر في الفصل", "Position in chapter")}</span>
  <button type="button" data-move="-1">${t("↑ تقديم", "↑ Move up")}</button><button type="button" data-move="1">${t("↓ تأخير", "↓ Move down")}</button>
  <span class="spacer"></span>${action('delete-block', t("حذف العنصر", "Delete item"), 'trash', 'danger')}
  </div>`
    : ''
function place(
  editor: Editor,
  type: string,
  attrs: Box | Picture | DataBlock,
  where: string,
  existing?: ReturnType<typeof locate>,
) {
  separateUndo(editor)
  if (existing) {
    editor.view.dispatch(editor.state.tr.setNodeMarkup(existing.at, undefined, attrs))
    editor.commands.focus()
    return
  }
  const { state } = editor
  const { $from, from } = state.selection
  const index = $from.depth ? $from.index(0) : $from.node(0).resolve(from).index()
  const insertBefore = $from.depth ? $from.before(1) : from
  const insertAfter = $from.depth
    ? $from.after(1)
    : Math.min(
        state.doc.content.size,
        from + (state.doc.childCount > index ? state.doc.child(index).nodeSize : 0),
      )
  const at = where === 'before' ? insertBefore : where === 'end' ? state.doc.content.size : insertAfter
  const n = state.schema.nodes[type].create(attrs)
  const tr = state.tr.insert(at, n)
  if (at >= state.doc.content.size) tr.insert(at + n.nodeSize, state.schema.nodes.paragraph.create())
  tr.setSelection(Selection.near(tr.doc.resolve(at + n.nodeSize), 1)).scrollIntoView()
  editor.view.dispatch(tr)
  editor.commands.focus()
}
function movable(editor: Editor, id: string, delta: -1 | 1) {
  const target = locate(editor, id)
  if (!target || target.parent !== editor.state.doc ||
      !['quoteBox', 'picture', 'dataBlock'].includes(target.type)) return
  const other = target.index + delta
  if (other < 0 || other >= target.parent.childCount) return
  const neighbor = target.parent.child(other)
  // Keep the book/chapter title first, even when an object can otherwise move up.
  if (other === 0 && neighbor.type.name === 'heading' && neighbor.attrs.level === 1) return
  return { target, neighbor }
}
export function objectMoves(editor: Editor, id: string) {
  return { moveUp: !!movable(editor, id, -1), moveDown: !!movable(editor, id, 1) }
}
export function moveObject(editor: Editor, id: string, delta: -1 | 1) {
  if (!editor.isEditable || editor.isDestroyed) return false
  const movement = movable(editor, id, delta)
  if (!movement) return false
  const { target, neighbor } = movement
  const node = target.parent.child(target.index)
  const from = delta < 0 ? target.at - neighbor.nodeSize : target.at
  const to = from + node.nodeSize + neighbor.nodeSize
  const tr = closeHistory(editor.state.tr).replaceWith(from, to, delta < 0 ? [node, neighbor] : [neighbor, node])
  tr.setSelection(NodeSelection.create(tr.doc, delta < 0 ? from : from + neighbor.nodeSize))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  toast(t("نُقل العنصر. يمكن التراجع.", "Item moved. You can undo this."))
  return true
}
function handleMove(form: HTMLFormElement, editor: Editor, id: string) {
  for (const b of form.querySelectorAll<HTMLButtonElement>('[data-move]')) {
    const delta = b.dataset.move === '-1' ? -1 : 1
    b.disabled = !movable(editor, id, delta)
    b.onclick = () => {
      modal.close()
      moveObject(editor, id, delta)
    }
  }
  form.querySelector('[data-action=delete-block]')?.addEventListener('click', () => {
    const target = locate(editor, id)
    if (!target) return
    modal.close()
    separateUndo(editor)
    editor
      .chain()
      .focus()
      .deleteRange({ from: target.at, to: target.at + target.size })
      .run()
  })
}
/** Append a quotation at the caret without replacing the user's selected prose.
 * On a block selection, put the inline paragraph next to that block, not at the
 * end of the whole chapter. A single undo removes both wording and marker. */
function insertInlineContent(editor: Editor, nodes: DocumentNode[], separateWords = false) {
  separateUndo(editor)
  const { state, view } = editor
  const { to, $to } = state.selection
  if (separateWords && $to.parent.isTextblock) {
    // Source wording remains atomic. Add ordinary manuscript spaces only if
    // it would otherwise be glued to a neighbouring author's word.
    const before = $to.nodeBefore?.text || '', after = $to.nodeAfter?.text || ''
    if (/[\p{L}\p{M}\p{N}]$/u.test(before)) nodes.unshift(state.schema.text(' '))
    if (/^[\p{L}\p{M}\p{N}]/u.test(after)) nodes.push(state.schema.text(' '))
  }
  const content = Fragment.fromArray(nodes)
  const tr = state.tr
  let after: number
  if ($to.parent.isTextblock) {
    tr.insert(to, content)
    after = to + content.size
  } else {
    const at = $to.depth ? $to.after(1) : to
    tr.insert(at, state.schema.nodes.paragraph.create(null, content))
    after = at + 1 + content.size
  }
  tr.setSelection(TextSelection.create(tr.doc, after)).scrollIntoView()
  view.dispatch(tr)
  editor.commands.focus()
}
export function insertSourceBox(editor: Editor, input: Omit<Box, 'id'>, where: string, inline = false) {
  if (editor.isDestroyed || !editor.isEditable) return
  const box = checkBox({ ...input, id: uid() })
  modal.close()
  if (inline && box.origin) insertInlineContent(editor, [editor.schema.nodes.sourceQuote.create(box)], true)
  else place(editor, 'quoteBox', box, where)
}
function insertManualText(editor: Editor, box: Box) {
  const { schema } = editor
  const nodes: DocumentNode[] = []
  box.text.split(/\r\n?|\n/).forEach((line, index) => {
    if (index) nodes.push(schema.nodes.hardBreak.create())
    if (line) nodes.push(schema.text(line))
  })
  const ref = quoteCitation(box)
  if (ref) nodes.push(schema.nodes.footnote.create({ ...emptyNote, text: ref }))
  insertInlineContent(editor, nodes)
}
function unwrapSourcedBox(editor: Editor, id: string) {
  if (editor.isDestroyed || !editor.isEditable) return
  const target = locate(editor, id)
  if (target?.type !== 'quoteBox') return
  const box = checkBox(target.attrs)
  if (!box.origin) return
  separateUndo(editor)
  const { state } = editor
  const para = state.schema.nodes.paragraph.create(null, state.schema.nodes.sourceQuote.create(box))
  const tr = state.tr.replaceWith(target.at, target.at + target.size, para)
  tr.setSelection(TextSelection.create(tr.doc, target.at + 2)).scrollIntoView()
  editor.view.dispatch(tr)
  modal.close()
  editor.commands.focus()
}
export function quranForEdit(editor: Editor, id: string) {
  const target = locate(editor, id)
  if (!target || (target.type !== 'quoteBox' && target.type !== 'sourceQuote')) return undefined
  const box = checkBox(target.attrs)
  return box.origin?.kind === 'tanzil' ? box : undefined
}
export function replaceQuranReceipt(editor: Editor, id: string, update: Omit<Box, 'id' | 'align'>) {
  if (!editor.isEditable || editor.isDestroyed || !quranForEdit(editor, id) || update.origin?.kind !== 'tanzil') return
  const target = locate(editor, id)!
  const attrs = checkBox({ ...update, id, align: target.attrs.align })
  modal.close()
  separateUndo(editor)
  editor.view.dispatch(editor.state.tr.setNodeMarkup(target.at, undefined, { ...attrs, n: target.attrs.n }).scrollIntoView())
  editor.commands.focus()
}
export function editBox(editor: Editor, kind: 'quran' | 'quote', id?: string, changeRange?: (id: string) => void, reopenPage?: (link: string) => void) {
  const target = id ? locate(editor, id) : undefined
  const isQuote = kind === 'quote'
  const b: Box = target
    ? checkBox(target.attrs)
    : {
        id: uid(),
        text: '',
        source: '',
        locator: '',
        align: isQuote ? 'start' : 'center',
        scope: isQuote ? 'quote' : 'ayah',
      }
  if (target && b.origin) {
    const f = dialog(
      excerptLabel(b.origin) || t("اقتباس من مصدر", "Sourced quotation"),
      `<p class="muted">${t("لا يتغير النص ولا مرجعه هنا. يمكنك نقله أو تغيير محاذاته.", "The text and its reference are locked. You can move the quotation or change its alignment.")}</p>
      <div class="source-preview reading-only-text" dir="auto">${e(displayedQuote(b.text, b.origin))}</div>
      <p>${e(boxProvenance(b))}</p><p class="source-credit" dir="auto">${e(creditText(b.origin))}</p>
      ${sourcePageButton(b,reopenPage)}
      ${b.origin.kind === 'tanzil' && changeRange ? '<button type="button" class="outlined" data-quran-range>' + t('تغيير مدى الآيات…', 'Change verse range…') + '</button>' : ''}
      <div class="source-actions"><button type="button" class="outlined" data-quote-as-inline>${t('إزالة الإطار والإبقاء على الاقتباس','Remove box, keep quote')}</button>
      <small class="muted">${t('يبقى في موضعه كنص مع حاشية. يمكنك قصّه ونقله إلى فقرتك.', 'Keeps it in place as text with a footnote. You can cut it into your paragraph.')}</small></div>
      ${alignField(b.align)}${moveControls(true)}${endForm(t("حفظ المحاذاة", "Save alignment"))}`,
      'source-picker',
      (form) => {
        const a = new FormData(form)
        modal.close()
        place(editor, 'quoteBox', checkBox({ ...b, align: val(a, 'align') }), '', target)
      },
    )
    wireSourcePage(f,b,reopenPage)
    f.querySelector<HTMLButtonElement>('[data-quran-range]')?.addEventListener('click', () => changeRange?.(b.id))
    f.querySelector<HTMLButtonElement>('[data-quote-as-inline]')?.addEventListener('click', () => unwrapSourcedBox(editor, b.id))
    handleMove(f, editor, b.id)
    return
  }
  const f = dialog(
    isQuote ? t("اقتباس من مصدر", "Sourced quotation") : t("آية أو سورة", "Ayah or surah"),
    `
    <p class="muted">${isQuote ? t("أثبت النص المنقول ثم اكتب ما يكفي القارئ للرجوع إلى مصدره.", "Enter the quotation and enough detail to find it in its source.") : t("ألصق النص الذي تحقّقتَ منه. لا يولّد ورّاق آيات، ولا يراجع ضبطها.", "Paste text you have checked. Warraq does not generate or verify the wording of verses.")}</p>
    ${
      isQuote
        ? ''
        : `<label class="field"><span>${t("نوع النص", "Text type")}</span><select name="scope">${options(
            [
              ['ayah', t("آية أو مجموعة آيات", "One or more ayahs")],
              ['surah', t("سورة", "Surah")],
            ],
            b.scope,
          )}</select></label>`
    }
    <label class="field"><span>${t("النص كما سيظهر للقارئ", "Text as it will appear to the reader")}</span><textarea name="text" dir="auto" required autofocus rows="6" maxlength="60000">${e(b.text)}</textarea></label>
    <div class="pair">${field('source', isQuote ? t("المصدر أو الكتاب", "Source or book") : t("اسم السورة", "Surah name"), b.source, 'maxlength="500"' + (isQuote ? '' : ' required'))}
    ${field('locator', isQuote ? t("الجزء والصفحة / موضع النقل", "Volume and page / location") : t("رقم الآية أو المدى", "Ayah number or range"), b.locator, 'maxlength="220"')}</div>
    ${target ? '' : quoteFormatField('inline', true)}
    <div data-quote-box-controls><div class="pair">${alignField(b.align)}${target ? '' : placeField()}</div>
    <div id="box-mini" class="inserted quote-box"></div></div>
    ${moveControls(!!target)}${endForm(target ? t("حفظ التعديلات", "Save changes") : t("إدراج الاقتباس", "Insert quotation"))}`,
    'block-form',
    (form) => {
      const data = new FormData(form)
      const x = checkBox({
        ...b,
        text: String(data.get('text') ?? ''),
        source: val(data, 'source'),
        locator: val(data, 'locator'),
        align: val(data, 'align') || b.align,
        scope: isQuote ? 'quote' : val(data, 'scope'),
      })
      if (!target && asInline(form)) {
        modal.close()
        insertManualText(editor, x)
      } else {
        place(editor, 'quoteBox', x, val(data, 'place'), target)
        modal.close()
        editor.commands.focus()
      }
    },
  )
  const preview = () => {
    const data = new FormData(f)
    const node = $('box-mini')
    node.dataset.align = val(data, 'align')
    node.innerHTML = `<div class="quoted-text" dir="auto">${e(val(data, 'text') || t("هنا يظهر النص داخل الإطار.", "The text will appear here."))}</div>
      <small>${e(boxProvenance({ ...b, source: val(data, 'source'), locator: val(data, 'locator') }))}</small>`
    const locator = f.elements.namedItem('locator') as HTMLInputElement
    locator.required = !isQuote && val(data, 'scope') === 'ayah'
  }
  if (!target) setupQuoteFormat(f)
  f.oninput = preview
  preview()
  handleMove(f, editor, b.id)
}
export function editPicture(editor: Editor, id?: string) {
  const target = id ? locate(editor, id) : undefined
  const p = target ? checkPicture(target.attrs) : undefined
  let image: Raster | undefined = p?.image
  const f = dialog(
    p ? t("تعديل الصورة", "Edit picture") : t("إدراج صورة", "Insert picture"),
    `
    <p class="muted">${t("اختر صورة محليّة (PNG أو JPEG). يَظهر الوصف البديل للقارئ عند تعذّر إظهار الصورة.", "Choose a local PNG or JPEG. Alternative text describes it when the image is unavailable.")}</p>
    <div class="picture-picker">${action('select-picture', t("اختيار ملف…", "Choose file…"), 'folder', 'outlined')}<div id="picture-mini"></div></div>
    ${field('caption', t("تعليق تحت الصورة", "Caption"), p?.caption || '', 'maxlength="500"')}
    ${field('alt', t("وصف بديل", "Alternative text"), p?.alt || '', 'required maxlength="300"')}
    <div class="pair">${alignField(p?.align || 'center')}
    <label class="field"><span>${t("العرض من مساحة النص", "Width relative to text area")}</span><select name="width">${options(
      [
        ['45', '٤٥٪'],
        ['70', '٧٠٪'],
        ['100', t("عرض النص", "Full text width")],
      ],
      p?.width || 70,
    )}</select></label></div>
    ${target ? '' : placeField()}${moveControls(!!target)}${endForm(target ? t("حفظ الصورة", "Save picture") : t("إدراج الصورة", "Insert picture"))}`,
    '',
    (form) => {
      if (!image) {
        toast(t("اختر صورة أولًا.", "Choose a picture first."))
        return
      }
      const a = new FormData(form)
      const data = checkPicture({
        id: id || uid(),
        image,
        caption: val(a, 'caption'),
        alt: val(a, 'alt'),
        align: val(a, 'align'),
        width: Number(val(a, 'width')),
      })
      modal.close()
      place(editor, 'picture', data, val(a, 'place'), target)
    },
  )
  const show = async () => {
    if (!modal.contains(f)) return
    $('picture-mini').innerHTML = image
      ? `<img data-raster="${e(JSON.stringify(image))}" alt="">`
      : t("لا صورة مختارة", "No picture selected")
    await loadImages($('picture-mini'))
  }
  f.querySelector<HTMLButtonElement>('[data-action=select-picture]')!.onclick = async () => {
    try {
      const selected = await window.warraq.image()
      if (selected) {
        image = selected
        await show()
      }
    } catch {
      toast(t("تعذّر فتح الصورة. اختر PNG أو JPEG ضمن الحجم المدعوم.", "Could not open the picture. Choose a PNG or JPEG within the size limit."))
    }
  }
  if (target) handleMove(f, editor, id!)
  void show().catch(() => toast(t("تعذّر عرض هذه الصورة.", "Could not display this picture.")))
}
export function editData(editor: Editor, id?: string) {
  const target = id ? locate(editor, id) : undefined
  const old = target ? checkDataBlock(target.attrs) : undefined
  const key = id || uid()
  const blank = () => ({ name: '', value: '' as string | number })
  const rows: ReturnType<typeof blank>[] = old ? [...old.rows] : [blank(), blank()]
  const markup = (r: ReturnType<typeof blank>, i: number) => `<div class="data-row" data-data-row>
    ${field('name', t("الصف ", "Row ") + digits(i + 1), r.name, 'maxlength="140"')}
    ${field('value', t("القيمة", "Value"), String(r.value), 'inputmode="decimal" maxlength="20"')}
    <button class="small danger" type="button" data-remove-row aria-label="${t("حذف الصف", "Remove row")}">×</button></div>`
  const f = dialog(
    old ? t("تعديل الشكل والبيانات", "Edit figure and data") : t("جدول بيانات أو رسم بالأعمدة", "Data table or bar chart"),
    `<p class="muted">${t("أدخل أسماء الصفوف والقيم. يُطبع الرسم في المعاينة وPDF، ويصدّره Word كجدول قابل للتحرير.", "Enter row names and values. The chart appears in preview and PDF; Word exports an editable table.")}</p>
    ${field('title', t("عنوان الشكل", "Figure title"), old?.title || '', 'required autofocus maxlength="200"')}
    <div class="pair"><label class="field"><span>${t("طريقة العرض", "View")}</span><select name="mode">${options(
      [
        ['table', t("جدول", "Table")],
        ['bars', t("أعمدة أفقيّة", "Horizontal bars")],
      ],
      old?.mode || 'table',
    )}</select></label>
    ${target ? '' : placeField()}</div>
    <div class="pair">${field('label', t("رأس الأسماء", "Label column title"), old?.label || t("البند", "Item"), 'required maxlength="100"')}
      ${field('metric', t("اسم المقياس / الوحدة", "Measure or unit"), old?.metric || t("القيمة", "Value"), 'required maxlength="100"')}</div>
    <div id="data-rows">${rows.map(markup).join('')}</div>
    <button type="button" class="outlined" id="data-add">${t("إضافة صف", "Add row")}</button>
    ${moveControls(!!target)}${endForm(target ? t("حفظ التعديل", "Save changes") : t("إدراج الشكل", "Insert figure"))}`,
    'data-dialog',
    (form) => {
      const d = new FormData(form)
      try {
        const names = d.getAll('name').map(String),
          values = d.getAll('value').map((x) => asciiDigits(String(x).trim()).replace('٫', '.'))
        const rows = names.flatMap((name, i) => {
          const v = values[i]
          if (!name.trim() && !v) return []
          if (!/^-?\d+(\.\d+)?$/.test(v)) throw new Error('Invalid number')
          return [{ name, value: Number(v) }]
        })
        const data = checkDataBlock({
          id: key,
          mode: d.get('mode'),
          title: val(d, 'title'),
          label: val(d, 'label'),
          metric: val(d, 'metric'),
          rows,
        })
        modal.close()
        place(editor, 'dataBlock', data, val(d, 'place'), target)
      } catch {
        toast(t("أدخل أسماء وقيمًا رقمية لكل صفّ. الرسم لا يقبل قيماً سالبة.", "Enter a name and a number for every row. Chart values cannot be negative."))
      }
    },
  )
  const container = $('data-rows')
  $('data-add').onclick = () => {
    const count = container.childElementCount
    if (count >= 18) {
      toast(t("الحدّ ١٨ صفًّا لكل شكل.", "Each figure can have up to 18 rows."))
      return
    }
    container.insertAdjacentHTML('beforeend', markup(blank(), count))
    container.lastElementChild?.querySelector('input')?.focus()
  }
  container.onclick = (event) => {
    const b = (event.target as HTMLElement).closest('[data-remove-row]')
    if (b && container.childElementCount > 1) b.closest('[data-data-row]')?.remove()
  }
  if (target) handleMove(f, editor, key)
}
function sourcePageButton(b:Box,reopen?: (link:string)=>void) {
  return b.origin?.kind === 'shamela' && reopen
    ? action('show-cited-page',t('اقرأ الصفحة في الشاملة عبر الإنترنت','Read cited page on Shamela online'),'finder','outlined') : ''
}
function wireSourcePage(form:HTMLFormElement,b:Box,reopen?: (link:string)=>void) {
  const receipt = b.origin
  if (receipt?.kind === 'shamela' && reopen)
    form.querySelector<HTMLButtonElement>('[data-action=show-cited-page]')?.addEventListener('click',
      () => reopen(shamelaPageURL(receipt.bookId,receipt.pageId)))
}
export function openBlock(editor: Editor, id: string, editQuran?: (id: string) => void, reopenPage?: (link:string) => void) {
  const a = locate(editor, id)
  if (a?.type === 'dataBlock') editData(editor, id)
  else if (a?.type === 'picture') editPicture(editor, id)
  else if (a?.type === 'quoteBox') editBox(editor, a.attrs.scope === 'quote' ? 'quote' : 'quran', id, editQuran,reopenPage)
  else if (a?.type === 'sourceQuote') {
    const b = checkBox(a.attrs)
    if (b.origin?.kind === 'tanzil' && editQuran) editQuran(id)
    else {
      const form = dialog(t('النص المنقول ومرجعه', 'Sourced text and reference'),
        '<div class="source-preview reading-only-text" dir="auto">' + e(displayedQuote(b.text, b.origin)) + '</div><p>' +
        e(boxProvenance(b)) + '</p><p class="source-credit">' + e(creditText(b.origin)) + '</p>' + sourcePageButton(b,reopenPage))
      wireSourcePage(form,b,reopenPage)
    }
  }
}
