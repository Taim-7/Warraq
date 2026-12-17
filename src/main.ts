import { specialParagraph, type SpecialParagraph } from './author-styles.ts'
import { adjacentChapter, adjacentVolume, chapterMovement, orderIds, undoChapterOrder, volumeKey, type ChapterOrderUndo, type ChapterSide, type OrderMove } from './chapter-order.ts'
import { chapterNoteMarkers,cleanNoteHeading,noteHeading,noteHeadingLimit,seriesLabels,type NoteHeadings,type NoteSeries } from './note-series.ts'
import { showProseReview } from './prose-review-view.ts'
import { showSpelling } from './spelling-view.ts'
import { showTranslation, translationUnsaved } from './translation-view.ts'
import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection, Selection } from '@tiptap/pm/state'
import { applyPreset, citation, digits, escape as e, fontNames, presets, type Layout } from './book.ts'
import { createEditor, inspect, setFirstLineIndent, adjustBodyIndent } from './editor.ts'
import { insertDivision } from './editor-divisions.ts'
import { dividerDesigns, dividerGlyph } from './divisions.ts'
import { pagedView } from './paged-view.ts'
import {
  defaultCover,
  newProject,
  newSection,
  summarize,
  suggestVolumeCount,
  suggestVolumes,
  volumes,
  type Cover,
  type Project,
  type Section,
} from './project.ts'
import {
  $,
  action,
  endForm,
  field,
  fillIcons,
  icon,
  layoutPanel,
  menuItem,
  options,
} from './view.ts'
import { editBox, editNote, editPicture, editData, modal, dialog, openBlock, objectMoves, moveObject, toast } from './workspace.ts'
import { coverArt, coverPreview, loadImages, setupForm } from './setup-view.ts'
import { drawReader, hideReader, paperStyle, runningTitle, readerChapter, readerJump, setReaderCovers } from './reader.ts'
import type { ContextKind, Opened } from './bridge.ts'
import { headingDialog, contentsDialog, confirmRemovePassage } from './writing-tools.ts'
import { quranPicker, searchLibrary, sourceLibrary } from './source-view.ts'
import { commonPhrases, phraseGroups, initRibbon } from './ribbon.ts'
import { showManuscriptFind } from './find.ts'
import { browseIllustrations } from './illustrations-view.ts'
import { AuthorOutline } from './author-outline.ts'
import { selectManuscriptHit } from './manuscript-search.ts'
import { getLocale, isEnglish, setLocale, t } from './locale.ts'
import { showInterfaceSettings } from './ribbon-preferences.ts'
import { clampDraftZoom, draftZoom, saveDraftZoom, startAppearance, wheelZoom } from './app-preferences.ts'
import { acknowledgmentHTML, copyCreditKinds, wholeBook, type OutputScope } from './proof.ts'
import { citationPreference, numberedContentsPreference, setNumberedContentsPreference } from './publication-preferences.ts'
import type { FolioStatus, PdfBatch } from './folio-contract.ts'
import { copyFromProof } from './source-clipboard.ts'
import { importProgressView, importReport, importFailure } from './import-view.ts'
import { chooseExample, showTranslationExample } from './demo-view.ts'

document.documentElement.lang = getLocale()
document.documentElement.dir = isEnglish() ? 'ltr' : 'rtl'
const desk = window.warraq
const n = (value: number) => isEnglish() ? String(value) : digits(value)

function localizeChrome() {
  const names: [string, string, string][] = [
    ['.wordmark','مكتبتي','My library'],
    ['.book-title','إعداد الكتاب','Book setup'],
    ['#top-quick','أوامر سريعة','Quick actions'],
    ['#top-quick [data-action=save]','حفظ','Save'],
    ['#top-quick [data-action=preview]','معاينة القراءة المتصلة','Continuous reading preview'],
    ['#top-quick [data-action=write]','العودة إلى التحرير','Return to editing'],
    ['.top-end [data-action=settings]','الإعدادات','Settings'],
    ['.top-end [data-action=help]','الدليل','Help'],
    ['#ribbon','شريط أوامر الكتاب','Book ribbon'],
    ['#sidebar','جزء التنقل','Navigation pane'],
    ['#tabs','لوحات العمل','Writing tools'],
    ['.sidebar-base [data-action=backup]',t('نسخة احتياطية', "Backup"),'Backup'],
    ['.chapter-bar [data-action=toggle-sidebar]','إظهار أو إخفاء جزء التنقل','Show or hide navigation pane'],
    ['#layout-id','إعداد الصفحة','Page setup'],
    ['[data-action=minus]','تصغير','Zoom out'],
    ['#zoom','نسبة تكبير المسودة','Draft zoom percentage'],
    ['.zoom [data-action=plus]','تكبير','Zoom in'],
  ]
  for (const [selector, ar, en] of names) {
    const node = document.querySelector<HTMLElement>(selector)
    if (node?.hasAttribute('aria-label')) node.setAttribute('aria-label', t(ar,en))
    if (node?.hasAttribute('title')) node.title = t(ar,en)
  }
  for (const [selector, ar, en] of [
    ['.wordmark span','وَرّاق','Warraq'], ['#export-top span','تصدير','Export'],
    ['[data-tab=outline] span','الفصول','Chapters'], ['[data-tab=notes] span','الحواشي','Footnotes'],
    ['[data-tab=quotes] span','الاقتباسات','Quotations'], ['.sidebar-base [data-action=volumes] span','المجلدات','Volumes'],
  ]) document.querySelector(selector)!.textContent = t(ar,en)
}

localizeChrome()
startAppearance()
$('draft-mode-label').textContent = t('مسودة متصلة','Continuous draft')
$('draft-mode-label').title = t('لا حدود صفحات هنا. افتح «صفحات الطباعة» لعرض الصفحات وأرقامها.','The draft scrolls continuously. Print pages shows real page edges and numbers.')
const ribbon = initRibbon($('ribbon'))
let project: Project | undefined
let editor: Editor | undefined
let info: ReturnType<typeof inspect>
let tab: 'outline' | 'notes' | 'quotes' | 'layout' | 'find' = 'outline'
let findPane: ReturnType<typeof showManuscriptFind> | undefined
const authorOutline = new AuthorOutline()
let undoOrder:ChapterOrderUndo|undefined
let dragged: { book:string; id:string; kind:'chapter'|'volume' }|undefined
let zoom = draftZoom(),
  revision = 0,
  savedRevision = 0,
  timer = 0,
  mutableDoc = false
let saveInFlight: Promise<boolean> | undefined,
  transitioning = false
let coverDraft: Cover | undefined, volumeDraft: string[] | undefined
let readCover = false,
  exportBusy = false
