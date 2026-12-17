import { isEnglish, t } from './locale.ts'
import { homeShortcutButtons } from './ribbon-preferences.ts'
import { action, fontOptions, smallButton } from './view.ts'

const tabs = [
  ['file', t("ملف", "File")],
  ['home', t("الصفحة الرئيسية", "Home")],
  ['insert', t("إدراج", "Insert")],
  ['layout', t("تخطيط", "Layout")],
  ['references', t("مراجع", "References")],
  ['review',t('مراجعة','Review')],
  ['view', t("عرض", "View")],
] as const
export type RibbonTab = (typeof tabs)[number][0]
const group = (label: string, body: string, extra = '') =>
  `<section class="ribbon-group ${extra}" aria-label="${label}"><div class="ribbon-tools">${body}</div><div aria-hidden="true" class="ribbon-caption">${label}</div></section>`
const line = (body: string) => `<div class="ribbon-line">${body}</div>`
const controls = (id: string, content: string) =>
  `<div role="tabpanel" id="ribbon-${id}" aria-labelledby="tab-${id}" class="ribbon-panel" ${id === 'home' ? '' : 'hidden'}>${content}</div>`

export const commonPhrases = {
  'phrase-bismillah': 'بسم الله الرحمن الرحيم',
  'phrase-hamd': 'الحمد لله',
  'phrase-opening': 'الحمد لله، والصلاة والسلام على رسول الله',
  'phrase-amma': 'أما بعد:',
  'phrase-assalam': 'السلام عليكم ورحمة الله وبركاته',
  'phrase-istiadhah': 'أعوذ بالله من الشيطان الرجيم',
  'phrase-allahu-alam': 'والله أعلم',
  'phrase-wabillah': 'وبالله التوفيق',
  'phrase-subhanahu': 'سبحانه وتعالى',
  'phrase-izz': 'عز وجل',
  'phrase-azza-symbol': 'ﷻ',
  'phrase-forgiveness': 'غفر الله له',
  'phrase-mercy-her': 'رحمها الله',
  'phrase-mercy-them': 'رحمهم الله',
  'phrase-pleased-both': 'رضي الله عنهما',
  'phrase-pleased-them': 'رضي الله عنهم',
  'phrase-peace': 'عليه السلام',
  'phrase-willing': 'إن شاء الله',
  'phrase-pleased-her': 'رضي الله عنها',
  'phrase-prayer': 'ﷺ',
  'phrase-prayer-full': 'صلى الله عليه وسلم',
  'phrase-mercy': 'رحمه الله',
  'phrase-pleased': 'رضي الله عنه',
} as const

