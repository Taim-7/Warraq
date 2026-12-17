import { noteHeading,seriesLabels,type NoteHeadings,type NoteSeries } from './note-series.ts'
import { isEnglish,t } from './locale.ts'
import {
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  BookMarked,
  BookOpen,
  BookText,
  Bold,
  Braces,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  ClipboardPaste,
  ClipboardCopy,
  CloudOff,
  Download,
  Eye,
  Feather,
  FilePlus2,
  FileText,
  FolderOpen,
  HardDrive,
  Heading1,
  Heading2,
  Italic,
  IndentIncrease,
  IndentDecrease,
  Languages,
  LibraryBig,
  List,
  ListOrdered,
  ListTree,
  MessageSquareText,
  Minus,
  NotebookPen,
  Paintbrush,
  PanelRight,
  Pencil,
  Plus,
  Printer,
  Quote,
  Redo2,
  Save,
  Scissors,
  Search,
  Superscript,
  Trash2,
  Underline,
  Undo2,
  Upload,
  WholeWord,
  X,
  createElement,
} from 'lucide'
import type { Book, Layout, Note } from './book.ts'
import { citation, digits, escape as e, fontNames, noteLabels, presets } from './book.ts'

const icons = {
  tree: ListTree,
  notes: BookMarked,
  brush: Paintbrush,
  languages: Languages,
  eye: Eye,
  download: Download,
  down: ChevronDown,
  help: CircleHelp,
  folder: FolderOpen,
  side: PanelRight,
  plus: Plus,
  minus: Minus,
  pencil: Pencil,
  library: LibraryBig,
  close: X,
  undo: Undo2,
  redo: Redo2,
  bold: Bold,
  italic: Italic,
  indent: IndentIncrease,
  outdent: IndentDecrease,
  underline: Underline,
  bullet: List,
  numbered: ListOrdered,
  quote: Quote,
  rtl: AlignRight,
  ltr: AlignLeft,
  footnote: Superscript,
  signs: Feather,
  book: BookOpen,
  check: Check,
  accept: CheckCheck,
  disk: HardDrive,
  alert: CircleAlert,
  save: Save,
  local: CloudOff,
  new: FilePlus2,
  restore: Upload,
  docx: FileText,
  backup: Braces,
  print: Printer,
  text: WholeWord,
  review: NotebookPen,
  copy: ClipboardCopy,
  paste: ClipboardPaste,
  cut: Scissors,
  export: ArrowDownToLine,
  next: ChevronLeft,
  prev: ChevronRight,
  trash: Trash2,
  finder: Search,
  bookText: BookText,
  h1: Heading1,
  h2: Heading2,
  comment: MessageSquareText,
}
export type Icon = keyof typeof icons
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function icon(k: Icon) {
  const svg = createElement(icons[k])
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  return svg.outerHTML
}
export function fillIcons() {
  document.querySelectorAll<HTMLElement>('i[data-icon]').forEach((i) => {
    i.outerHTML = icon(i.dataset.icon as Icon)
  })
}

export const action = (id: string, name: string, glyph: Icon, style = '') =>
  `<button type="button" class="${style}" data-action="${id}">${icon(glyph)}${name}</button>`
export const smallButton = (id: string, name: string, glyph: Icon, attrs = '') =>
  `<button type="button" class="small" data-action="${id}" aria-label="${name}" title="${name}" ${attrs}>${icon(glyph)}</button>`
export const menuItem = (id: string, glyph: Icon, label: string, desc: string) =>
  `<button type="button" class="choice" data-action="${id}">${icon(glyph)}<span><strong>${label}</strong><small>${desc}</small></span>${icon('next')}</button>`
export const field = (id: string, label: string, value: string, opts = '') =>
  `<label class="field"><span>${label}</span><input name="${id}" dir="auto" value="${e(value)}" ${opts}></label>`
export const endForm = (label: string) =>
  `<div class="dialog-actions"><button type="submit" class="primary">${label}</button><button type="button" data-action="close">${t("إلغاء", "Cancel")}</button></div>`
export function options(entries: [string, string][], value: string | number) {
  return entries
    .map(
      ([key, label]) =>
        `<option value="${e(key)}" ${String(value) === key ? 'selected' : ''}>${e(label)}</option>`,
    )
    .join('')
}
export function fontOptions(font: Layout['font']) {
  return options(
    [
      [fontNames[0], t("الأميري", "Amiri")],
      [fontNames[1], t("نسخ نوتو", "Noto Naskh")],
      [fontNames[2], t("آي بي إم", "IBM Plex")],
    ],
    font,
  )
}
export const presetLabel = (key: Layout["preset"]) => t(presets[key].label, { heritage: "Traditional", study: "Classic", simple: "Simple" }[key])