const status = () => $('saved')
const reading = () => !$('print').hidden
const fieldValue = (f: FormData, key: string) => String(f.get(key) || '').trim()
function saveStatus(state: 'ok' | 'dirty' | 'failed', message = '') {
  const s = status()
  if (!message && s.dataset.status === state) return
  s.className = state === 'failed' ? 'warning' : ''
  s.dataset.status = state
  s.innerHTML =
    icon(state === 'ok' ? 'check' : state === 'failed' ? 'alert' : 'save') +
    (message ||
      (state === 'ok' ? t('محفوظ على الجهاز','Saved on this device') : state === 'failed' ? t('لم يُحفظ · اضغط للحفظ','Not saved · click to retry') : t('جارٍ الحفظ…','Saving…')))
}
function changed(doc = false) {
  revision++
  mutableDoc ||= doc
  saveStatus('dirty')
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    void flush()
  }, 410)
}
async function flush(): Promise<boolean> {
  if (!project || !editor || revision === savedRevision) return true
  clearTimeout(timer)
  if (saveInFlight) {
    const ok = await saveInFlight
    return ok && flush()
  }
  const seq = revision
  const p = structuredClone(project)
  const cs = mutableDoc ? [{ id: p.active, doc: editor.getJSON() }] : []
  saveInFlight = desk.save(p, cs).then(
    (saved) => {
      savedRevision = seq
      if (project?.id === saved.id) project.updated = saved.updated
      if (seq === revision) {
        mutableDoc = false
        saveStatus('ok')
      }
      return true
    },
    () => {
      saveStatus('failed')
      return false
    },
  )
  const ok = await saveInFlight
  saveInFlight = undefined
  return ok && (seq === revision || flush())
}
function sectionIndex(p: Project) {
  return p.chapters.findIndex((c) => c.id === p.active)
}
function titleBar() {
  if (!project) return
  document.title = project.title + ' · وَرّاق'
  $('title').textContent = project.title
  $('running').innerHTML = runningTitle(project) || '<small>'+t('رأس الصفحة','Running header')+'</small>'
  $('running-footer').textContent=project.footer||t('تذييل الصفحة','Page footer')
  $('running-footer').dataset.custom=String(!!project.footer)
  paperStyle(project, $('sheet'))
  $<HTMLSelectElement>('typeface').value = project.layout.font
  $<HTMLSelectElement>('ribbon-paper').value = project.layout.trim
  $('layout-id').textContent = project.layout.trim + ' · ' + presets[project.layout.preset].label
  const proof = document.querySelector<HTMLButtonElement>('.status-page-proof')!
  proof.querySelector('span')!.textContent = project.layout.trim + ' · ' + t('صفحات الطباعة', 'Print pages')
  proof.setAttribute('aria-label', proof.querySelector('span')!.textContent || '')
  proof.title = t('الكتابة متصلة، راجع المعاينة لترى أرقام الصفحات', 'Writing is continuous; open proof to see numbered pages')
}
function syncSelection() {
  if (!editor) return
  const { from, $from } = editor.state.selection
  let index = -1
  info.outline.forEach((h, i) => {
    if (h.position <= from) index = i
  })
  $('panel')
    .querySelectorAll<HTMLButtonElement>('[data-outline-heading]')
    .forEach((el) => {
      if (el.dataset.headingChapter === project?.active && el.dataset.outlineHeading === info.outline[index]?.uid) el.setAttribute('aria-current', 'true')
      else el.removeAttribute('aria-current')
    })
  $<HTMLSelectElement>('block').value = String(editor.getAttributes('heading').level || specialParagraph($from.parent.attrs.authorStyle) || 0)
  const pressed: Record<string, boolean> = {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    bullet: editor.isActive('bulletList'),
    numbered: editor.isActive('orderedList'),
    'first-line-indent': editor.isActive('paragraph', {firstLine:true}),
    quote: editor.isActive('blockquote'),
    'heading-2': editor.isActive('heading', { level: 2 }),
    'heading-3': editor.isActive('heading', { level: 3 }),
    ltr: $from.parent.attrs.dir === 'ltr',
    rtl: $from.parent.attrs.dir !== 'ltr',
  }
  $('ribbon')
    .querySelectorAll<HTMLButtonElement>('button[data-action]')
    .forEach((b) => {
      const a = b.dataset.action!
      if (a in pressed) b.setAttribute('aria-pressed', String(pressed[a]))
      if (a === 'undo') b.disabled = !editor?.can().undo()
      if (a === 'redo') b.disabled = !editor?.can().redo()
    })
}
let outlineBefore = ''
function noteButtons() {
  const markers = chapterNoteMarkers(info.notes.map(({note}) => note))
  return info.notes.map(({note},i) => {
    const heading = note.series && noteHeading(note.series,project?.noteHeadings,isEnglish())
    return `<div class="draft-note-line"><button type="button" data-note="${i}"><b dir="ltr">${markers[i].label}</b><span>${heading ? '<strong>' + e(heading) + '</strong> · ' : ''}${e(citation(note))}</span></button>
      ${!info.notes[i].immutable?`<button type="button" class="small note-edit-button" data-edit-note="${i}" aria-label="${e(t('تعديل الحاشية','Edit footnote')+' '+markers[i].label)}" title="${t('تعديل الحاشية','Edit footnote')}">${icon('pencil')}</button>`:''}</div>`
  }).join('')
}
function update(docChanged = true) {
  if (!editor || !project) return
  info = inspect(editor)
  const chapter = project.chapters[sectionIndex(project)]
  const h = info.outline.find((h) => h.level === 1)
  if (h && h.title !== t('عنوان بلا نص','Untitled heading')) chapter.title = h.title.slice(0, 500)
  chapter.notes = info.notes.length
  chapter.words = info.words
  $('chapter-title').textContent = chapter.title
  $('chapter-label').textContent =
    chapter.kind === 'intro'
      ? t('المقدمة','Introduction')
      : t('الفصل ','Chapter ') + n(sectionIndex(project) + 1 - Number(project.chapters[0].kind === 'intro'))
  $('counts').textContent = `${t('كلمات الفصل','Chapter words')} ${n(info.words)} · ${t('الحواشي','Footnotes')} ${n(info.notes.length)}`
  const details = JSON.stringify([
    info.outline.map((h) => h.title),
    info.notes.map((n) => n.note),
    info.quotes,
  ])
  if (outlineBefore !== details || !docChanged) {
    outlineBefore = details
    $('sheet-notes').innerHTML = noteButtons()
    if (tab !== 'find' && tab !== 'layout') side()
  }
  syncSelection()
  if (!docChanged || $('editor').querySelector('img[data-raster]:not([data-ready])'))
    void loadImages($('editor')).catch(() => toast('توجد صورة لا يمكن قراءتها في هذا الفصل.'))
  if (docChanged) {
    authorOutline.invalidate(chapter.id)
    changed(true)
    if (tab === 'find') findPane?.render()
  }
}
function side() {
  if (!project) return
  document
    .querySelectorAll<HTMLElement>('[data-tab]')
    .forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.tab === tab)))
  const panel = $('panel')
  const scroll = panel.scrollTop
  if (tab !== 'find' && findPane) { findPane.stop(); findPane = undefined }
  if (tab === 'find') {
    if (findPane?.connected()) return
    const book = project.id
    findPane = showManuscriptFind(panel,
      async (query, current) => {
        if (!await flush()) throw new Error('Could not save the current chapter.')
        if (current() && project?.id === book) return desk.searchManuscript(book, query)
      },
      () => { void desk.cancelManuscriptSearch().catch(() => {}) },
      async (hit, current) => {
        if (!current() || project?.id !== book) return
        if (project.active !== hit.chapter) await selectChapter(hit.chapter)
        if (current() && editor && project?.id === book && project.active === hit.chapter &&
            !selectManuscriptHit(editor, hit)) findPane?.render()
      },
      () => {
        openPanel('outline')
        // Closing Find removes the focused field/result. Resume writing at
        // the saved editor selection instead of leaving focus on document.body.
        if (editor?.isEditable && !reading()) editor.view.focus()
      },
    )
  } else if (tab === 'layout') {
    panel.innerHTML = layoutPanel(project)
  } else if (tab === 'quotes') {
    panel.innerHTML = `<div class="section-top"><h3>${t('اقتباسات الفصل','Chapter quotations')}</h3><span class="badge">${digits(info.quotes.length)}</span></div>
      ${action('sources', t('البحث في المصادر', "Find sources"), 'finder', 'primary wide')}${action('insert-quote', t('كتابة اقتباس يدويًا', "Write quotation manually"), 'quote', 'soft wide')}
      ${
        info.quotes
          .map(
            (q) => `<button class="quote-row" type="button" data-go-block="${q.id}">
        <small>${q.scope === 'quote' ? t('اقتباس','Quotation') : t('نص قرآني','Quran text')}${q.ref ? ' · ' + e(q.ref) : ''}</small>
        <span dir="auto">${e(q.excerpt)}</span></button>`,
          )
          .join('') ||
        '<p class="muted">تظهر الآيات والأحاديث والاقتباسات هنا. اضغط على أيٍّ منها للانتقال إليه.</p>'
      }`
  } else if (tab === 'notes') {
    panel.innerHTML = `<div class="section-top"><h3>${t('حواشي الفصل','Chapter footnotes')}</h3><span class="badge">${digits(info.notes.length)}</span></div>
      ${action('new-note', t('إدراج حاشية', "Insert footnote"), 'footnote', 'soft wide')}
      <div class="side-notes">${noteButtons()}</div>${!info.notes.length ? '<p class="muted">تظهر حواشي الفصل هنا بمجرد إدراجها.</p>' : ''}`
  } else {
    authorOutline.reset(project.id)
    if (panel.dataset.outlineProject === project.id && panel.querySelector('.chapter-list')) authorOutline.rememberTop(scroll)
    panel.dataset.outlineProject = project.id
    panel.innerHTML = authorOutline.render(project, info.outline, !!undoChapterOrder(project,undoOrder))
    panel.scrollTop = authorOutline.restoreTop()
    const id = project.id
    void authorOutline.fill(panel, project, (chapter) => desk.read(id, chapter))
    return
  }
  panel.scrollTop = scroll
}
function mount(p: Project, s: Section) {
  if (s.id !== p.active) throw new Error('Incorrect chapter returned by storage.')
  modal.close()
  editor?.destroy()
  project = p
  editor = createEditor($('editor'), s.doc)
  mutableDoc = false
  revision = savedRevision = 0
  $('welcome').hidden = true
  $('workbench').hidden = false
  for (const id of ['top-title', 'top-quick', 'export-top']) $(id).hidden = false
  titleBar()
  saveStatus('ok')
  $('viewport').scrollTop = 0
  update(false)
  editor.on('update', () => update())
  editor.on('selectionUpdate', syncSelection)
  write()
}
function openBook(opened: Opened) {
  ribbon.show('home')
  if (project?.id !== opened.project.id) {
    findPane?.stop(); findPane = undefined
    tab = 'outline'
    authorOutline.reset(opened.project.id)
    undoOrder=undefined
  }
  mount(opened.project, opened.section)
  openPanel('outline')
  if (opened.recovered) toast('فُتح جيل الحفظ السابق لأن سجلّ الحفظ الأخير غير سليم.')
}
async function exclusive(fn: () => Promise<void>) {
  if (transitioning) return
  transitioning = true
  const before = editor
  before?.setEditable(false, false)
  try {
    if (!(await flush())) {
      toast('تعذّر حفظ الفصل الحالي. أعد المحاولة قبل الانتقال.')
      return
    }
    await fn()
  } finally {
    if (editor === before) before?.setEditable(true, false)
    transitioning = false
  }
}
async function selectChapter(id: string) {
  if (!project || !editor || id === project.active || !project.chapters.some((c) => c.id === id)) return
  if (reading()) { await readerJump(id); return }
  await exclusive(async () => {
    const chapter = await desk.read(project!.id, id)
    const p = structuredClone(project!)
    p.active = id
    const saved = await desk.save(p, [])
    mount(saved, chapter)
    editor?.commands.focus('start')
  })
}
function newChapter() {
  if (!project) return
  dialog(
    t('إضافة فصل', "Add chapter"),
    `<p class="muted">${t('يظهر الفصل الجديد آخر الكتاب. تبقى المقدمة والفصول السابقة كما هي.','The new chapter goes at the end. Existing chapters are unchanged.')}</p>
    ${field('heading', t('اسم الفصل', "Chapter title"), '', 'maxlength="140" required autofocus')}
    ${endForm(t('إنشاء الفصل', "Create chapter"))}`,
    '',
    (f) =>
      exclusive(async () => {
        const title = fieldValue(new FormData(f), 'heading')
        if (!title) {
          toast('اكتب عنوانًا للفصل.')
          return
        }
        if (project!.chapters.length >= 2000) {
          toast('بلَغ المشروع حدّ الفصول المدعوم.')
          return
        }
        const chapter = newSection(title)
        const p = structuredClone(project!)
        p.active = chapter.id
        p.chapters.push(summarize(chapter, 'chapter', title))
        const saved = await desk.save(p, [chapter])
        mount(saved, chapter)
        editor?.commands.focus('end')
      }),
  )
}
function splitChapter() {
  if (!project || !editor) return
  const { $from } = editor.state.selection
  const at = $from.index(0) + ($from.depth ? 1 : 0)
  const nodes = editor.getJSON().content || []
  if (at < 1 || at >= nodes.length) {
    toast('ضع المؤشّر في الفقرة الأخيرة التي تريد إبقاءها في الفصل الأوّل.')
    return
  }
  dialog(
    t('تقسيم الفصل', "Split chapter"),
    `<p class="muted">يبقى النصّ حتى نهاية الفقرة الحالية في هذا الفصل. يبدأ فصل جديد بما يليها، مع الصور والحواشي كاملة. حدود المجلدات لا تتغيّر.</p>
    ${field('split-title', t('عنوان الجزء التالي', "Title for the next chapter"), '', 'maxlength="140" autofocus required')}
    ${endForm(t('إنشاء فصل من بقيّة النص', "Make a chapter from remaining text"))}`,
    '',
    (form) =>
      exclusive(async () => {
        const title = fieldValue(new FormData(form), 'split-title')
        if (!title) return
        if (project!.chapters.length >= 2000) {
          toast('بلَغ المشروع حدّ الفصول المدعوم.')
          return
        }
        const original: Section = { id: project!.active, doc: { type: 'doc', content: nodes.slice(0, at) } }
        const next = newSection(title)
        next.doc.content = [next.doc.content![0], ...nodes.slice(at)]
        const p = structuredClone(project!)
        p.chapters.splice(sectionIndex(p) + 1, 0, summarize(next, 'chapter', title))
        p.active = next.id
        const saved = await desk.save(p, [original, next])
        mount(saved, next)
        toast('حُفظ الفصلان دون حذف شيء من النص.')
      }),
  )
}
function write() {
  hideReader()
  $('top-quick').querySelector<HTMLButtonElement>('[data-action=write]')!.hidden = true
  $('top-quick').querySelector<HTMLButtonElement>('[data-action=preview]')!.hidden = false
}
async function preview(fromWrite = false, chapter?: string) {
  if (!project || !editor || !(await flush())) return
  const current = chapter || readerChapter() || project.active
  if (fromWrite) readCover = project.layout.cover
  if (modal.open) modal.close()
  $('top-quick').querySelector<HTMLButtonElement>('[data-action=write]')!.hidden = false
  $('top-quick').querySelector<HTMLButtonElement>('[data-action=preview]')!.hidden = true
  await drawReader(project, readCover, citationPreference(), current)
}
async function openLibraryDialog() {
  const [books, removed] = await Promise.all([desk.shelf(), desk.trashList()])
  const f = dialog(
    t('مكتبتي', "My library"),
    `<div class="pair">${action('new', t('كتاب جديد', "New book"), 'new', 'primary')}${action('restore', t('فتح نسخة محفوظة', "Restore backup"), 'folder', 'outlined')}</div>
    ${action('import-document', t('استيراد Word أو PDF', 'Import Word or PDF'), 'folder', 'outlined wide')}
    <p class="muted">${t('كتبك على هذا الجهاز. يمكنك استعادة الكتب من المحذوفات.', 'Your books are on this device. You can restore books from Trash.')}</p>
    <div class="shelf">${books.map((p) => `<div class="library-entry"><button class="book-row" type="button" data-open="${p.id}" ${p.damaged ? 'disabled' : ''}>
      ${icon('book')}<span><strong>${e(p.title)}</strong><small>${n(p.chapters.length)} ${t('فصل','chapters')} · ${e(p.author || t('بلا مؤلف','No author'))}</small></span></button>
      <button class="outlined" type="button" data-recover-book="${p.id}">${t('نسخة من الحفظ السابق…','Recover previous copy…')}</button>
      <button class="outlined" type="button" data-trash-book="${p.id}" aria-label="${e(t('نقل إلى المحذوفات: ', 'Move to Trash: ') + p.title)}">${t('نقل إلى المحذوفات…','Move to Trash…')}</button></div>`).join('') || `<p class="muted">${t('لا توجد كتب في المكتبة.', 'No books in the library.')}</p>`}</div>
    <div class="library-trash-link">${action('book-trash',t('المحذوفات','Trash')+' · '+n(removed.length),'trash','outlined')}</div>
    <div class="pair">${action('sample', t('فتح مثال جاهز', "Open an example"), 'bookText', 'outlined')}${project ? action('backup', t('نسخة احتياطية', "Backup"), 'backup', 'outlined') : ''}</div>`,
    'my-library',
  )
  f.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-trash-book],[data-recover-book]')
    if (!b) return
    const id = b.dataset.trashBook || b.dataset.recoverBook
    if (b.dataset.recoverBook) {
      dialog(t('استعادة الحفظ السابق؟','Recover the previous save?'),
        `<p>${t('سيُنشأ كتاب منفصل من آخر حفظ سابق سليم بالكامل. لن يتغير الكتاب الأصلي. لا تتضمن النسخة التعديلات الأحدث أو مسودات الترجمة المنفصلة.', 'Make a separate book from the previous save, only if it is intact. The original stays untouched. The copy will not include newer edits or separate translation drafts.')}</p>
        <div class="pair">${action('library',t('رجوع','Back'),'next','outlined')}<button type="submit" class="primary">${t('إنشاء نسخة مستعادة','Create recovered copy')}</button></div>`, '', () => exclusive(async () => {
          try { openBook(await desk.recoveryCopy(id!)) }
          catch { toast(t('لم يُعثر على حفظ سابق سليم، أو تعذّر نسخه. بقي الأصل دون تغيير.', 'No intact previous save could be copied. The original was left unchanged.')) }
        }))
      return
    }
    const book = books.find((p) => p.id === id)
    if (!book) return
    const confirmation = dialog(t('نقل الكتاب إلى المحذوفات؟', 'Move book to Trash?'),
      `<p><strong dir="auto">${e(book.title)}</strong></p>
       <p>${t('يمكن استعادة الكتاب من مكتبتي ← الكتب المحذوفة. لن تُمسّ الملفات الأصلية أو النسخ الاحتياطية.', 'You can restore it from My library → Book Trash. Original files and backups are not touched.')}</p>
       <div class="pair">${action('library',t('رجوع','Back'),'next','outlined')}<button class="primary" type="submit">${t('نقل الكتاب', 'Move book')}</button></div>`, '',
      () => exclusive(async () => {
        const active = project?.id === book.id
        await desk.moveBook(book.id, false)
        if (active) {
          // Flush completed before the move. Disable the obsolete editor until navigation finishes.
          editor?.destroy()
          editor = undefined
          project = undefined
          await welcome()
          await openLibraryDialog()
        } else await openLibraryDialog()
        toast(t('نُقل الكتاب إلى المحذوفات.', 'Book moved to Trash.'))
      }))
    confirmation.querySelector<HTMLButtonElement>('[data-action=library]')?.focus()
  }
}
async function openBookTrash(focusId?: string) {
  const items = await desk.trashList()
  const f = dialog(t('المحذوفات','Trash'),`
    <p class="muted">${t('يمكنك استعادة الكتاب أو حذف نسخة ورّاق من هذا الجهاز. لا يتأثر ملف الاستيراد أو النسخ الاحتياطية التي حفظتها.', 'Restore a book or delete Warraq’s copy from this device. Imported originals and exported backups are not touched.')}</p>
    <div class="shelf trash-list">${items.length ? items.map(p=>`<div class="library-entry">
      <div><strong dir="auto">${e(p.title)}</strong>${p.damaged ? '<small dir="ltr">'+e(p.id)+'</small>' :
        '<small>'+n(p.chapters.length)+' '+t('فصل','chapters')+'</small>'}</div>
      <button type="button" class="outlined" data-restore-book="${p.id}" aria-label="${e(t('استعادة: ','Restore: ')+p.title)}">${t('استعادة','Restore')}</button>
      <button type="button" class="text-danger" data-delete-book="${p.id}" aria-label="${e(t('حذف نهائي: ','Permanently delete: ')+p.title)}">${t('حذف نهائي…','Delete permanently…')}</button>
    </div>`).join('') : '<p class="muted">'+t('المحذوفات فارغة.','Trash is empty.')+'</p>'}</div>
    <div class="dialog-actions">${action('library',t('العودة إلى مكتبتي','Back to My library'),'prev','outlined')}</div>
  `,'book-trash')
  if (focusId) f.querySelector<HTMLButtonElement>('[data-restore-book="'+CSS.escape(focusId)+'"]')?.focus()
  f.onclick = (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-restore-book],[data-delete-book]')
    const book = items.find(item=>item.id === (button?.dataset.restoreBook || button?.dataset.deleteBook))
    if (!button || !book) return
    if (button.dataset.restoreBook) {
      button.disabled = true
      safe(async () => {
        try {
          await desk.moveBook(book.id,true)
          await openBookTrash()
          toast(t('عاد الكتاب إلى مكتبتي.','Book restored to My library.'))
        } finally { button.disabled = false }
      })
      return
    }
    const word = t('حذف','DELETE')
    const confirm = dialog(t('حذف الكتاب نهائيًا؟','Permanently delete this book?'),`
      <p><strong dir="auto">${e(book.title)}</strong></p>
      <p>${t('لن تستطيع إعادته إلى مكتبتي. سيُحذف النص والحواشي والصور ومسودات الترجمة المخزنة داخل نسخة ورّاق وحدها.', 'This cannot be undone. It removes the manuscript, notes, pictures and translation drafts inside the Warraq copy only.')}</p>
      ${field('purge-word',t('اكتب «حذف» للتأكيد','Type DELETE to confirm'), '', 'dir="auto" required maxlength="10" spellcheck="false" autocomplete="off"')}
      <div class="dialog-actions"><button type="button" data-trash-return autofocus>${t('إلغاء','Cancel')}</button>
        <button type="submit" class="danger" disabled>${t('احذف نهائيًا','Delete permanently')}</button></div>
    `,'trash-confirm',async form => {
      const typed = form.querySelector<HTMLInputElement>('[name=purge-word]')!
      if (typed.value !== word) return
      const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!
      submit.disabled = true
      try {
        await desk.deleteTrashedBook(book.id,typed.value)
        await openBookTrash()
        toast(t('حُذفت نسخة ورّاق نهائيًا.','The Warraq copy was permanently deleted.'))
      } catch {
        if (modal.contains(form)) {
          submit.disabled = typed.value !== word
          toast(t('تعذّر إكمال الحذف. افحص المحذوفات والنسخة الاحتياطية.', 'Could not complete deletion. Check Trash and your separate backup.'))
        }
      }
    })
    const typedField = confirm.querySelector<HTMLInputElement>('[name=purge-word]')!
    typedField.oninput = () => { confirm.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = typedField.value !== word }
    confirm.querySelector<HTMLButtonElement>('[data-trash-return]')!.onclick = () => safe(()=>openBookTrash(book.id))
  }
}
async function welcome(problem = false) {
  hideReader()
  $('workbench').hidden = true
  for (const id of ['top-title', 'top-quick', 'export-top']) $(id).hidden = true
  const books = await desk.shelf()
  $('welcome').hidden = false
  $('welcome').innerHTML =
    `<div class="welcome-visual">${coverArt({ title: 'دفتر الفوائد', subtitle: 'في القراءة وتقييد العلم', author: 'وَرّاق' }, defaultCover)}</div>
    <section class="welcome-main"><div class="eyebrow"><span class="welcome-dot"></span> ${t('محرّر كتب عربي · Windows','Arabic book editor · Windows')}</div>
      <h1>${t('اكتب كتابك العربي','Write your Arabic book')}</h1>
      <p>${t('اكتب الفصول، وأضف الحواشي والمصادر، ثم صدّر نسخة Word أو PDF. يبقى الكتاب على جهازك.','Write chapters, add footnotes and sources, and export a Word or PDF copy. Your book stays on your device.')}</p>
      ${problem ? `<p class="storage-info">${t('تعذّر فتح آخر حفظ. في مكتبتي، جرّب استعادة نسخة من الحفظ السابق أو افتح نسخة احتياطية.', 'The latest save could not be opened. In My library, try recovering a previous copy or open a backup.')}</p>` : ''}
      <div class="welcome-buttons">${action('new', t('كتاب جديد', "New book"), 'plus', 'primary')}
        ${action('import-document', t('استيراد Word أو PDF', 'Import Word or PDF'), 'docx', 'outlined')}</div>
      <p class="welcome-import-hint">${t('الاستيراد ينشئ نسخة قابلة للتحرير، ويُبقي ملفك الأصلي كما هو.','Import creates an editable copy and leaves your original file alone.')}</p>
      ${
        books.length
          ? `<div class="welcome-list"><h3>${t('المكتبة','Library')}</h3>${books
              .slice(0, 4)
              .map(
                (b) =>
                  `<button type="button" class="book-row" data-open="${b.id}" ${b.damaged ? 'disabled' : ''}>${icon('book')} <span><strong>${e(b.title)}</strong><small>${n(b.chapters.length)} ${t('فصل','chapters')}</small></span></button>`,
              )
              .join('')}</div>`
          : ''
      }
      <div class="welcome-other">
        ${action('library', t('مكتبتي','My library'),'folder','quiet')}
        ${action('restore', t('فتح نسخة احتياطية', "Restore backup"), 'restore', 'quiet')}
        ${action('sample', t('افتح مثالًا جاهزًا', "Try an example"), 'eye', 'quiet')}
      </div>
    </section>`
}
function editRunning(part:'header'|'footer'='header', returnToProof=false) {
  const book=project
  if (!book||transitioning) return
  if (modal.open) modal.close()
  dialog(t('رأس الصفحة وتذييلها','Header and footer'),''
    + '<p class="muted">'+t('تتكرر هذه البيانات في صفحات الطباعة، لا الغلاف. يبقى رقم الصفحة آليًا.',
      'These repeat on printed body pages, not the cover. The page number remains automatic.')+'</p>'
    + field('running-header',t('نص الرأس','Header text'),book.header,'maxlength="180" '+(part==='header'?'autofocus':''))
    + '<label><input name="show-running" type="checkbox" '+(book.layout.running?'checked':'')+'> '
    + t('إظهار رأس الصفحة (عنوان الكتاب إن خلا الحقل)','Show running header (book title if blank)')+'</label>'
    + field('running-footer',t('نص التذييل (اختياري)','Footer text (optional)'),book.footer||'','maxlength="180" '+(part==='footer'?'autofocus':''))
    + endForm(t('حفظ','Save')),'page-furniture',
  async(form)=>{
    if (transitioning||project?.id!==book.id) return
    const data=new FormData(form), footer=fieldValue(data,'running-footer')
    const controls=Array.from(modal.querySelectorAll<HTMLInputElement|HTMLButtonElement>('input:enabled,button:enabled'))
    const current=()=>modal.open&&modal.contains(form)
    const keepOpen=(event:Event)=>event.preventDefault()
    let committed=false
    for (const control of controls) control.disabled=true
    form.setAttribute('aria-busy','true')
    modal.addEventListener('cancel',keepOpen)
    try {
      await exclusive(async()=>{
        if (project?.id!==book.id||!current()) return
        // Commit only the metadata after flushing prose, and never advertise a
        // new heading while the old modal still blocks the next draft region.
        const next=structuredClone(project)
        next.header=fieldValue(data,'running-header')
        if (footer) next.footer=footer
        else delete next.footer
        next.layout.running=data.has('show-running')
        project=await desk.save(next,[])
        committed=current()
        if (committed) modal.close()
        titleBar()
      })
    } catch {
      if (current()) toast(t('تعذّر حفظ إعدادات الصفحة.','Page settings were not saved.'))
    } finally {
      modal.removeEventListener('cancel',keepOpen)
      for (const control of controls) control.disabled=false
      form.removeAttribute('aria-busy')
      if (current()) form.querySelector<HTMLElement>('[autofocus]')?.focus()
    }
    if (committed&&!modal.open) {
      if (returnToProof) await run('page-proof')
      else if (reading()) await preview()
    }
  })
}
function noteHeadingDialog() {
  const book=project
  if (!book||transitioning||modal.open) return
  const families=Object.keys(seriesLabels) as NoteSeries[]
  dialog(t('عناوين مجموعات الحواشي','Footnote section titles'),
    '<p>'+t('تظهر هذه العناوين فوق الحواشي في صفحات PDF التي تستعملها. اترك حقلًا فارغًا للعنوان الأصلي. لا تتغير رموز الحواشي أو أرقامها.',
      'Use these headings on PDF pages with these notes. Leave a field empty for its default title. Note letters and numbering do not change.')+'</p>'+
    families.map(key=>field('note-heading-'+key,noteHeading(key,undefined,isEnglish())+' ('+seriesLabels[key].prefix+')',
      book.noteHeadings?.[key]||'',`maxlength="${noteHeadingLimit}" dir="auto" placeholder="${e(noteHeading(key,undefined,isEnglish()))}"`)).join('')+
    endForm(t('حفظ العناوين','Save headings')),'note-heading-dialog',async form=>{
      const data=new FormData(form), headings:NoteHeadings={}
      for (const key of families) {
        const value=data.get('note-heading-'+key)
        if (typeof value==='string'&&value.trim()) {
          const cleaned=cleanNoteHeading(value)
          if (!cleaned) {toast(t('اكتب عنوانًا قصيرًا بلا رموز تحكّم أو أسطر إضافية.','Use a short, single-line title without control characters.'));return}
          headings[key]=cleaned
        }
      }
      await exclusive(async()=>{
        if(project?.id!==book.id||!modal.open||!modal.contains(form))return
        const next=structuredClone(project)
        if(Object.keys(headings).length) next.noteHeadings=headings
        else delete next.noteHeadings
        project=await desk.save(next,[])
        if (modal.contains(form)) modal.close()
        update(false)
        toast(t('حُفظت عناوين الحواشي.','Footnote section titles saved.'))
      })
    })
}
function setup(isNew: boolean) {
  const seed = isNew ? newProject().project : project!
  if (isNew) seed.title = ''
  coverDraft = structuredClone(seed.cover)
  const populate = (form: HTMLFormElement) => {
    const a = new FormData(form)
    const b = {
      title: fieldValue(a, 'title'),
      author: fieldValue(a, 'author'),
      subtitle: fieldValue(a, 'subtitle'),
    }
    return coverPreview(b, coverDraft!).catch(() => toast('تعذّر عرض صورة الغلاف.'))
  }
  const f = dialog(
    isNew ? t('إعداد كتاب جديد', "New book setup") : t('الغلاف وإعداد الكتاب', "Cover and book setup"),
    setupForm(seed, coverDraft, isNew),
    'setup',
    async (form) => {
      const d = new FormData(form),
        c = structuredClone(coverDraft!)
      const fields = {
        title: fieldValue(d, 'title') || t('كتاب بلا عنوان', "Untitled book"),
        author: fieldValue(d, 'author'),
        subtitle: fieldValue(d, 'subtitle'),
        header: fieldValue(d, 'header'),
        cover: c,
      }
      const trim = fieldValue(d, 'trim') === 'A4' ? 'A4' : 'A5'
      if (isNew)
        await exclusive(async () => {
          const made = newProject(fields)
          made.project.layout.trim = trim
          const saved = await desk.save(made.project, made.sections)
          ribbon.show('home')
          mount(saved, made.sections[0])
          openPanel('outline')
          editor?.commands.focus('end')
        })
      else if (project) {
        Object.assign(project, fields)
        project.layout.trim = trim
        titleBar()
        changed()
        if (await flush()) {
          modal.close()
          if (reading()) await preview()
        } else toast('بقيت الإعدادات في الذاكرة. تعذّر حفظها على الجهاز.')
      }
    },
  )
  f.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement
    if (el.name === 'color') coverDraft!.color = el.value
    if (['color', 'title', 'author', 'subtitle'].includes(el.name)) void populate(f)
  })
  f.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!button) return
    const { coverTemplate, coverColor, action: key } = button.dataset
    if (coverTemplate && Object.hasOwn(presets, coverTemplate)) {
      coverDraft = {
        template: coverTemplate as Cover['template'],
        color: presets[coverTemplate as Cover['template']].color,
      }
    } else if (coverColor) coverDraft!.color = coverColor
    else if (key === 'clear-cover') delete coverDraft!.image
    else if (key === 'choose-cover') {
      button.disabled = true
      try {
        const picked = await desk.image()
        if (!picked || !modal.contains(f) || !modal.open) return
        coverDraft!.image = picked
      } catch {
        toast('تعذّر تحميل غلاف PNG أو JPEG.')
        return
      } finally {
        button.disabled = false
      }
    } else return
    ;(f.elements.namedItem('color') as HTMLInputElement).value = coverDraft!.color
    await populate(f)
  })
  void populate(f)
}

