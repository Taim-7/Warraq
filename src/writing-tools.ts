import { t } from './locale.ts'
import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Selection } from '@tiptap/pm/state'
import { digits, escape as e, uid } from './book.ts'
import { contentsDepth, subheadings, type ChapterContents, type ContentsDepth } from './contents.ts'
import { inspect } from './editor.ts'
import type { Project } from './project.ts'
import { $, action, endForm, field, icon, options } from './view.ts'
import { dialog, modal, toast } from './workspace.ts'

function separate(editor: Editor) {
  editor.view.dispatch(closeHistory(editor.state.tr))
}
export function headingDialog(editor: Editor) {
  const current = editor.state.selection.$from
  const lastParagraph =
    current.parent.isTextblock && (current.parent.type.name === 'paragraph' || current.parent.attrs.level > 1)
  const f = dialog(
    t("عنوان فرعي", "Subheading"),
    `<p class="muted">${t("العناوين من المستوى الثاني إلى الرابع تظهر بحسب عمق الفهرس.", "Headings 2–4 appear according to the chosen contents depth.")}</p>
    <label class="field"><span>${t("مستوى العنوان", "Heading level")}</span><select name="level">${options(
      [
        ['2', t("عنوان فرعي · المستوى ٢", "Subheading · Level 2")],
        ['3', t("عنوان صغير · المستوى ٣", "Lower-level heading · Level 3")],
        ['4',t('عنوان دقيق · المستوى ٤','Lower-level heading · Level 4')],
      ],
      2,
    )}</select></label>
    <label class="field"><span>${t("طريقة الإضافة", "How to add")}</span><select name="method">${options(
      [
        ['add', t("عنوان جديد بعد الفقرة", "Add a heading after the paragraph")],
        ...(lastParagraph ? ([['convert', t("حوّل الفقرة الحالية", "Convert current paragraph")]] as [string, string][]) : []),
      ],
      'add',
    )}</select></label>
    ${field('title', t("نص العنوان", "Heading text"), '', 'required autofocus maxlength="300"')}
    ${endForm(t("إضافة العنوان", "Add heading"))}`,
    '',
    (form) => {
      const data = new FormData(form)
      const level = data.get('level') === '4' ? 4 : data.get('level') === '3' ? 3 : 2
      if (!editor.isEditable) return
      if (data.get('method') === 'convert' && lastParagraph) {
        separate(editor)
        modal.close()
        editor.chain().focus().setHeading({ level }).run()
        return
      }
      const title = String(data.get('title') || '').trim()
      if (!title) {
        toast(t("اكتب عنوانًا.", "Enter a heading."))
        return
      }
      const { state } = editor
      const anchor = state.selection.$from
      const at = anchor.depth ? anchor.after(1) : state.doc.content.size
      const node = state.schema.nodes.heading.create({ level, uid: uid() }, state.schema.text(title))
      separate(editor)
      const tr = editor.state.tr.insert(at, [node, state.schema.nodes.paragraph.create()])
      tr.setSelection(Selection.near(tr.doc.resolve(at + node.nodeSize + 1), 1)).scrollIntoView()
      modal.close()
      editor.view.dispatch(tr)
      editor.commands.focus()
    },
  )
  const title = f.elements.namedItem('title') as HTMLInputElement
  const method = f.elements.namedItem('method') as HTMLSelectElement
  method.onchange = () => {
    title.disabled = method.value === 'convert'
    title.closest('label')!.hidden = title.disabled
    if (!title.disabled) title.focus()
  }
}