type PhraseKey = keyof typeof commonPhrases
export const phraseGroups: {label:string; keys:PhraseKey[]}[] = [
  {label:t('افتتاح الكتاب والفصل','Opening a book or chapter'), keys:['phrase-bismillah','phrase-opening','phrase-hamd','phrase-assalam','phrase-amma','phrase-istiadhah']},
  {label:t('الصلاة والدعاء','Blessings and prayers'), keys:['phrase-prayer','phrase-prayer-full','phrase-peace','phrase-subhanahu','phrase-izz','phrase-azza-symbol','phrase-mercy','phrase-mercy-her','phrase-mercy-them','phrase-forgiveness','phrase-pleased','phrase-pleased-her','phrase-pleased-both','phrase-pleased-them']},
  {label:t('ختام الكلام','Closing a passage'), keys:['phrase-allahu-alam','phrase-wabillah','phrase-willing']},
]
export function initRibbon(root: HTMLElement) {
  const command = action
  root.innerHTML = `<div class="ribbon-tabs" role="tablist" aria-label="${t("شريط الأدوات", "Ribbon")}" aria-orientation="horizontal">
    ${tabs.map(([id, label]) => `<button type="button" role="tab" id="tab-${id}" data-ribbon="${id}" aria-controls="ribbon-${id}" aria-selected="${id === 'home'}" tabindex="${id === 'home' ? 0 : -1}">${label}</button>`).join('')}
    </div>` +
    controls('file',
      group(t("الكتب", "Books"), command('new', t("كتاب جديد", "New book"), 'new') + command('library', t("فتح كتاب", "Open book"), 'folder') +
        command('settings', t('الإعدادات','Settings'), 'brush')) +
      group(t("الملفات", "Files"), command('save', t("حفظ", "Save"), 'save') + command('backup', t("حفظ نسخة احتياطية", "Save backup"), 'backup') +
        command('restore', t("فتح نسخة احتياطية", "Open backup"), 'restore') + command('import-document', t('استيراد Word أو PDF','Import Word or PDF'), 'folder') + command('export', t("تصدير Word أو PDF", "Export Word or PDF"), 'export'))) +
    controls('home',
      group(t("تحرير", "Editing"), command('find', t("بحث في الكتاب", "Find in book"), 'finder'), 'ribbon-find') +
      group(t("الحافظة", "Clipboard"), line([
          smallButton('paste', t("لصق (Ctrl+V)", "Paste (Ctrl+V)"), 'paste'),
          smallButton('cut', t("قص (Ctrl+X)", "Cut (Ctrl+X)"), 'cut'),
          smallButton('copy', t("نسخ (Ctrl+C)", "Copy (Ctrl+C)"), 'copy'),
        ].join('')) + line(smallButton('undo', t("تراجع (Ctrl+Z)", "Undo (Ctrl+Z)"), 'undo') + smallButton('redo', t("إعادة (Ctrl+Y)", "Redo (Ctrl+Y)"), 'redo'))) +
      group(t("الخط", "Font"), line(`<select id="typeface" aria-label="${t("خط الكتاب", "Book font")}" title="${t("يُطبّق الخط على الكتاب كله", "Applies to the whole book")}">${fontOptions('Amiri')}</select>`) +
        line(smallButton('bold', t("خط عريض (Ctrl+B)", "Bold (Ctrl+B)"), 'bold') + smallButton('italic', t("خط مائل (Ctrl+I)", "Italic (Ctrl+I)"), 'italic') + smallButton('underline', t("تسطير (Ctrl+U)", "Underline (Ctrl+U)"), 'underline'))) +
      group(t("الفقرة", "Paragraph"), line(smallButton('rtl', t("اتجاه من اليمين إلى اليسار", "Right to left"), 'rtl') + smallButton('ltr', t("اتجاه من اليسار إلى اليمين", "Left to right"), 'ltr') +
        smallButton('bullet', t("تعداد نقطي", "Bullets"), 'bullet') + smallButton('numbered', t("تعداد رقمي", "Numbered list"), 'numbered')) +
        line('<button type="button" class="small" data-action="first-line-indent" aria-label="'+t('إزاحة السطر الأول فقط','Indent first line only')+'" title="'+t('إزاحة السطر الأول فقط','Indent first line only')+'">1↦</button>' +
          smallButton('paragraph-indent-more',t('زيادة إزاحة الفقرة كاملةً','Increase whole paragraph indent'),'indent') +
          smallButton('paragraph-indent-less',t('تقليل إزاحة الفقرة كاملةً','Decrease whole paragraph indent'),'outdent') +
          smallButton('quote', t("إزاحة الفقرة كاقتباس", "Format as quotation"), 'quote'))) +
      group(t("الأنماط", "Styles"), line(`<select id="block" aria-label="${t("نمط الفقرة الحالية", "Current paragraph style")}">
        <option value="0">${t("نص عادي", "Normal")}</option><option value="1">${t("عنوان رئيسي", "Main heading")}</option>
        <option value="2">${t("عنوان فرعي", "Subheading")}</option><option value="3">${t('عنوان · المستوى ٣','Heading 3')}</option>
        <option value="4">${t('عنوان · المستوى ٤','Heading 4')}</option>
        <option value="subtitle">${t('عنوان وصفي','Subtitle')}</option>
        <option value="pull-quote">${t('اقتباس مُبرز','Pull quote')}</option>
        </select>`) + line(
        `<button type="button" class="small" data-action="heading-2" title="${t('نمط عنوان فرعي ٢ للفقرة','Apply Heading 2 to paragraph')}" aria-label="${t('نمط عنوان فرعي ٢ للفقرة','Apply Heading 2 to paragraph')}">H2</button>
          <button type="button" class="small" data-action="heading-3" title="${t('نمط عنوان فرعي ٣ للفقرة','Apply Heading 3 to paragraph')}" aria-label="${t('نمط عنوان فرعي ٣ للفقرة','Apply Heading 3 to paragraph')}">H3</button>`)) +
      group(t("عبارات شائعة", "Common phrases"), line(`<button type="button" class="quick-phrase" data-action="phrase-prayer" aria-label="${t("إدراج رمز ﷺ", "Insert ﷺ")}" title="${t("إدراج رمز ﷺ", "Insert ﷺ")}">ﷺ</button>
        <button type="button" class="quick-phrase" data-action="phrase-prayer-full" title="${t("إدراج صلى الله عليه وسلم", "Insert صلى الله عليه وسلم")}">صلى الله عليه وسلم</button>`) +
        line(`<button type="button" class="quick-phrase" data-action="phrase-mercy">رحمه الله</button>
        <button type="button" class="quick-phrase" data-action="phrase-pleased">رضي الله عنه</button>` +
          smallButton('signs', t("عبارات ورموز أخرى", "More phrases and symbols"), 'signs')), 'phrase-group') +
      group(t('البسملة والحمد','Opening phrases'), line(`<button type="button" class="quick-phrase" dir="rtl" data-action="phrase-bismillah" aria-label="${t('إدراج البسملة','Insert Bismillah')}"><span class="basmala-full">${commonPhrases['phrase-bismillah']}</span><span class="basmala-short">البسملة</span></button>`) +
        line(`<button type="button" class="quick-phrase" dir="rtl" data-action="phrase-hamd">${commonPhrases['phrase-hamd']}</button><button type="button" class="quick-phrase" dir="rtl" data-action="phrase-willing">${commonPhrases['phrase-willing']}</button>`) + line(`<button type="button" class="quick-phrase" dir="rtl" data-action="phrase-amma">${commonPhrases['phrase-amma']}</button>`), 'phrase-group ribbon-basmala') +
      '<div id="ribbon-home-custom" style="display:contents"></div>') +
    controls('insert',
      group(t("الكتاب", "Book"), command('new-chapter', t("فصل جديد", "New chapter"), 'new') + command('subheading', t("عنوان فرعي…", "Subheading…"), 'h2')) +
      group(t("نص", "Text"), command('insert-quote', t("اقتباس يدوي", "Manual quotation"), 'quote')) +
      group(t('النصوص الموثقة','Research sources'),command('insert-quran',t('القرآن','Qur’an'),'book') +
        command('sunnah',t('السنة','Sunnah'),'bookText') + command('sources',t('مكتبة الكتب','Book library'),'finder')) +
      group(t("صور وبيانات", "Pictures and data"), command('insert-picture', t("صورة", "Picture"), 'restore') +
        command('insert-data', t("جدول أو رسم", "Table or chart"), 'tree')) +
      group(t('فواصل', 'Breaks'), command('page-break', t('فاصل صفحات', 'Page break'), 'new') + command('scene-divider', t('فاصل زخرفي', 'Decorative divider'), 'signs'))) +
    controls('layout',
      group(t("إعداد الصفحة", "Page setup"), `<label class="ribbon-field">${t('حجم الورق','Paper size')} <select id="ribbon-paper" aria-label="${t("حجم الورق", "Paper size")}" dir="ltr">
        <option>A5</option><option>A4</option></select></label>` +
        command('page-margins', t("الهوامش", "Margins"), 'brush')  + command('layout', t("حجم الخط وتباعد السطور", "Font size and line spacing"), 'text')) +
      group(t('عرض صفحات الطباعة','Print page display'),command('page-proof-one',t('صفحة واحدة','One page'),'eye') +
        command('page-proof-two',t('صفحتان','Two pages'),'bookText')) +
      group(t("إعداد الكتاب", "Book setup"), command('setup',t('الغلاف','Cover'),'book') +
        command('running-furniture',t('رأس الصفحة وتذييلها','Header and footer'),'text') +
        command('volumes', t("تقسيم إلى مجلدات", "Organise volumes"), 'library') + command('split-chapter', t("تقسيم الفصل", "Split chapter"), 'tree'))) +
    controls('references',
      group(t("فهرس المحتويات", "Table of contents"), command('contents', t("فهرس المحتويات", "Table of contents"), 'tree')) +
      group(t('إدراج حاشية','Insert a footnote'),command('new-note',t('حاشية رقمية','Numbered note'),'footnote') +
        command('note-T',t('ملاحظة مترجم · T','Translator’s note · T'),'text') +
        command('note-E',t('إيضاح · E','Explanation · E'),'notes') + command('note-R',t('مرجع · R','Reference · R'),'book')) +
      group(t('الحواشي والاقتباسات','Notes and quotations'),command('note-headings',t('عناوين الحواشي','Footnote section titles'),'pencil') +
        command('show-notes', t("حواشي الفصل", "Chapter footnotes"), 'notes') + command('show-quotes', t("اقتباسات الفصل", "Chapter quotations"), 'quote'))) +
    controls('review',
      group(t('التدقيق','Proofing'),command('spell-review',t('التدقيق الإملائي','Spelling'),'check') +
        command('prose-review',t('الترقيم والقواعد','Punctuation and grammar'),'check'))) +
    controls('view',
      group(t("طريقة العرض", "View"), command('preview', t("معاينة القراءة المتصلة", "Continuous reading preview"), 'eye') +
        command('page-proof', t('صفحات الطباعة', 'Print pages'), 'eye') +
        command('illustrations',t('الأشكال والجداول','Figures and tables'),'tree') +
        command('translate', t('مساحة الترجمة', 'Translation workspace'), 'text') +
        command('toggle-sidebar', t("جزء التنقل", "Navigation pane"), 'side')) +
      group(t("مساعدة", "Help"), command('help', t("دليل ورّاق", "Warraq guide"), 'help') +
        command('sample', t("أمثلة جاهزة", "Examples"), 'bookText')))

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[role=tab]'))
  let current: RibbonTab = 'home'
  function show(tab: RibbonTab, focus = false) {
    current = tab
    for (const b of buttons) {
      const on = b.dataset.ribbon === tab
      b.setAttribute('aria-selected', String(on))
      b.tabIndex = on ? 0 : -1
      const pane = document.getElementById(b.getAttribute('aria-controls')!)!
      pane.hidden = !on
      if (on && focus) b.focus()
    }
  }
  root.querySelector('[role=tablist]')!.addEventListener('click', (ev) => {
    const tab = (ev.target as HTMLElement).closest<HTMLButtonElement>('[role=tab]')
    if (tab) show(tab.dataset.ribbon as RibbonTab)
  })
  root.querySelector('[role=tablist]')!.addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent
    const target = (ev.target as HTMLElement).closest<HTMLButtonElement>('[role=tab]')
    const i = tabs.findIndex(([id]) => id === (target?.dataset.ribbon || current))
    // The first tab is on the right in Arabic. Arrows follow physical positions.
    const forward = isEnglish() ? 'ArrowRight' : 'ArrowLeft'
    const backward = isEnglish() ? 'ArrowLeft' : 'ArrowRight'
    const next = ev.key === forward ? (i + 1) % tabs.length
      : ev.key === backward ? (i + tabs.length - 1) % tabs.length
        : ev.key === 'Home' ? 0
          : ev.key === 'End' ? tabs.length - 1
            : -1
    if (next < 0) return
    ev.preventDefault()
    show(tabs[next][0], true)
  })
  root.addEventListener('mousedown', (ev) => {
    if ((ev.target as Element).closest('[role=tabpanel] button')) ev.preventDefault()
  })
  const refresh = () => {
    const html = homeShortcutButtons()
    root.querySelector('#ribbon-home-custom')!.innerHTML = html ? group(t('اختصاراتي','My shortcuts'), html) : ''
  }
  refresh()
  return { show, refresh, focusTab: () => show(current, true) }
}