function volumeEditor() {
  if (!project) return
  const p = project
  volumeDraft = [...p.starts]
  const count = volumes(p).length
  const canSplit = p.chapters.length >= 2
  const form = dialog(
    t('توزيع الكتاب على مجلدات', "Organise book into volumes"),
    `<p class="muted">${t('تقسيم الكتاب يضع حدودًا عند أوائل الفصول. لا ينقل النصّ ولا يغيّر الحواشي. الأعداد أدناه كلمات للتقدير وليست صفحات مطبوعة.','Volumes start on chapter boundaries. The text and footnotes stay in place. Counts are words, not printed pages.')}</p>
    <div class="volume-controls"><label class="field"><span>${t('عدد المجلدات المقترح','Suggested number of volumes')}</span><input name="count" type="number" min="1" max="${Math.min(p.chapters.length, 100)}" value="${count}"></label>
      <button class="outlined" type="button" id="suggest-volumes" ${canSplit ? '' : 'disabled'}>${t('اقتراح توزيع','Suggest boundaries')}</button></div>
    <div class="volume-controls"><label class="field"><span>${t('عدد الكلمات التقريبي لكل مجلد','Approximate words per volume')}</span>
      <input name="target" type="number" min="1" max="1000000" step="1" value="50000" aria-label="كلمات المجلد المستهدفة"></label>
      <button class="outlined" type="button" id="target-volumes" ${canSplit ? '' : 'disabled'}>${t('اقترح عدد المجلدات','Suggest volume count')}</button></div>
    <div id="volume-warning" class="muted"></div>
    <div class="volume-grid"><div><h3>${t('ابدأ مجلدًا عند…','Start a volume at…')}</h3>
      ${p.chapters
        .map(
          (
            c,
            i,
          ) => `<label class="tick"><input type="checkbox" data-boundary="${c.id}" ${i === 0 ? 'checked disabled' : volumeDraft!.includes(c.id) ? 'checked' : ''}>
        <bdi>${e(c.title)}</bdi></label>`,
        )
        .join('')}</div>
      <div><h3>${t('معاينة التوزيع','Volume preview')}</h3><div id="volume-estimates"></div></div></div>
    ${endForm(t('حفظ توزيع المجلدات', "Save volume boundaries"))}`,
    'volumes',
    async () => {
      p.starts = p.chapters
        .filter((_, i) => i > 0)
        .map((c) => c.id)
        .filter((id) => volumeDraft!.includes(id))
        .slice(0, 99)
      changed()
      if (!(await flush())) {
        toast('تعذّر حفظ تقسيم المجلدات.')
        return
      }
      modal.close()
      side()
      if (reading()) await preview()
      toast('حُفظ توزيع المجلدات. لم يتغيّر النص.')
    },
  )
  function estimate() {
    const groups = volumes({ chapters: p.chapters, starts: volumeDraft! })
    $('volume-estimates').innerHTML = groups
      .map(
        (
          v,
        ) => `<div class="volume-range"><strong>${t('المجلد','Volume')} ${n(v.number)}</strong> · ${n(v.words)} ${t('كلمة','words')}
      <span>${e(v.chapters[0].title)}${v.chapters.length > 1 ? ' ← ' + e(v.chapters.at(-1)!.title) : ''}</span></div>`,
      )
      .join('')
    const target = Number((form.elements.namedItem('target') as HTMLInputElement).value)
    const long = p.chapters.find((c) => target > 0 && c.words > target)
    $('volume-warning').textContent = long
      ? 'الفصل «' + long.title + '» أطول من السعة المستهدفة. يُترك كاملًا.'
      : ''
    form
      .querySelectorAll<HTMLInputElement>('[data-boundary]:not(:disabled)')
      .forEach((el) => (el.checked = volumeDraft!.includes(el.dataset.boundary!)))
  }
  $('target-volumes').onclick = () => {
    const target = Number((form.elements.namedItem('target') as HTMLInputElement).value)
    const count = suggestVolumeCount(p.chapters, target)
    ;(form.elements.namedItem('count') as HTMLInputElement).value = String(count)
    volumeDraft = suggestVolumes(p.chapters, count)
    estimate()
    toast(t('هذا اقتراح حسب الكلمات. لا تتغيّر الحدود حتى تحفظها.', 'This suggestion uses word counts. Nothing changes until you save.'))
  }
  $('suggest-volumes').onclick = () => {
    const value = Number((form.elements.namedItem('count') as HTMLInputElement).value)
    volumeDraft = suggestVolumes(p.chapters, value)
    estimate()
    toast('هذا اقتراح فقط. راجع الحدود ثم طبّقها.')
  }
  form.addEventListener('change', (event) => {
    const el = event.target as HTMLInputElement
    if (!el.dataset.boundary) return
    const id = el.dataset.boundary
    if (!el.checked) volumeDraft = volumeDraft!.filter((x) => x !== id)
    else if (volumeDraft!.length < 99 && !volumeDraft!.includes(id)) volumeDraft!.push(id)
    estimate()
  })
  estimate()
}
function exportDialog() {
  if (!project) return
  const many = volumes(project).length > 1
  const f = dialog(
    t('تصدير الكتاب','Export book'),
    `<p class="muted">${t('الافتراضي هو الكتاب كله، بجميع مجلداته وفصوله.', 'The default is the whole book, including all volumes and chapters.')}</p>` +
    menuItem('word-book', 'docx', t('الكتاب كله · Word','Whole book · Word'), t('ملف واحد. تبقى الحواشي أسفل صفحاتها.', 'One editable file with native footnotes.')) +
    menuItem('pdf', 'download', t('الكتاب كله · PDF','Whole book · PDF'), t('ملف واحد مرتب بالمجلدات، والفهرس في آخره.', 'One paginated file in volume order, with contents at the end.')) +
    menuItem('page-range','download',t('أوراق محدّدة · PDF','Selected sheets · PDF'),
      t('اختر الأرقام الفعلية من صفحات الطباعة.','Choose physical page numbers from Print pages.')) +
    (many ? menuItem('pdf-volumes', 'library', t('كل مجلد في ملف PDF منفصل', 'Separate PDF for each volume'), t('عملية واحدة. غلاف وفهرس في نهاية كل ملف بحسب إعدادات الكتاب.', 'One operation. Each file has its own cover and end contents if enabled.')) : '') +
    (project.layout.toc ? `<label class="tick export-folios"><input type="checkbox" id="pdf-contents-folios" ${numberedContentsPreference() ? 'checked' : ''}> ${t('أرقام الصفحات في فهرس PDF (أبطأ)', 'Page numbers in PDF contents (slower)')}</label>` : '') +
    `<details class="partial-exports"><summary>${t('تصدير فصل أو مجلد فقط', 'Export only a chapter or volume')}</summary>
      ${menuItem('word-chapter', 'docx', t('الفصل الحالي · Word','Current chapter · Word'), t('لا يُصدّر بقية الكتاب.','Excludes the rest of the book.'))}
      ${menuItem('pdf-chapter', 'download', t('الفصل الحالي · PDF','Current chapter · PDF'), t('لا يُصدّر بقية الكتاب.','Excludes the rest of the book.'))}
      ${many ? menuItem('word-volume', 'docx', t('المجلد الحالي · Word','Current volume · Word'), t('يغطي فصول هذا المجلد فقط.','Includes only the chapters in this volume.')) + menuItem('pdf-volume', 'download', t('المجلد الحالي · PDF','Current volume · PDF'), t('يغطي فصول هذا المجلد فقط.','Includes only the chapters in this volume.')) : ''}
     </details>` +
    menuItem('backup', 'backup', t('نسخة المشروع الاحتياطية','Project backup'), t('نسخة ورّاق قابلة للاستعادة، لا ملف للنشر.','Restorable Warraq project, not a publication file.')),
  )
  const numbered = f.querySelector<HTMLInputElement>('#pdf-contents-folios')
  if (numbered) numbered.onchange = () => setNumberedContentsPreference(numbered.checked)
}
function signs() {
  dialog(
    t('عبارات ورموز', 'Phrases and symbols'),
    phraseGroups.map(group => `<section class="phrase-catalog"><h3>${group.label}</h3>
      <div class="signs">${group.keys.map(key => `<button type="button" dir="rtl" data-action="${key}">${e(commonPhrases[key])}</button>`).join('')}</div>
    </section>`).join('') +
    `<section class="phrase-catalog"><h3>${t('رموز وعلامات','Symbols and punctuation')}</h3>
      <div class="signs">${['﴿…﴾','«…»','۞','،','؛','؟'].map(ch=>`<button type="button" data-sign="${ch}">${ch}</button>`).join('')}</div>
      <p class="muted">${t('ظلّل نصًّا ثم اختر القوسين لوضعهما حوله.','Select text before choosing a pair of brackets to wrap it.')}</p></section>`,
  )
}
function insertSign(ch: string) {
  if (!editor || reading() || transitioning || !editor.isEditable) return
  const { from, to } = editor.state.selection
  modal.close()
  if (ch.includes('…')) {
    const tr = editor.state.tr.insertText(ch[2], to).insertText(ch[0], from)
    editor.view.dispatch(tr)
    if (from === to) editor.commands.setTextSelection(from + 1)
  } else editor.commands.insertContent({ type: 'text', text: ch })
  editor.commands.focus()
}
function insertPhrase(phrase: string) {
  if (!editor || !editor.isEditable || reading() || transitioning) return
  const { $to, to } = editor.state.selection
  if (!$to.parent.isTextblock) {
    toast(t('ضع المؤشر داخل فقرة لإدراج العبارة.','Place the cursor in a paragraph to insert the phrase.'))
    return
  }
  if (modal.open) modal.close()
  const n = $to.parentOffset
  const prev = $to.parent.textBetween(Math.max(0, n - 1), n)
  const after = $to.parent.textBetween(n, Math.min(n + 1, $to.parent.content.size))
  const word = (s: string) => /[\p{L}\p{M}\p{N}]/u.test(s)
  const text = (word(prev) ? ' ' : '') + phrase + (word(after) ? ' ' : '')
  const tr = closeHistory(editor.state.tr).insertText(text, to, to)
  editor.view.dispatch(tr)
  editor.chain().setTextSelection(to + text.length).focus().run()
}
function openPanel(which: typeof tab) {
  $('sidebar').hidden = false
  tab = which
  side()
  syncSelection()
}
function applyAuthorHeading(level: 2 | 3 | 4 | SpecialParagraph | 0) {
  const ed = editor
  if (!ed || !ed.isEditable || reading() || modal.open) return
  const { $from, $to } = ed.state.selection
  if (!$from.parent.isTextblock || $from.parent !== $to.parent ||
      ($from.depth === 1 && $from.index(0) === 0 && $from.parent.type.name === 'heading' && $from.parent.attrs.level === 1)) {
    toast(t('اختر فقرة واحدة غير عنوان الفصل.','Select one paragraph other than the chapter title.'))
    return
  }
  ed.view.dispatch(closeHistory(ed.state.tr))
  if (typeof level==='string'||level===0) {
    const attrs={authorStyle:typeof level==='string'?level:null}
    if ($from.parent.type.name==='paragraph') ed.commands.updateAttributes('paragraph',attrs)
    else ed.chain().setParagraph().updateAttributes('paragraph',attrs).run()
  } else ed.commands.setHeading({level})
  // Tiptap's focus command waits for an animation frame. Return the actual
  // typing focus in this handler so a quick Enter cannot land on the ribbon.
  ed.view.focus()
}
async function jumpAuthorHeading(chapter: string, uid: string) {
  const book = project?.id
  if (project?.active !== chapter) await selectChapter(chapter)
  if (project?.id !== book || project?.active !== chapter) return
  const target = info.outline.find((h) => h.uid === uid)
  if (target) go(target.position + 1)
}
function go(pos: number) {
  if (!editor) return
  editor.chain().focus().setTextSelection(pos).scrollIntoView().run()
}
function help() {
  dialog(
    t('كيف تبدأ؟', "Warraq help"),
    `<div class="guide">
    <p><strong>${t('الكتابة:', 'Writing:')}</strong> ${t('نسّق النص من الصفحة الرئيسية. استعمل Ctrl+F للبحث بجانب الصفحة. انقر بزر الفأرة الأيمن أو استعمل Shift+F10 لخيارات الفصل أو العنصر.', 'Format text from Home. Use Ctrl+F to search beside the page. Right-click or press Shift+F10 for chapter and object options.')}</p>
    <p><strong>${t('القراءة والتصدير:', 'Reading and export:')}</strong> ${t('تستمر المعاينة إلى آخر الكتاب. PDF وWord للكتاب كله افتراضيًا. اختر فصلًا أو مجلدًا فقط من خيارات التصدير الجزئي.', 'Preview scrolls through the whole book. PDF and Word export the full book by default. Choose a single chapter or volume explicitly.')}</p>
    <p><strong>${t('المصادر:', 'Sources:')}</strong> ${t('من «مراجع»، افتح القرآن أو السنة للتصفّح والبحث، أو مكتبة الكتب لكتب الشاملة وكتبك واقتباساتك. ظلّل الكلمات لإدراج مقتطف.', 'In References, open Qur’an or Sunnah to browse and search, or Book library for Shamela, imported books, and your quotations. Highlight words to insert an excerpt.')}</p>
    <p><strong>${t('على جهازك:', 'On your device:')}</strong> ${t('Ctrl+S للحفظ وCtrl+Shift+S للنسخة الاحتياطية. لا يُرسل النص إلى خدمة. احتفظ بنسخة مستقلة قبل الترقية.', 'Ctrl+S saves and Ctrl+Shift+S backs up. No service receives your text. Keep a separate backup before upgrading.')}</p>
    <p><strong>${t('الاستيراد:', 'Import:')}</strong> ${t('يُنشئ استيراد Word أو PDF كتابًا جديدًا قابلًا للتحرير. لا يُستورد شكل الصفحة بالكامل، وPDF المصوّر يحتاج إلى تحويله إلى نص أولًا.', 'Word or selectable-text PDF imports create a separate editable book. Page layout is not reproduced, and scans need OCR first.')}</p>
    <p class="muted">${t('ورّاق لسطح المكتب', 'Warraq Desktop')} · ${e(document.querySelector<HTMLMetaElement>('meta[name=warraq-version]')?.content || '')}</p>
    ${action('source-ack', t('إقرار بمصادر النصوص','Source acknowledgements'), 'bookText', 'outlined')}
    ${action('licenses', t('تراخيص الخطوط والمكوّنات','Font and component licenses'), 'bookText', 'outlined')}
  </div>`,
    'help',
  )
}
function panelInput(el: HTMLInputElement | HTMLSelectElement) {
  if (!project || transitioning) return
  const key = el.dataset.property
  if (!key) return
  const value = el.value
  const l = project.layout
  if (key === 'font' && fontNames.includes(value as Layout['font'])) l.font = value as Layout['font']
  if (key === 'trim' && (value === 'A4' || value === 'A5')) l.trim = value
  if (key === 'size' || key === 'leading' || key === 'margin') {
    l[key] = Number(value)
    el.closest('label')?.querySelector('output')?.replaceChildren(digits(value))
  }
  if (key === 'cover' || key === 'toc' || key === 'running' || key === 'bibliography')
    l[key] = (el as HTMLInputElement).checked
  titleBar()
  changed()
}
async function runExport(fn: () => Promise<boolean>, print = false, success?: () => string) {
  if (exportBusy) return
  exportBusy = true
  const button = $<HTMLButtonElement>('export-top')
  const label = button.querySelector('span')
  const before = label?.textContent
  if (label) label.textContent = t('يجري التصدير…', 'Exporting…')
  button.setAttribute('aria-busy', 'true')
  button.disabled = true
  try {
    if (!(await flush())) {
      toast('تعذّر حفظ الفصل. أعد الحفظ قبل التصدير.')
      return
    }
    if (modal.open) modal.close()
    toast('جارٍ إعداد النسخة…')
    const did = await fn()
    if (did) toast(success ? success() : print ? t('أُرسل الكتاب إلى الطابعة.', 'Book sent to the printer.') : t('حُفظت النسخة إلى الملف الذي اخترته.','Saved to the file you chose.'))
  } catch (error) {
    if (String(error).includes('Export size limit')) toast(t('الكتاب أكبر من حد التصدير في ملف واحد. جرّب تصدير كل مجلد منفردًا.', 'This book exceeds the single-file export limit. Choose a volume explicitly.'))
    else if (String(error).includes('PAGE_NOTE_LAYOUT')) toast(print
      ? t('للحفاظ على مواضع الحواشي المخصّصة، اطبع نسخة PDF المتحقّقة.','Print the verified PDF to preserve the typed notes on their sheets.')
      : t('تعذّر وضع الحاشية المخصّصة في صفحتها. لم يُحفظ ملف ناقص. جرّب تقسيم الفقرة أو التصدير إلى Word.',
        'A typed note could not stay on its page. No partial file was saved. Split the paragraph or use Word.'))
    else if (/illustration is missing|Incomplete book snapshot/i.test(String(error))) toast(t('ينقص ملف الكتاب فصل أو صورة. لم يُكتب ملف ناقص.', 'A chapter or illustration is unavailable. No partial export was saved.'))
    else throw error
  } finally {
    exportBusy = false
    button.disabled = false
    button.removeAttribute('aria-busy')
    if (label && before !== undefined) label.textContent = before
  }
}
async function showContents() {
  if (!project || !(await flush())) {
    toast('احفظ الكتاب قبل فتح الفهرس.')
    return
  }
  const id = project.id
  const rows = await desk.contents(id)
  if (project?.id !== id) return
  contentsDialog(
    project,
    rows,
    reading(),
    async (on, depth) => {
      if (!project || project.id !== id || reading()) return false
      project.layout.toc = on
      project.layout.tocDepth = depth
      changed()
      return flush()
    },
    (chapter, heading) =>
      safe(async () => {
        if (reading()) { await readerJump(chapter, heading); return }
        if (chapter !== project?.active) await selectChapter(chapter)
        if (chapter !== project?.active || !editor) return
        const matching = heading ? info.outline.find((h) => h.uid === heading) : info.outline[0]
        if (matching) go(matching.position + 1)
      }),
  )
}
function removeChapter(id: string) {
  const p = project
  const c = p?.chapters.find((ch) => ch.id === id)
  if (!c || !p || p.chapters.length < 2) return
  dialog(
    t('نقل الفصل إلى المحذوفات؟', "Move chapter to Trash?"),
    `<p>سيُزال «${e(c.title)}» من مخطط الكتاب والصادرات. يبقى النص والحواشي والصور محفوظة محليًا.</p>
    <p class="muted">استعد الفصل من «الفصول المحذوفة». قد تتغيّر حدود المجلد إن كان يبدأ بهذا الفصل.</p>
    <div class="dialog-actions"><button type="submit" class="danger outlined">نقل إلى المحذوفات</button>${action('close', t('إلغاء', "Cancel"), 'close')}</div>`,
    '',
    () =>
      exclusive(async () => {
        if (project?.id !== p.id || reading()) return
        openBook(await desk.removeChapter(p.id, id))
        toast('نُقل الفصل إلى المحذوفات. يمكنك استعادته.')
      }),
  )
}
async function recovery() {
  if (!project || reading()) return
  const id = project.id
  const rows = await desk.deleted(id)
  if (project?.id !== id) return
  const f = dialog(
    t('الفصول المحذوفة', "Deleted chapters"),
    `<p class="muted">الاستعادة تعيد نص الفصل وحواشيه وصوره، دون تغيير حدود المجلدات يدويًا. لا تظهر المحذوفات في الصادرات ولا في النسخة الاحتياطية العادية.</p>
    <div class="shelf">${
      rows
        .map(
          (r) => `<button type="button" class="book-row" data-recover="${r.id}">
      ${icon('restore')} <span><strong>${e(r.title)}</strong><small>استعادة الفصل</small></span></button>`,
        )
        .join('') || 'لا فصول محذوفة في هذا الكتاب.'
    }</div>`,
  )
  f.addEventListener('click', (event) => {
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-recover]')
    if (!b || b.disabled) return
    safe(() =>
      exclusive(async () => {
        if (project?.id !== id || reading()) return
        openBook(await desk.undelete(id, b.dataset.recover!))
        toast('استُعيد الفصل في الكتاب.')
      }),
    )
  })
}
function renameOutline(chapter?: string, uid?: string) {
  if (!project || !editor) return
  const p = project.id, initial = editor
  const old = chapter ? project.chapters.find((c) => c.id === chapter)?.title :
    info.outline.find((h) => h.uid === uid)?.title
  if (!old) return
  dialog(chapter ? t('إعادة تسمية الفصل','Rename chapter') : t('إعادة تسمية العنوان','Rename heading'),
    field('new-name', t('العنوان','Title'), old, 'required maxlength="140" autofocus') + endForm(t('حفظ الاسم','Save name')), '', async (f) => {
      const name = fieldValue(new FormData(f), 'new-name')
      if (!name || project?.id !== p) return
      if (chapter && chapter !== project.active) await selectChapter(chapter)
      if (!editor || project?.id !== p || (chapter ? chapter !== project.active : editor !== initial)) return
      const h = chapter ? info.outline.find((x) => x.level === 1) : info.outline.find((x) => x.uid === uid)
      const n = h ? editor.state.doc.nodeAt(h.position) : undefined
      modal.close()
      if (h && n) {
        editor.view.dispatch(closeHistory(editor.state.tr).insertText(name, h.position + 1, h.position + n.nodeSize - 1))
        editor.commands.focus()
      } else if (chapter) editor.commands.insertContentAt(0, {
        type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: name }],
      })
    })
}
function objectPosition(ed: Editor, id?: string, note?: number) {
  if (note !== undefined) return inspect(ed).notes[note]?.position
  let at: number | undefined
  ed.state.doc.descendants((n, pos) => {
    if (n.attrs.id === id && at === undefined) { at = pos; return false }
  })
  return at
}
function removeElement(ed: Editor, pos: number) {
  const n = ed.state.doc.nodeAt(pos)
  if (!n) return
  dialog(t('حذف من الفصل؟','Remove from chapter?'),
    '<p>' + t('يمكن التراجع عن الحذف بـ Ctrl+Z.', 'Use Ctrl+Z to undo the removal.') + '</p>' + endForm(t('حذف','Remove')),
    '',
    () => {
      if (editor !== ed || reading() || ed.state.doc.nodeAt(pos) !== n) return
      modal.close()
      ed.view.dispatch(closeHistory(ed.state.tr).delete(pos, pos + n.nodeSize))
      ed.commands.focus()
    })
}
async function contextAction(el: HTMLElement, xy?: { x: number; y: number }) {
  const rect = el.getBoundingClientRect()
  const x = xy?.x ?? rect.left + rect.width / 2, y = xy?.y ?? rect.bottom
  const p = project, ed = editor
  const wasReading = reading()
  const inReader = wasReading && !!el.closest('#print')
  const immutable = wasReading || modal.open || transitioning
  const chapter = !immutable ? el.closest<HTMLElement>('#panel [data-outline-chapter]')?.dataset.outlineChapter : undefined
  const volume = !immutable ? el.closest<HTMLElement>('#panel [data-outline-volume]')?.dataset.outlineVolume : undefined
  const headingButton = !immutable ? el.closest<HTMLElement>('#panel [data-outline-heading]') : null
  const uid = headingButton?.dataset.outlineHeading
  const object = !immutable ? el.closest<HTMLElement>('#editor [data-block]') : null
  const box = object?.dataset.block
  const noteEl = !immutable ? el.closest<HTMLElement>('#editor .call, #panel [data-note], #sheet-notes [data-note]') : undefined
  const note = noteEl ? (noteEl.dataset.index ? Number(noteEl.dataset.index) - 1 : Number(noteEl.dataset.note)) : undefined
  const input = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
  const textField = input && el.selectionStart !== null && el.selectionEnd !== null
  const selection = getSelection()
  const scope = inReader ? $('print') : el.closest('#editor, dialog') || el
  const copy = textField ? el.selectionEnd! > el.selectionStart! :
    !!selection?.toString() && scope.contains(selection.anchorNode) && scope.contains(selection.focusNode)
  const edit = (textField && !el.readOnly && !el.disabled) || el.isContentEditable
  const kind: ContextKind | undefined = chapter ? 'chapter' : uid ? 'heading' : volume ? 'volume' :
    box ? object?.hasAttribute('data-warraq-data') ? 'figure' : object?.hasAttribute('data-warraq-picture') ? 'picture' : 'box' :
    note !== undefined ? 'note' : inReader ? 'reader' :
    edit ? !immutable && el.closest('#editor') ? 'editor-text' : 'text' : copy ? 'read' : undefined
  if (!kind) return
  const fold = chapter || volume
  const foldType = chapter ? 'chapter' : 'volume'
  const disclosure = () => fold ? $('panel').querySelector<HTMLButtonElement>(
    `[data-outline-toggle="${foldType}"][data-outline-id="${CSS.escape(fold)}"]`,
  ) : null
  const expanded = disclosure()?.getAttribute('aria-expanded') === 'true'
  const originalDoc = ed?.state.doc
  const originalPosition = ed?.state.selection
  // Keyboard uses the real position. Pointer commands act on clicked text, except within an existing selection.
  const pointer = xy && ed && kind === 'editor-text' ? ed.view.posAtCoords({ left: x, top: y }) : undefined
  const position = pointer && originalPosition &&
    (originalPosition.empty || pointer.pos < originalPosition.from || pointer.pos > originalPosition.to)
    ? Selection.near(ed!.state.doc.resolve(pointer.pos)) : originalPosition
  const $from = position?.$from, $to = position?.$to
  const paragraph = !!$from && $from.parent.isTextblock && $from.parent === $to?.parent &&
    !($from.depth === 1 && $from.index(0) === 0 && $from.parent.type.name === 'heading' && $from.parent.attrs.level === 1)
  const selected = await desk.contextMenu(kind, copy, kind === 'chapter' ? (p?.chapters.length || 0) > 1 : !immutable, x, y, {
    ...(fold ? { expanded } : {}),
    ...(chapter && p ? {moveUp:!!adjacentChapter(p,chapter,-1),moveDown:!!adjacentChapter(p,chapter,1),
      moveTo:p.chapters.some(c=>c.id===chapter&&c.kind==='chapter')&&p.chapters.length>1} : {}),
    ...(volume && p ? {moveUp:!!adjacentVolume(p,volume,-1),moveDown:!!adjacentVolume(p,volume,1),
      moveTo:volumes(p).some(g=>volumeKey(g)===volume&&g.chapters.some(c=>c.kind==='chapter'))} : {}),
    ...((kind === 'box' || kind === 'picture' || kind === 'figure') && ed && box &&
      (object?.matches('figure') || kind === 'picture' || kind === 'figure') ? objectMoves(ed, box) : {}),
    paragraph,
  })
  if (!selected || project !== p || editor !== ed || !ed || transitioning || reading() !== wasReading || modal.open) return
  if (selected === 'contents') { await showContents(); return }
  if (inReader) {
    if (selected === 'page-proof') await run('page-proof')
    return
  }
  if (immutable || !ed.isEditable) return
  if (selected === 'fold' && fold && disclosure()) {
    authorOutline.toggle(fold, foldType, expanded)
    side()
    syncSelection()
    disclosure()?.focus({ preventScroll: true })
    return
  }
  if (selected==='move-to'&&(chapter||volume)) { moveOrderDialog(chapter?'chapter':'volume',(chapter||volume)!);return }
  if (selected === 'move-up' || selected === 'move-down') {
    const dir=selected==='move-up'?-1:1, side=dir<0?'before':'after'
    if (chapter && p) {
      const target=adjacentChapter(p,chapter,dir)
      if (target) await saveChapterOrder({type:'relative',id:chapter,target,side})
    } else if(volume&&p) {
      const target=adjacentVolume(p,volume,dir)
      if (target) await saveChapterOrder({type:'volume',id:volume,target,side})
    } else if (box) moveObject(ed, box, dir)
    return
  }
  if (['heading-2', 'heading-3', 'heading-4', 'subtitle', 'pull-quote', 'subheading', 'new-note','note-T','note-E','note-R', 'find', 'bold', 'italic', 'underline', 'rtl', 'ltr',
    'bullet', 'numbered', 'first-line-indent', 'insert-quran', 'sunnah', 'sources', 'insert-quote', 'page-break'].includes(selected)) {
    if (kind !== 'editor-text' || ed.state.doc !== originalDoc) return
    if (position && selected !== 'find' && !ed.state.selection.eq(position))
      ed.view.dispatch(ed.state.tr.setSelection(position))
    await run(selected)
    return
  }
  const headingChapter = headingButton?.dataset.headingChapter
  if (uid && headingChapter && project?.active !== headingChapter &&
      ['open','rename','delete'].includes(selected)) await selectChapter(headingChapter)
  if (!editor || project?.id !== p?.id || (headingChapter && project?.active !== headingChapter &&
      ['open','rename','delete'].includes(selected))) return
  const head = uid && info.outline.find((h) => h.uid === uid)
  const c = chapter && p?.chapters.find((r) => r.id === chapter)
  if (selected === 'rename') renameOutline(chapter, uid)
  if (selected === 'copy-title') await desk.copyTitle(c ? c.title : head ? head.title : headingButton?.querySelector('bdi')?.textContent || '')
  if (selected === 'preview' && c) await preview(true, c.id)
  if (selected === 'open') {
    if (c) await selectChapter(c.id)
    else if (head) go(head.position + 1)
  }
  if (selected === 'delete') {
    if (chapter) removeChapter(chapter)
    else if (uid) confirmRemovePassage(editor, uid)
    else {
      const pos = objectPosition(ed, box, note)
      if (pos !== undefined) removeElement(ed, pos)
    }
  }
  if (selected === 'properties') {
    const changeQuran = (id: string) => quranPicker(ed, id)
    const reopenPage = (link: string) => searchLibrary(ed,link)
    if (box) openBlock(ed, box, changeQuran,reopenPage)
    else if (note !== undefined) {
      const position = info.notes[note]?.position
      const n = position === undefined ? undefined : ed.state.doc.nodeAt(position)
      if (n?.type.name === 'sourceQuote') openBlock(ed, n.attrs.id, changeQuran,reopenPage)
      else editNote(ed,note,undefined,project?.noteHeadings)
    }
  }
  if (selected === 'copy-block') {
    if (note !== undefined && !box) {
      const n = info.notes[note]
      if (n) await desk.copyTitle(citation(n.note))
    } else {
      const pos = objectPosition(ed, box)
      if (pos !== undefined) {
        ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
        ed.view.focus()
        await desk.clipboardAction('copy')
      }
    }
  }
}