export function layoutPanel(b: Pick<Book, 'layout'>) {
  const l = b.layout
  const select = (key: keyof Layout, label: string, opts: string) =>
    `<label class="field"><span>${label}</span><select data-property="${key}">${opts}</select></label>`
  function range(key: 'leading' | 'size' | 'margin', label: string, min: number, max: number, step: number) {
    return `<label class="slider"><span>${label} <output dir="ltr">${digits(l[key])}</output></span>
      <input data-property="${key}" type="range" dir="ltr" min="${min}" max="${max}" step="${step}" value="${l[key]}"></label>`
  }
  const tick = (key: 'cover' | 'toc' | 'running' | 'bibliography', label: string) =>
    `<label class="tick"><input data-property="${key}" type="checkbox" ${l[key] ? 'checked' : ''}>${label}</label>`
  return `<h3>${t("إعداد الصفحة", "Page setup")}</h3>
  <div class="presets">${Object.entries(presets)
    .map(
      ([key, p]) =>
        `<button data-preset="${key}" class="${l.preset === key ? 'active' : ''}" style="--sample:${p.color};--type:'${p.font}'">
      <span class="mini-cover">${key === 'heritage' ? '❖' : key === 'study' ? '┃' : '◇'}<b>${t("كتاب", "Book")}</b></span>${presetLabel(key as Layout["preset"])}</button>`,
    )
    .join('')}</div>
  <div class="pair">${select('font', t("خط الكتاب", "Book font"), fontOptions(l.font))}${select(
    'trim',
    t("حجم الورق", "Paper size"),
    options(
      [
        ['A5', 'A5'],
        ['A4', 'A4'],
      ],
      l.trim,
    ),
  )}</div>
  ${range('size', t("حجم الخط (نقطة)", "Font size (pt)"), 11, 23, 1)}${range('leading', t("التباعد بين السطور", "Line spacing"), 1.4, 2.5, 0.05)}
  ${range('margin', t("الهوامش (مم)", "Margins (mm)"), 12, 34, 1)}
  <hr><h4>${t("عند التصدير", "Export options")}</h4>
  ${tick('cover', t("غلاف مستقل", "Separate cover"))}${tick('toc', t("فهرس المحتويات", "Table of contents"))}${tick('running', t("ترويسة الكتاب", "Running header"))}${tick('bibliography', t("قائمة المصادر", "Bibliography"))}
  ${action('setup', t("تعديل الغلاف ورأس الصفحة", "Edit cover and running header"), 'pencil', 'outlined wide')}
  ${action('preview', t("معاينة القراءة", "Reader preview"), 'eye', 'soft wide')}`
}

export const noteForm = (n: Note, library: Note[], editing: boolean,headings?:NoteHeadings) => {
  const citeKeys = new Set<string>()
  const choices = library.flatMap((item, i) => {
    if (item.kind === 'comment' || citeKeys.has(citation(item, true))) return []
    citeKeys.add(citation(item, true))
    return [`<option value="${i}">${e(citation(item, true))}</option>`]
  })
  return `<label class="field"><span>${t('سلسلة الحاشية', 'Footnote series')}</span>
    <select name="series">${options([['', t('عادية (أرقام)', 'Standard (numbers)')], ...Object.entries(seriesLabels).map(([value,item]): [string,string] => [value, noteHeading(value as NoteSeries,headings,isEnglish()) + ' (' + item.prefix + '1, ' + item.prefix + '2, …)'])], n.series || '')}</select></label>
    <div class="pair"><label class="field"><span>${t("النوع", "Type")}</span>
    <select name="kind">${options(Object.entries(noteLabels).map(([key, label]) => [key, t(label, { comment: 'Comment', book: 'Book', verse: 'Quran verse', hadith: 'Hadith' }[key as keyof typeof noteLabels])]), n.kind)}</select></label>
    ${
      choices.length
        ? `<label class="field"><span>${t("إعادة استخدام مصدر", "Reuse a source")}</span>
    <select name="previous"><option value="">${t("اختر مصدرًا…", "Choose a source…")}</option>${choices.join('')}</select></label>`
        : ''
    }</div>
    <div data-when="book verse hadith">${field('source', t("المصدر", "Source"), n.source, 'maxlength="500"')}</div>
    <div data-when="book hadith" class="pair">${field('author', t("المؤلف", "Author"), n.author, 'maxlength="300"')}${field('edition', t("الطبعة أو الناشر", "Edition or publisher"), n.edition, 'maxlength="500"')}</div>
    <div data-when="book hadith" class="pair">${field('volume', t("الجزء", "Volume"), n.volume, 'maxlength="40"')}${field('page', t("الصفحة", "Page"), n.page, 'maxlength="40"')}</div>
    <div data-when="verse hadith">${field('number', t("الرقم", "Number"), n.number, 'maxlength="80"')}</div>
    <label class="field"><span>${t("نص الحاشية", "Footnote text")}</span><textarea dir="auto" name="text" rows="3" maxlength="50000">${e(n.text)}</textarea></label>
    <div class="sample-note" id="sample-note" aria-live="polite"><bdi id="sample-note-marker" dir="ltr"></bdi> <span id="sample-note-section"></span><span id="sample-note-text" dir="auto"></span></div>
    <div class="dialog-actions"><button type="submit" class="primary">${editing ? t("حفظ الحاشية", "Save footnote") : t("إضافة الحاشية", "Add footnote")}</button>
      <button type="button" data-action="close">${t("إلغاء", "Cancel")}</button>
      ${editing ? `<span class="spacer"></span>${action('remove-note', t("حذف", "Delete"), 'trash', 'danger')}` : ''}</div>`
}