export function confirmRemovePassage(editor: Editor, uid: string) {
  const info = inspect(editor)
  const selected = info.outline.find((h) => h.uid === uid && h.level > 1)
  if (!selected) return
  const doc = editor.state.doc
  const next = info.outline.find(
    (h) => h.position > selected.position && h.level <= selected.level && doc.resolve(h.position).depth === 0,
  )
  if (doc.resolve(selected.position).depth !== 0) {
    toast(t("استخدم التحرير لحذف عنوان داخل اقتباس أو قائمة.", "Edit the text directly to remove a heading inside a quotation or list."))
    return
  }
  const end = next?.position || doc.content.size
  let notes = 0
  doc.nodesBetween(selected.position, end, (n) => {
    if (n.type.name === 'footnote') notes++
  })
  dialog(
    t("حذف القسم؟", "Delete section?"),
    `<p>${t("سيُحذف","This deletes")} «${e(selected.title)}» ${t("وما يليه إلى العنوان التالي من المستوى نفسه أو الأعلى.","and everything below it until the next heading of the same level or higher.")}</p>
    <p class="muted">${notes ? t('يشمل ', 'Footnotes affected: ') + digits(notes) + t(' من الحواشي. ', '. ') : ''}${t("يمكن التراجع في هذا الفصل مباشرةً باستخدام Ctrl+Z.","Press Ctrl+Z to undo within this chapter.")}</p>
    <div class="dialog-actions"><button type="submit" class="danger outlined">${t("حذف القسم", "Delete section")}</button>${action('close', t("إلغاء", "Cancel"), 'close')}</div>`,
    '',
    () => {
      if (editor.state.doc !== doc) return
      separate(editor)
      modal.close()
      editor.chain().focus().deleteRange({ from: selected.position, to: end }).run()
      toast(t("حُذف القسم. اضغط Ctrl+Z للتراجع.", "Section deleted. Press Ctrl+Z to undo."))
    },
  )
}
export function contentsDialog(
  p: Project,
  rows: ChapterContents[],
  readonly: boolean,
  apply: (on: boolean, depth: ContentsDepth) => Promise<boolean>,
  jump: (chapter: string, heading?: string) => void,
) {
  let depth = contentsDepth(p.layout.tocDepth)
  const count = rows.reduce((a, c) => a + subheadings(c, depth).length, 0)
  const f = dialog(
    t("فهرس المحتويات", "Table of contents"),
    `
    <div class="contents-settings">
     <div><span class="eyebrow">${t("فهرس حيّ للكتاب", "Live table of contents")}</span><h3>${digits(rows.length)} ${t("فصول","chapters")} · <span id="toc-total">${digits(count)}</span> ${t("عناوين تحتها","subheadings")}</h3>
       <p class="muted">${t("تتغيّر القائمة مع العناوين. الأرقام النهائية تُحسب في Word، لا في هذه المعاينة.", "This list updates as headings change. Word calculates page numbers after export.")}</p></div>
     <div>
       ${!readonly ? `<label class="tick"><input type="checkbox" name="include" ${p.layout.toc ? 'checked' : ''}> ${t("أضف الفهرس في آخر الكتاب","Include contents at the end")}</label>` : ''}
       <label class="field"><span>${t("العناوين المعروضة", "Headings to show")}</span><select name="depth">${options(
         [
           ['1', t("الفصول فقط", "Chapters only")],
           ['2', t("الفصول والعناوين الفرعية", "Chapters and subheadings")],
           ['3', t("حتى المستوى الثالث", "Through level 3")],
           ['4', t('حتى المستوى الرابع','Through level 4')],
         ],
         depth,
       )}</select></label>
     </div>
    </div><div class="toc-rows" id="toc-rows"></div>
    ${readonly ? '<p class="muted">' + t('انقر عنوانًا لمعاينته. لتعديل إعدادات الإخراج ارجع إلى الكتابة.', 'Select a heading to preview it. Return to editing to change export settings.') + '</p>' : endForm(t("حفظ إعداد الفهرس", "Save contents settings"))}
  `,
    'contents',
    async (form) => {
      const data = new FormData(form)
      if (await apply(data.has('include'), depth)) {
        modal.close()
        toast(data.has('include') ? t("الفهرس مضاف إلى تصدير Word.", "The Word export will include contents.") : t("الفهرس مخفي في Word.", "The Word export will not include contents."))
      }
    },
  )
  const render = () => {
    $('toc-total').textContent = digits(rows.reduce((a, c) => a + subheadings(c, depth).length, 0))
    $('toc-rows').innerHTML = rows
      .map(
        (chapter, i) => `<div class="toc-group">
      <button class="toc-row toc-level-1" type="button" data-toc-chapter="${chapter.id}">
        <span>${digits(String(i + 1).padStart(2, '0'))}</span><bdi>${e(chapter.title)}</bdi>${icon('next')}</button>
      ${subheadings(chapter, depth)
        .map(
          (h) => `<button type="button" class="toc-row toc-level-${h.level}"
         data-toc-chapter="${chapter.id}" data-toc-heading="${h.uid}"><bdi>${e(h.title)}</bdi></button>`,
        )
        .join('')}</div>`,
      )
      .join('')
  }
  f.querySelector<HTMLSelectElement>('[name=depth]')!.onchange = (event) => {
    depth = contentsDepth(Number((event.target as HTMLSelectElement).value))
    render()
  }
  f.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-toc-chapter]')
    if (row) {
      modal.close()
      jump(row.dataset.tocChapter!, row.dataset.tocHeading)
    }
  })
  render()
}