async function run(a: string) {
  if (!desk) return
  if (translationUnsaved()) {
    toast(t('احفظ مسودة الترجمة أو ألغِ تعديلاتك أولًا.', 'Save the translation draft or discard your changes first.'))
    return
  }
  switch (a) {
    case 'new':
      setup(true)
      return
    case 'library':
      await openLibraryDialog()
      return
    case 'book-trash':
      await openBookTrash()
      return
    case 'sample':
      chooseExample()
      return
    case 'translate':
      if (project && await flush()) await showTranslation(desk, project)
      return
    case 'sample-translation':
      showTranslationExample()
      return
    case 'sample-manuscript':
    case 'sample-performance': {
      const kind = a === 'sample-manuscript' ? 'manuscript' : 'performance'
      if (transitioning) return
      const form = modal.querySelector('form')
      const keepOpen = (ev: Event) => ev.preventDefault()
      modal.addEventListener('cancel', keepOpen)
      form?.querySelectorAll('button').forEach((b) => (b.disabled = true))
      try {
        toast('جارٍ إنشاء نسخة جديدة من المثال على جهازك…')
        await exclusive(async () => openBook(await desk.sample(kind)))
      } finally {
        modal.removeEventListener('cancel', keepOpen)
        form?.querySelectorAll('button').forEach((b) => (b.disabled = false))
      }
      return
    }
    case 'import-document': {
      const fromLibrary = modal.open && modal.classList.contains('my-library')
      await exclusive(async () => {
        try {
          const progress = importProgressView(desk)
          let result: Awaited<ReturnType<typeof desk.importDocument>>
          try { result = await desk.importDocument() } finally { progress.close() }
          if (!result) {
            if (fromLibrary) await openLibraryDialog()
            toast(t('لم يُستورد أي ملف.', 'No file was imported.')); return
          }
          openBook(result.opened)
          const importedId = result.opened.project.id
          importReport(result.opened.project.title, result.pages, result.warnings,result.review, page=>safe(async()=>{
            if (project?.id !== importedId || !page.chapter || !page.heading) return
            await selectChapter(page.chapter)
            if (project?.active !== page.chapter) return
            const heading = info.outline.find(row=>row.uid===page.heading)
            if (heading) go(heading.position+1)
          }))
        } catch (err) {
          importFailure(err,fromLibrary ? () => safe(()=>openLibraryDialog()) : undefined)
        }
      })
      return
    }
    case 'restore':
      await exclusive(async () => {
        const opened = await desk.restore()
        if (opened) {
          openBook(opened)
          toast('فُتحت نسخة مستقلة في المكتبة.')
        }
      })
      return
    case 'settings':
      showInterfaceSettings(async (lang) => {
        if (await flush()) { setLocale(lang); await desk.reloadInterface() }
        else toast(t('احفظ الكتاب قبل إعادة فتح الواجهة.','Save the book before reloading the interface.'))
      }, () => { ribbon.refresh(); if (editor) syncSelection() })
      return
    case 'source-ack':
      dialog(t('إقرار بمصادر النصوص','Source acknowledgements'), acknowledgmentHTML(copyCreditKinds(['tanzil','bukhari','muslim']), true, isEnglish()), 'source-credits-dialog')
      return
    case 'help':
      help()
      return
    case 'licenses':
      dialog(
        t('تراخيص المكوّنات', "Component licenses"),
        `<pre dir="ltr" class="notices">${e($('licenses').textContent)}</pre>`,
        'help',
      )
      return
    case 'close': {
      const imported = modal.classList.contains('document-import-report')
      modal.close()
      if (imported) editor?.view.focus()
      return
    }
  }
  if (!project || !editor || transitioning) return
  if (
    reading() &&
    ([
      'subheading',
      'heading-2',
      'heading-3',
      'heading-4','subtitle','pull-quote',
      'insert-quran',
      'insert-quote',
      'insert-picture',
      'insert-data',
      'page-break',
      'scene-divider',
      'sources',
      'sunnah',
      'first-line-indent','paragraph-indent-more','paragraph-indent-less',
      'new-note','note-T','note-E','note-R','note-headings',
      'signs',
      'find',
      'cut',
      'copy',
      'paste',
      'new-chapter',
      'split-chapter',
      'undo',
      'redo',
      'bold',
      'italic',
      'underline',
      'rtl',
      'ltr',
      'bullet',
      'numbered',
      'quote',
    ].includes(a) || Object.hasOwn(commonPhrases, a))
  ) {
    toast('هذه معاينة للقراءة. ارجع إلى الكتابة للتعديل.')
    return
  }
  if (Object.hasOwn(commonPhrases, a)) {
    insertPhrase(commonPhrases[a as keyof typeof commonPhrases])
    return
  }
  switch (a) {
    case 'setup':
      setup(false)
      break
    case 'heading-2':
    case 'heading-3':
    case 'heading-4':
      applyAuthorHeading(a==='heading-2'?2:a==='heading-3'?3:4)
      break
    case 'subtitle':
    case 'pull-quote':
      applyAuthorHeading(a)
      break
    case 'subheading':
      if (!reading()) headingDialog(editor)
      break
    case 'contents':
      await showContents()
      break
    case 'prose-review':
      if (!reading() && editor.isEditable) showProseReview(editor,project.chapters[sectionIndex(project)].title)
      else toast(t('ارجع إلى المسودة لمراجعة النص.','Return to the draft to review the text.'))
      break
    case 'spell-review':
      if (!reading() && editor.isEditable) showSpelling(editor,project.chapters[sectionIndex(project)].title)
      else toast(t('ارجع إلى المسودة لتدقيق الإملاء.','Return to the draft to check spelling.'))
      break
    case 'illustrations': {
      const id = project.id
      if (!(await flush()) || project?.id !== id) break
      browseIllustrations(desk,id,async (object)=>{
        if (project?.id !== id) return
        if (reading()) write()
        await selectChapter(object.chapter)
        if (project?.active !== object.chapter || !editor) return
        let at:number|undefined
        editor.state.doc.descendants((node,pos)=>{
          if (at !== undefined) return false
          if ((node.type.name === 'picture' || node.type.name === 'dataBlock') && node.attrs.id === object.id) {
            at = pos
            return false
          }
          return true
        })
        if (at === undefined) {
          toast(t('تغيّر العنصر. أعد فتح فهرس الأشكال.','The object changed. Reopen the figure finder.'))
          return
        }
        const view = editor.view
        view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc,at)).scrollIntoView())
        view.focus()
      })
      break
    }
    case 'recovery':
      await recovery()
      break
    case 'write':
      write()
      if (!modal.open) editor.commands.focus()
      break
    case 'preview':
      await preview(!reading())
      break
    case 'page-proof':
    case 'page-proof-one':
    case 'page-proof-two':
    case 'page-range': {
      const p = project
      const chapter = readerChapter() || p.active
      const groups = volumes(p)
      if (!(await flush()) || p.id !== project?.id) break
      const localVolume = groups.length > 1 ? groups.find((g) => g.chapters.some((c) => c.id === chapter))?.number : undefined
      const style=citationPreference(), folios=numberedContentsPreference()
      pagedView(p.layout.trim,chapter,localVolume,
        (scope)=>desk.pageProof(p.id,scope,style,folios),
        (scope,range,count)=>desk.saveProofRange(p.id,scope,style,folios,range,count),
        part=>editRunning(part,true),a==='page-range',a==='page-proof-one'?'one':a==='page-proof-two'?'two':undefined)
      break
    }
    case 'running-furniture':
      editRunning()
      break
    case 'page-break':
      if (editor.isEditable) insertDivision(editor)
      break
    case 'scene-divider': {
      const current = editor
      const caption = [t('خط رفيع', 'Fine rule'), t('معيّن', 'Diamond'), t('نجوم', 'Stars')]
      const form = dialog(t('فاصل زخرفي', 'Decorative divider'), '<div class="divider-options">' + dividerDesigns.map((v, i) =>
        `<button type="button" class="outlined" data-design="${v}"><div class="scene-divider" data-warraq-scene-break="${v}"><span aria-hidden="true">${dividerGlyph[v]}</span></div>${caption[i]}</button>`).join('') + '</div>')
      form.querySelectorAll<HTMLButtonElement>('[data-design]').forEach((b, i) => b.onclick = () => {
        modal.close()
        if (editor === current) insertDivision(current, dividerDesigns[i])
      })
      break
    }
    case 'reader-edit-chapter': {
      const chapter = readerChapter()
      write()
      if (chapter) await selectChapter(chapter)
      editor?.commands.focus()
      break
    }
    case 'save':
      if (await flush()) toast('حُفظ المشروع على الجهاز.')
      else toast('تعذّر الحفظ.')
      break
    case 'undo-chapter-order': {
      if (undoOrder) await saveChapterOrder()
      break
    }
    case 'new-chapter':
      newChapter()
      break
    case 'split-chapter':
      splitChapter()
      break
    case 'volumes':
      volumeEditor()
      break
    case 'find':
      if (tab !== 'find' || $('sidebar').hidden) openPanel('find')
      findPane?.focus()
      break
    case 'copy':
    case 'cut':
    case 'paste':
      editor.view.focus()
      if (editor.view.hasFocus()) await desk.clipboardAction(a)
      break
    case 'toggle-sidebar':
      $('sidebar').hidden = !$('sidebar').hidden
      if (!$('sidebar').hidden) openPanel('outline')
      break
    case 'show-notes':
      openPanel('notes')
      break
    case 'show-quotes':
      openPanel('quotes')
      break
    case 'sources':
      if (!reading()) searchLibrary(editor)
      break
    case 'sunnah':
      if (!reading()) sourceLibrary(editor)
      break
    case 'paragraph-indent-more':
    case 'paragraph-indent-less':
      if (adjustBodyIndent(editor,a==='paragraph-indent-more'?1:-1)) editor.view.focus()
      else toast(t('ضع المؤشر في فقرة عادية أو حدّد فقرات.','Place the cursor in a body paragraph or select paragraphs.'))
      break
    case 'first-line-indent':
      if (setFirstLineIndent(editor)) editor.view.focus()
      else toast(t('ضع المؤشر في فقرة عادية لتغيير المسافة البادئة.','Place the cursor in a body paragraph to indent its first line.'))
      break
    case 'insert-quran':
      if (!reading()) quranPicker(editor)
      break
    case 'insert-quote':
      if (!reading()) editBox(editor, 'quote')
      break
    case 'insert-data':
      if (!reading()) editData(editor)
      break
    case 'insert-picture':
      if (!reading()) editPicture(editor)
      break
    case 'new-note':
    case 'note-T':
    case 'note-E':
    case 'note-R':
      editNote(editor,undefined,a==='note-T'?'translator':a==='note-E'?'explanation':a==='note-R'?'reference':undefined,project.noteHeadings)
      break
    case 'note-headings':
      noteHeadingDialog()
      break
    case 'signs':
      signs()
      break
    case 'undo':
      editor.chain().focus().undo().run()
      break
    case 'redo':
      editor.chain().focus().redo().run()
      break
    case 'bold':
    case 'italic':
    case 'underline': {
      const format = editor.chain()
      if (a === 'bold') format.toggleBold()
      else if (a === 'italic') format.toggleItalic()
      else format.toggleUnderline()
      format.scrollIntoView().run()
      // Tiptap's focus command defers to a later paint. Restore focus now so
      // a subsequent explicit action (e.g. Find) can keep its own focus.
      editor.view.focus()
      break
    }
    case 'rtl':
    case 'ltr':
      editor.chain().focus().setTextDirection(a).run()
      break
    case 'bullet':
      editor.chain().focus().toggleBulletList().run()
      break
    case 'numbered':
      editor.chain().focus().toggleOrderedList().run()
      break
    case 'quote':
      editor.chain().focus().toggleBlockquote().run()
      break
    case 'page-margins':
    case 'layout':
      if (!reading()) {
        ribbon.show('layout')
        openPanel('layout')
        $('panel').querySelector<HTMLElement>(a === 'page-margins' ? '[data-property=margin]' : '[data-property=size]')?.focus()
      }
      break
    case 'minus':
    case 'plus':
    case 'reset-zoom':
      setDraftZoom(a === 'reset-zoom' ? 100 : zoom + (a === 'minus' ? -10 : 10))
      break
    case 'export':
      exportDialog()
      break
    case 'backup': {
      const id = project.id
      await runExport(() => desk.backup(id))
      break
    }
    case 'pdf-volumes': {
      const p = project
      let folder: PdfBatch | undefined
      await runExport(async () => {
        folder = await desk.pdfVolumes(p.id, citationPreference(), numberedContentsPreference())
        return !!folder
      }, false, () => {
        const result = folder!
        const good = t('حُفظت ملفات المجلدات (' + digits(result.files) + ') في مجلد جديد.', 'Saved all ' + result.files + ' PDFs in a new folder.')
        return result.unverified.length ? good + ' ' + t('لم تُعرض أرقام غير متحقّقة في فهرس المجلدات: ' + result.unverified.map(digits).join('، ') + '.', 'Unverified contents numbers were omitted from volumes ' + result.unverified.join(', ') + '.') : good
      })
      break
    }
    case 'word-chapter':
    case 'word-volume':
    case 'word-book':
    case 'pdf-chapter':
    case 'pdf-volume':
    case 'pdf':
    case 'print-view':
    case 'print': {
      const p = project, chapter = readerChapter() || p.active
      const volume = volumes(p).find((g) => g.chapters.some((c) => c.id === chapter))!.number
      const scope: OutputScope = a.endsWith('-chapter') ? { kind: 'chapter', chapter } :
        a.endsWith('-volume') ? { kind: 'volume', volume } : wholeBook
      if (a.startsWith('word')) await runExport(() => desk.word(p.id, scope, citationPreference()))
      else if (a === 'print' || a === 'print-view') await runExport(() => desk.print(p.id, scope, citationPreference()), true)
      else {
        let result: FolioStatus | undefined
        await runExport(async () => {
          result = await desk.pdf(p.id, scope, citationPreference(), numberedContentsPreference())
          return result !== undefined
        }, false, () => result === 'unverified'
          ? t('حُفظت النسخة بروابط الفهرس من دون أرقامٍ تعذّر التحقق منها.', 'Saved the PDF with clickable contents. Page numbers that could not be verified were omitted.')
          : t('حُفظت النسخة إلى الملف الذي اخترته.','Saved to the file you chose.'))
      }
      break
    }

  }
  syncSelection()
}
const safe = (fn: () => Promise<unknown>) =>
  void fn().catch((error) => {
    console.error('Warraq operation failed:', error.message)
    toast('تعذّرت العملية. تحقق من المساحة أو صلاحيات الوصول وحاول مجدّدًا.')
  })

async function saveChapterOrder(move?:OrderMove, form?:HTMLFormElement) {
  const book=project?.id
  if (!book||reading()||transitioning||(modal.open&&(!form||!modal.contains(form)))) return
  const failed=(message:string)=>{
    const status=form?.querySelector<HTMLElement>('#order-status')
    if (status) status.textContent=message
    else toast(message)
  }
  await exclusive(async ()=>{
    if (!project||project.id!==book||(form&&(!modal.open||!modal.contains(form)))) return
    const before=project
    const order=move?chapterMovement(before,move):undoChapterOrder(before,undoOrder)
    if (!order) {
      failed(t('لا تغيير في هذا الموضع. تبقى المقدمة أولًا ولا يُترك مجلد بلا فصول.',
        'No move at this position. The introduction stays first and a volume cannot be emptied.'))
      return
    }
    const focus=move?.id||undoOrder?.focus, focusKind=move?.type==='volume'?'volume':move?'chapter':undoOrder?.focusKind||'chapter'
    const saved=await desk.save({...before,...order},[])
    project=saved
    undoOrder=move&&focus ? {book,before:orderIds(before),beforeStarts:[...before.starts],after:orderIds(saved),afterStarts:[...saved.starts],focus,focusKind}:undefined
    if (focus&&focusKind==='chapter') {
      const group=volumes(saved).find(g=>g.chapters.some(c=>c.id===focus))
      if(group) authorOutline.revealVolume(volumeKey(group))
    }
    if (form&&modal.contains(form)) modal.close()
    update(false)
    if (focus) $('panel').querySelector<HTMLButtonElement>(`[data-${focusKind}-grip="${CSS.escape(focus)}"]`)?.focus({preventScroll:true})
    toast(move?t('حُفظ الترتيب. يمكنك التراجع في قائمة الفصول.','Order saved. Undo it in the chapter pane.'):
      t('أُعيد الترتيب السابق.','Previous order restored.'))
  })
}
const volumeName=(number:number)=>t('المجلد ','Volume ')+n(number)
function moveOrderDialog(kind:'chapter'|'volume', id:string) {
  if (!project||reading()||transitioning||modal.open) return
  const groups=volumes(project)
  const current=groups.find(g=>kind==='volume'?volumeKey(g)===id:g.chapters.some(c=>c.id===id&&c.kind==='chapter'))
  if (!current||(kind==='volume'&&(groups.length<2||!current.chapters.some(c=>c.kind==='chapter')))) return
  const targets=groups.filter(g=>kind!=='volume'||volumeKey(g)!==id)
  const chapter=kind==='chapter'?current.chapters.find(c=>c.id===id):undefined
  const fieldSelect=(name:string,caption:string,opts:string)=>`<label class="field"><span>${caption}</span><select name="${name}">${opts}</select></label>`
  const form=dialog(kind==='volume'?t('نقل المجلد','Move volume'):t('نقل الفصل','Move chapter'),
    '<p><strong dir="auto">'+e(chapter?.title||volumeName(current.number))+'</strong></p>'+
    fieldSelect('order-volume',t('المجلد المقصود','Destination volume'),options(targets.map(g=>[volumeKey(g),volumeName(g.number)]),kind==='chapter'?volumeKey(current):''))+
    fieldSelect('order-place',t('الموضع','Position'),options(kind==='chapter' ? [
      ['start',t('بداية المجلد','Start of volume')],['end',t('نهاية المجلد','End of volume')],
      ['before',t('قبل فصل','Before a chapter')],['after',t('بعد فصل','After a chapter')]] :
      [['before',t('قبل هذا المجلد','Before this volume')],['after',t('بعد هذا المجلد','After this volume')]],kind==='chapter'?'end':'before'))+
    (kind==='chapter'?fieldSelect('order-chapter',t('الفصل المجاور','Neighbouring chapter'),''):'')+
    `<p class="muted">${t('تبقى مقدمة الكتاب أولًا، ولا يتغيّر النص.','The introduction stays at the front. Text is unchanged.')}</p><p id="order-status" role="status"></p>`+
    endForm(t('نقل وحفظ','Move and save')),'order-dialog',async f=>{
      const data=new FormData(f), target=fieldValue(data,'order-volume'), place=fieldValue(data,'order-place')
      if (kind==='chapter'&&(place==='start'||place==='end')) await saveChapterOrder({type:'chapter-to-volume',id,target,edge:place},f)
      if (place==='before'||place==='after') await saveChapterOrder(kind==='chapter'?
        {type:'relative',id,target:fieldValue(data,'order-chapter'),side:place}:{type:'volume',id,target,side:place},f)
    })
  const group=form.querySelector<HTMLSelectElement>('[name=order-volume]')!
  const place=form.querySelector<HTMLSelectElement>('[name=order-place]')!
  const neighbour=form.querySelector<HTMLSelectElement>('[name=order-chapter]')
  function refresh() {
    if(!neighbour) return
    const available=groups.find(g=>volumeKey(g)===group.value)?.chapters.filter(c=>c.id!==id&&c.kind==='chapter')||[]
    neighbour.innerHTML=options(available.map(c=>[c.id,c.title]),neighbour.value)
    for(const option of place.options) if(option.value==='before'||option.value==='after') option.disabled=!available.length
    if (place.selectedOptions[0]?.disabled) place.value='start'
    neighbour.closest('label')!.hidden=place.value!=='before'&&place.value!=='after'
    neighbour.disabled=neighbour.closest('label')!.hidden
    form.querySelector('#order-status')!.textContent=''
  }
  group.onchange=place.onchange=refresh
  refresh()
  group.focus()
}
function dropTarget(event:DragEvent) {
  if (!dragged||!project||dragged.book!==project.id||modal.open||reading()||transitioning) return
  const row=(event.target as HTMLElement|null)?.closest<HTMLElement>(dragged.kind==='volume'?
    '#panel [data-outline-volume]':'#panel [data-outline-chapter],#panel [data-outline-volume]')
  if (!row) return
  const target=row.dataset.outlineChapter||row.dataset.outlineVolume
  if (!target) return
  const rect=row.getBoundingClientRect(), side:ChapterSide=event.clientY<rect.top+rect.height/2?'before':'after'
  const move:OrderMove=dragged.kind==='volume'?{type:'volume',id:dragged.id,target,side}:row.dataset.outlineVolume?
    {type:'chapter-to-volume',id:dragged.id,target,edge:side==='before'?'start':'end'}:{type:'relative',id:dragged.id,target,side}
  if (chapterMovement(project,move)) return {row,side,move}
}
function clearChapterDrop() {
  $('panel').querySelectorAll('[data-chapter-drop]').forEach(node=>node.removeAttribute('data-chapter-drop'))
}
$('panel').addEventListener('dragstart',event=>{
  const grip=(event.target as HTMLElement|null)?.closest<HTMLElement>('[data-chapter-grip],[data-volume-grip]')
  const id=grip?.dataset.chapterGrip||grip?.dataset.volumeGrip
  if (!project||!id||!event.dataTransfer||modal.open||reading()||transitioning) {event.preventDefault();return}
  dragged={book:project.id,id,kind:grip?.dataset.volumeGrip?'volume':'chapter'}
  event.dataTransfer.effectAllowed='move'
  event.dataTransfer.setData('application/x-warraq-order',dragged.kind)
})
$('panel').addEventListener('dragover',event=>{
  if (!dragged) return
  const target=dropTarget(event)
  clearChapterDrop()
  if (!target) {
    const panel=$('panel'), bounds=panel.getBoundingClientRect()
    if (event.clientY-bounds.top<24) panel.scrollTop-=10
    else if(bounds.bottom-event.clientY<24) panel.scrollTop+=10
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect='move'
  target.row.dataset.chapterDrop=target.side
})
$('panel').addEventListener('drop',event=>{
  if (!dragged) return
  event.preventDefault();clearChapterDrop()
  const target=dropTarget(event)
  dragged=undefined
  if (target) safe(()=>saveChapterOrder(target.move))
})
for(const part of ['header','footer'] as const) {
  const edit=part==='header'?$('running'):$('running-footer')
  const open=()=>{if(!modal.open&&!reading())editRunning(part)}
  edit.setAttribute('aria-label',part==='header'?t('تعديل رأس الصفحة','Edit running header'):t('تعديل تذييل الصفحة','Edit page footer'))
  edit.title=part==='header'?t('انقر مرتين لتعديل رأس الصفحة','Double-click to edit running header'):t('انقر مرتين لتعديل تذييل الصفحة','Double-click to edit page footer')
  edit.ondblclick=open
  edit.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();open()}}
}
document.addEventListener('dragend',()=>{dragged=undefined;clearChapterDrop()})
$('panel').addEventListener('keydown',event=>{
  const button=(event.target as HTMLElement|null)?.closest<HTMLElement>('[data-chapter-grip],[data-select-chapter],[data-volume-grip]')
  const volume=button?.dataset.volumeGrip, id=volume||button?.dataset.chapterGrip||button?.dataset.selectChapter
  if (!id||!project||!event.ctrlKey||event.altKey||event.shiftKey||event.isComposing||!['ArrowUp','ArrowDown'].includes(event.key)) return
  const dir=event.key==='ArrowUp'?-1:1
  const target=(volume?adjacentVolume:adjacentChapter)(project,id,dir)
  if (!target) return
  event.preventDefault();safe(()=>saveChapterOrder({type:volume?'volume':'relative',id,target,side:dir<0?'before':'after'}))
})

document.addEventListener('click', (event) => {
  const el = event.target as HTMLElement
  const credit = el.closest<HTMLElement>('[data-credit-link]')
  if (credit) {
    event.preventDefault()
    safe(() => desk.sourceLink(credit.dataset.creditLink === 'samt' ? 'samt' : 'tanzil'))
    return
  }
  const b = el.closest<HTMLButtonElement>('button')
  if (!b || b.disabled) return
  if (b.dataset.editNote!==undefined&&editor?.isEditable&&!reading()&&!transitioning&&!modal.open) {
    editNote(editor,+b.dataset.editNote,undefined,project?.noteHeadings);return
  }
  if (b.dataset.volumeGrip) { moveOrderDialog('volume',b.dataset.volumeGrip);return }
  if (b.dataset.chapterGrip) { moveOrderDialog('chapter',b.dataset.chapterGrip);return }
  const { action: a, selectChapter: id, note, sign, tab: where, open, preset, goBlock,
    outlineToggle, outlineId, outlineHeading, headingChapter } = b.dataset
  if ((outlineToggle === 'volume' || outlineToggle === 'chapter') && outlineId && project && tab === 'outline') {
    authorOutline.toggle(outlineId, outlineToggle, b.getAttribute('aria-expanded') === 'true')
    side()
    syncSelection()
    $('panel').querySelector<HTMLButtonElement>(`[data-outline-toggle="${outlineToggle}"][data-outline-id="${outlineId}"]`)?.focus({ preventScroll: true })
    return
  }
  if (outlineHeading && headingChapter) safe(() => jumpAuthorHeading(headingChapter, outlineHeading))
  if (a) safe(() => run(a))
  if (id) safe(() => selectChapter(id))
  if (open) safe(() => exclusive(async () => {
    try { openBook(await desk.open(open)) }
    catch { toast(t('تعذّر فتح آخر حفظ. جرّب استعادة نسخة من الحفظ السابق.', 'The latest save could not be opened. Try recovering a previous copy.')) }
  }))
  if (where === 'outline' || where === 'notes' || where === 'quotes' || where === 'layout') {
    openPanel(where)
  }
  if (goBlock) {
    const node = $('editor').querySelector<HTMLElement>(`[data-block="${goBlock}"]`)
    node?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    node?.focus({ preventScroll: true })
  }
  if (note && editor) {
    const target = info.notes[Number(note)]
    if (target) go(target.position)
  }
  if (sign) insertSign(sign)
  if (project && preset && Object.hasOwn(presets, preset)) {
    const { cover, toc, tocDepth, running, bibliography } = project.layout
    project.layout = {
      ...applyPreset(preset as Layout['preset']),
      cover,
      toc,
      tocDepth,
      running,
      bibliography,
    }
    titleBar()
    side()
    changed()
  }
})
document.addEventListener('contextmenu', (event) => {
  const el = event.target instanceof HTMLElement ? event.target :
    event.target instanceof Element ? event.target.closest<HTMLElement>('button, [data-block], [data-note]') : null
  if (!el) return
  event.preventDefault()
  safe(() => contextAction(el, { x: event.clientX, y: event.clientY }))
})
document.addEventListener('copy', (ev) => {
  if (modal.open) copyFromProof(ev, modal)
  else if (reading()) copyFromProof(ev, $('print'))
})
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'F7' && project && !modal.open && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      safe(()=>run('spell-review'))
      return
    }
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      if (event.target instanceof HTMLElement) {
        event.preventDefault()
        safe(() => contextAction(event.target as HTMLElement))
      }
      return
    }
    if (modal.open) return
    if (project && !reading() && (event.metaKey || event.ctrlKey) && !event.altKey &&
      ['+','=','-','0'].includes(event.key)) {
      event.preventDefault()
      setDraftZoom(event.key === '0' ? 100 : zoom + (event.key === '-' ? -10 : 10))
      return
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key === 'Enter' &&
      editor?.isEditable && $('editor').contains(document.activeElement) && !reading()) {
      event.preventDefault()
      safe(() => run('page-break'))
      return
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && ['KeyS', 'KeyO'].includes(event.code)) {
      event.preventDefault()
      safe(() => run(event.code === 'KeyS' ? (event.shiftKey ? 'backup' : 'save') : 'library'))
      return
    }
    if (event.key === 'F6' && !reading() && editor && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault()
      if ($('ribbon').contains(document.activeElement)) editor.commands.focus()
      else ribbon.focusTab()
      return
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === 'KeyF' && editor && !reading()) {
      event.preventDefault()
      safe(() => run('find'))
      return
    }
    if (event.key === 'Escape' && reading()) {
      event.preventDefault()
      write()
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.altKey && event.code === 'KeyF' && !reading()) {
      event.preventDefault()
      safe(() => run('new-note'))
      return
    }

  },
  true,
)
desk.onVolumeProgress((index, count) => {
  if (exportBusy) toast(t('يجري تصدير المجلد ' + digits(index) + ' من ' + digits(count) + '…', 'Exporting volume ' + index + ' of ' + count + '…'))
})
$('print').addEventListener('change', (event) => {
  const el = event.target as HTMLInputElement
  if (el.id === 'preview-cover') {
    readCover = el.checked
    setReaderCovers(readCover)
  }
})
$('saved').onclick = () => {
  if (status().dataset.status === 'failed') safe(() => run('save'))
}
function setDraftZoom(value: number, remember = true) {
  zoom = clampDraftZoom(value)
  $('sheet').style.zoom = String(zoom / 100)
  $('zoom').setAttribute('value', String(zoom))
  $<HTMLInputElement>('zoom').value = String(zoom)
  if (remember) saveDraftZoom(zoom)
}
setDraftZoom(zoom, false)
const zoomField = $<HTMLInputElement>('zoom')
function commitZoom() {
  const raw = zoomField.value.trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) % 16)).replace(/[%٪]$/, '').trim()
  if (/^\d{1,3}$/.test(raw)) setDraftZoom(Number(raw))
  else zoomField.value = String(zoom)
}
zoomField.addEventListener('blur', commitZoom)
zoomField.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); commitZoom(); zoomField.select() }
  else if (event.key === 'Escape') { event.preventDefault(); zoomField.value = String(zoom); zoomField.select() }
})
$('viewport').addEventListener('wheel', event => {
  if (!event.ctrlKey || !project || modal.open || reading()) return
  event.preventDefault()
  if (wheelZoom() && event.deltaY) setDraftZoom(zoom + (event.deltaY > 0 ? -5 : 5))
}, {passive:false})
$('panel').addEventListener('input', (ev) => panelInput(ev.target as HTMLInputElement | HTMLSelectElement))
$('ribbon-paper').addEventListener('change', (ev) => {
  if (!project || reading() || transitioning) return
  const value = (ev.target as HTMLSelectElement).value
  if (value !== 'A4' && value !== 'A5') return
  project.layout.trim = value
  titleBar()
  if (tab === 'layout') side()
  changed()
})
$('block').addEventListener('change', (ev) => {
  if (!editor || reading() || transitioning) return
  const value=(ev.target as HTMLSelectElement).value
  const special=specialParagraph(value), level=Number(value)
  if (special) applyAuthorHeading(special)
  else if (level===0||level===2||level===3||level===4) applyAuthorHeading(level)
  else if (level===1 && editor.state.selection.$from.parent.isTextblock) editor.chain().focus().setHeading({level:1}).run()
  syncSelection()
})
$('typeface').addEventListener('change', (ev) => {
  if (!project || reading() || transitioning) return
  const value = (ev.target as HTMLSelectElement).value as Layout['font']
  if (!fontNames.includes(value)) return
  project.layout.font = value
  titleBar()
  if (tab === 'layout') side()
  changed()
})
fillIcons()
if (desk) {
  desk.onMenu((a) => {
    if (!modal.open) safe(() => run(a))
  })
  desk.onClose(() => safe(async () => {
    if (translationUnsaved()) toast(t('احفظ مسودة الترجمة أو ألغِ تعديلاتك أولًا.', 'Save the translation draft or discard your changes first.'))
    desk.closeReady(!translationUnsaved() && !transitioning && (await flush()))
  }))
  safe(async () => {
    await desk.setMenuLanguage(getLocale())
    const startup = await desk.startup()
    if (startup.book) openBook(startup.book)
    else await welcome(startup.problem)
  })
} else {
  $('welcome').hidden = false
  $('welcome').textContent = t('افتح برنامج ورّاق لسطح المكتب، لا ملف واجهته مباشرة.','Open the Warraq desktop app, not its HTML file.')
}
