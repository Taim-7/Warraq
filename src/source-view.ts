import { t } from './locale.ts'
import type { Editor } from '@tiptap/core'
import { digits, escape as e } from './book.ts'
import {
  asciiDigits,
  collectionLabels,
  creditText,
  HADITH_NOTICE,
  sourceExcerpt,
  hadithKind,
  locationOnlyHadith,
  hadithOrigin,
  quranSelection,
  quranExcerpt,
  quranVerses,
  searchKey,
  sourcePageSize,
  type QuoteHit,
  type SourceKind,
  type SourceMatch,
  type SurahText,
} from './sources.ts'
import { $, action, endForm, field, options } from './view.ts'
import { alignField, dialog, editBox, insertSourceBox, modal, placeField, quranForEdit, replaceQuranReceipt, toast } from './workspace.ts'
import type { Align } from './project.ts'
import { asInline, quoteFormatField, setupQuoteFormat } from './quote-format.ts'
import { rtlExcerptKeys } from './excerpt-selection.ts'
import { booksTabs, shamelaView, type BookTabs } from './shamela-view.ts'
import type { QuranMatch } from './quran-search.ts'

const api = () => window.warraq
const value = (f: FormData, key: string) => String(f.get(key) || '').trim()
const live = (f: HTMLFormElement) => modal.open && modal.contains(f)
function localLink(form: HTMLFormElement) {
  for (const b of form.querySelectorAll<HTMLButtonElement>('[data-source-site]'))
    b.onclick = () => {
      const site = b.dataset.sourceSite as Parameters<Window['warraq']['sourceLink']>[0]
      void api()
        .sourceLink(site)
        .catch(() => toast(t('تعذّر فتح صفحة المصدر.','Could not open the source page.')))
    }
}
export function quranPicker(editor: Editor, id?: string) {
  const previous = id ? quranForEdit(editor, id) : undefined
  const receipt = previous?.origin?.kind === 'tanzil' ? previous.origin : undefined
  if (id && !receipt) return
  let selected: SurahText | undefined
  let revision = 0
  const f = dialog(
    receipt ? t('تغيير مدى الآيات','Change verse range') : t('القرآن الكريم','Qur’an'),
    `<div id="ayah-browser" class="source-grid" data-picked="false">
      <section class="source-list">
        ${field('surah-search', t('اسم السورة، رقمها أو كلمات من الآية','Surah name, number, or words from a verse'), receipt ? String(receipt.surah) : '', 'dir="auto" autocomplete="off" autofocus maxlength="180" placeholder="' + t('مثل: البقرة أو ٢:٢٥٥', 'e.g. Al-Baqarah or 2:255') + '"')}
        <p id="quran-search-status" class="eyebrow" role="status"></p>
        <div id="surah-options" class="source-results" aria-label="${t('السور','Surahs')}">${t('جارٍ فتح فهرس السور…','Loading surah index…')}</div>
        <button type="button" id="more-ayah-matches" class="outlined" hidden>${t('مزيد من الآيات المطابقة','More matching verses')}</button>
      </section>
      <section id="ayah-controls" hidden>
        <div class="pair">
          <label class="field"><span>${t('من الآية','From verse')}</span><select name="first" disabled></select></label>
          <label class="field"><span>${t('إلى الآية','To verse')}</span><select name="last" disabled></select></label>
        </div>
        <button type="button" id="all-ayahs" class="outlined" disabled>${t('اختيار السورة كاملة','Select the whole surah')}</button>
        <div id="surah-preview" class="source-preview">
          <p id="surah-range-line" class="eyebrow"></p>
          <div id="surah-passage" hidden>
            <p id="surah-basmala" data-basmala data-source-copy="tanzil" dir="rtl" hidden></p>
            <label for="ayah-excerpt-text" class="eyebrow">${t('نص الآيات','Verse text')}</label>
            <textarea id="ayah-excerpt-text" class="hadith-text ayah-text" aria-describedby="ayah-select-help ayah-excerpt-status" rows="5" dir="rtl" lang="ar" readonly data-source-copy="tanzil"></textarea>
            <small id="ayah-select-help" class="muted">${t('ظلّل كلمات كاملة بالفأرة أو بمفتاح Shift مع الأسهم. تفصل بين الآيات أسطر جديدة.','Select whole words with the mouse or Shift and the arrow keys. Verses are separated by line breaks.')}</small>
          </div>
        </div>
        <p id="ayah-excerpt-status" class="muted" role="status"></p>

      </section>
    </div>
    <div id="ayah-insert-controls" hidden>
    ${receipt ? '' : quoteFormatField('inline')}
    ${receipt ? '<p class="muted">' + t('تغيير الآيات لا يغيّر مكان الاقتباس أو شكله.', 'Changing the verses keeps the quotation in the same place and format.') + '</p>'
      : '<details class="insert-options" data-quote-box-controls><summary>' + t('محاذاة الإطار ومكانه','Box alignment and position') + '</summary><div class="pair">' + alignField('center') + placeField() + '</div></details>'}
    <div class="dialog-actions source-insert-actions"><button class="primary" type="submit" disabled>${receipt ? t('حفظ المدى كاملًا','Save full range') : t('إدراج المدى كاملًا','Insert full range')}</button>
      <button type="button" id="insert-ayah-excerpt" class="outlined" disabled>${receipt ? t('حفظ الجزء المحدّد','Save selected excerpt') : t('إدراج الجزء المحدّد','Insert selected excerpt')}</button>
    </div></div>
    <div class="source-actions quran-footer">
      <button type="button" data-source-site="tanzil" class="link-button source-credit" dir="ltr">Tanzil Project ↗</button>
      ${receipt ? '' : action('manual-quran', t('لصق نص تحققت منه','Paste text I checked'), 'pencil', 'outlined')}${action('close', t('إلغاء','Cancel'), 'close')}
    </div>`,
    'source-picker quran-picker',
    (form) => {
      if (!selected || !live(form)) return
      const data = new FormData(form)
      const q = quranSelection(selected, Number(data.get('first')), Number(data.get('last')))
      if (id) replaceQuranReceipt(editor, id, q)
      else insertSourceBox(editor, { ...q, align: (value(data, 'align') || 'center') as Align }, value(data, 'place'), asInline(form))
    },
  )
  const format = receipt ? undefined : setupQuoteFormat(f)
  const search = f.elements.namedItem('surah-search') as HTMLInputElement
  const first = f.elements.namedItem('first') as HTMLSelectElement,
    last = f.elements.namedItem('last') as HTMLSelectElement
  const submit = f.querySelector<HTMLButtonElement>('[type=submit]')!
  const optionsList = $('surah-options')
  const all = $<HTMLButtonElement>('all-ayahs')
  const range = $<HTMLTextAreaElement>('ayah-excerpt-text')
  const excerptButton = $<HTMLButtonElement>('insert-ayah-excerpt')
  const status = $('ayah-excerpt-status')
  const chosen = () => selected && quranExcerpt(selected, Number(first.value), Number(last.value), range.selectionStart, range.selectionEnd)
  function selectionChanged() {
    const part = chosen()
    excerptButton.disabled = !part
    excerptButton.className = part ? 'primary' : 'outlined'
    submit.className = part ? 'outlined' : 'primary'
    format?.suggest(part || first.value === last.value ? 'inline' : 'box')
    const msg = part
      ? part.locator + (part.origin.excerpt ? t(' · […] تعني أن النص مقتطف.', ' · […] marks omitted words.') : '')
      : range.selectionStart !== range.selectionEnd && range.selectionEnd - range.selectionStart < range.value.length
        ? t('حدّد كلمة كاملة أو أكثر.','Select one or more whole words.')
        : ''
    if (status.textContent !== msg) status.textContent = msg
  }
  for (const event of ['select','selectionchange','pointerup','keyup'])
    range.addEventListener(event, selectionChanged)
  excerptButton.onclick = () => {
    const part = chosen()
    if (!part || !live(f)) return
    const a = new FormData(f)
    if (id) replaceQuranReceipt(editor, id, part)
    else insertSourceBox(editor, { ...part, align: (value(a, 'align') || 'center') as Align }, value(a, 'place'), asInline(f))
  }
  function limits(a: number, start = 1) {
    return Array.from(
      { length: a - start + 1 },
      (_, i) => [String(i + start), digits(i + start)] as [string, string],
    )
  }
  function renderPreview(restore = false) {
    if (!selected) return
    const start = Number(first.value), end = Number(last.value)
    const { verses, preface } = quranVerses(selected, start, end)
    $('surah-range-line').textContent = selected.name + ' · ' + quranSelection(selected, start, end).locator
    const basmala = $('surah-basmala')
    basmala.textContent = preface
    basmala.hidden = !preface
    $('surah-passage').hidden = false
    range.value = verses.join('\n')
    range.setSelectionRange(0, 0)
    const old = restore ? receipt?.excerpt : undefined
    if (old) {
      const prefix = preface ? preface.length + 1 : 0
      if (old.length === range.value.length + prefix && old.start >= prefix) {
        range.setSelectionRange(old.start - prefix, old.end - prefix)
      }
    }
    rtlExcerptKeys(range, selectionChanged)
    selectionChanged()
    if (old && preface && old.start < preface.length + 1)
      status.textContent = t('الاقتباس المحفوظ يشمل البسملة الافتتاحية. يبقى كما هو حتى تحفظ تحديدًا جديدًا.', 'The saved excerpt includes the opening basmala. It remains unchanged until you save a new selection.')
  }
  first.onchange = () => {
    if (!selected) return
    const start = Number(first.value)
    last.innerHTML = options(limits(selected.count, start), Math.max(start, Number(last.value)))
    renderPreview()
  }
  last.onchange = () => renderPreview()
  all.onclick = () => {
    if (!selected) return
    first.value = '1'
    last.innerHTML = options(limits(selected.count), selected.count)
    renderPreview()
  }
  f.querySelector('[data-action=manual-quran]')?.addEventListener('click', () => editBox(editor, 'quran'))
  localLink(f)
  void api()
    .surahs()
    .then((suras) => {
      if (!live(f)) return
      let searchRevision = 0, wait = 0, matches: QuranMatch[] = [], total = 0, loaded = 0
      const stats = $('quran-search-status')
      const more = $<HTMLButtonElement>('more-ayah-matches')
      const numberText = (n: number) => t(digits(n),String(n))
      const matchingSurahs = () => {
        const raw = asciiDigits(search.value.trim()), key = searchKey(raw)
        return suras.filter(r => /^\d+$/u.test(raw) ? r.number === Number(raw) :
          searchKey(r.name + ' ' + r.translit).includes(key))
      }
      function render() {
        const list = matchingSurahs()
        const rows = matches.filter(v => v.verse !== 1 || !list.some(sura => sura.number === v.surah))
        optionsList.innerHTML =
          list.map(r => `<button type="button" class="source-result" data-sura="${r.number}" aria-pressed="${selected?.number === r.number}">
            <b dir="ltr">${numberText(r.number)}</b><span>${e(r.name)}</span><small>${numberText(r.count)} ${t('آيات','verses')}</small></button>`).join('') +
          (rows.length ? '<p class="eyebrow quran-match-label">' + t('آيات مطابقة','Matching verses') + '</p>' : '') +
          rows.map(r => `<button type="button" class="source-hit" data-sura="${r.surah}" data-verse="${r.verse}" aria-pressed="${selected?.number === r.surah && Number(first.value) === r.verse}">
            <strong dir="rtl">${e(r.title)} · ${t('الآية ', 'verse ')}${numberText(r.verse)}</strong><span dir="rtl">${e(r.snippet)}</span></button>`).join('')
        more.hidden = loaded >= total
      }
      async function searchVerses(append = false) {
        const raw = search.value.trim(), seq = ++searchRevision
        window.clearTimeout(wait)
        if (!append) { matches = []; total = loaded = 0 }
        if (!live(f)) return
        stats.textContent = raw ? '' : t('١١٤ سورة','114 surahs')
        render()
        if (!raw || /^\d+$/u.test(asciiDigits(raw))) {
          if (raw && !matchingSurahs().length) stats.textContent = t('أدخل رقم سورة من ١ إلى ١١٤.', 'Enter a surah number from 1 to 114.')
          return
        }
        more.disabled = true
        try {
          const result = await api().searchQuran(raw, loaded)
          if (seq !== searchRevision || !live(f)) return
          matches.push(...result.results)
          total = result.count
          loaded += result.results.length
          render()
          stats.textContent = !matches.length && !matchingSurahs().length
            ? t('لا نتائج. جرّب كلمات أخرى أو اكتب رقم السورة والآية مثل ٢:٢٥٥.','No matches. Try different words or a verse address like 2:255.')
            : ''
        } catch {
          if (seq === searchRevision && live(f)) stats.textContent = t('تعذّر البحث في نص المصحف.','Could not search the Qur’an text.')
        } finally { if (seq === searchRevision && live(f)) more.disabled = false }
      }
      search.oninput = () => {
        ++searchRevision
        window.clearTimeout(wait)
        matches = []; total = loaded = 0
        render()
        wait = window.setTimeout(() => void searchVerses(),120)
      }
      search.onkeydown = (event) => {
        if (event.isComposing) return
        if (event.key === 'Enter') {
          event.preventDefault()
          if (optionsList.querySelectorAll('button[data-sura]').length === 1 && search.value.trim())
            optionsList.querySelector<HTMLButtonElement>('button[data-sura]')?.click()
          else void searchVerses()
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          optionsList.querySelector<HTMLButtonElement>('button[data-sura]')?.focus()
        }
      }
      more.onclick = () => void searchVerses(true)
      optionsList.onkeydown = (event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        const buttons = Array.from(optionsList.querySelectorAll<HTMLButtonElement>('button[data-sura]'))
        const step = event.key === 'ArrowDown' ? 1 : -1
        const i = buttons.indexOf(event.target as HTMLButtonElement) + step
        if (i === -1) search.focus()
        else buttons[i]?.focus()
      }
      const show = async (number: number, restoreSelection = false, verse = 1) => {
        const seq = ++revision
        selected = undefined
        first.disabled = last.disabled = all.disabled = submit.disabled = excerptButton.disabled = true
        $('surah-passage').hidden = true
        status.textContent = ''
        try {
          const got = await api().surah(number)
          if (!live(f) || seq !== revision) return
          selected = got
          $('ayah-browser').dataset.picked = 'true'
          $('ayah-controls').hidden = $('ayah-insert-controls').hidden = false
          first.disabled = last.disabled = all.disabled = false
          const start = restoreSelection && receipt ? receipt.first : verse
          const end = restoreSelection && receipt ? receipt.last : verse
          first.innerHTML = options(limits(got.count), start)
          last.innerHTML = options(limits(got.count, start), end)
          render()
          renderPreview(restoreSelection)
          submit.disabled = false
          first.focus()
        } catch {
          toast(t('تعذّر فتح السورة من نسخة المصحف المحلية.','Could not open the surah from the local Quran text.'))
        }
      }
      optionsList.onclick = (event) => {
        const b = (event.target as HTMLElement).closest<HTMLElement>('[data-sura]')
        if (b) void show(Number(b.dataset.sura), false, Number(b.dataset.verse || 1))
      }
      void searchVerses()
      if (receipt) void show(receipt.surah, true)
    })
    .catch(() => {
      if (live(f)) optionsList.textContent = t('تعذّر فتح ملف المصحف المحلي.','Could not open the local Quran file.')
    })
}

export function searchLibrary(editor: Editor, citedPage?: string) {
  shamelaView(editor, libraryTabs(editor), {citedPage})
}
function libraryTabs(editor: Editor): BookTabs {
  return { books: () => searchLibrary(editor), local: () => sourceLibrary(editor,'local'),
    personal: () => sourceLibrary(editor,'personal') }
}
const collections = ['bukhari','muslim','abudawud','tirmidhi','nasai','ibnmajah','ahmad','darimi','malik','adabmufrad','ibnjarud'] as const
type SourcePlace = SourceKind | 'installed'
export function sourceLibrary(editor: Editor, initial: SourcePlace = 'installed', focusId?: string, editionId = '', initialQuery = '') {
  let current = initial
  const sunnah = initial !== 'local' && initial !== 'personal'
  const title = sunnah ? t('السنة والحديث','Sunnah and hadith') : t('مكتبة الكتب','Book library')
  let selected: QuoteHit | undefined
  let revision = 0
  let timer = 0
  let skip = 0
  let bookKind: SourceKind | undefined
  let textBox: HTMLTextAreaElement | undefined
  const f = dialog(
    title,
    `${sunnah ? `<div id="hadith-collections" class="collection-list" role="group" aria-label="${t('مجموعات الحديث المثبّتة','Installed hadith collections')}">
      <button type="button" class="outlined" data-collection="installed">${t('كل المجموعات','All collections')}</button>
      ${collections.map(kind=>`<button type="button" class="outlined" data-collection="${kind}"><span dir="rtl">${e(collectionLabels[kind].title)}</span></button>`).join('')}
    </div>` : booksTabs(initial === 'personal' ? 'personal' : 'local')}
    <p class="muted" id="source-description"></p>
    <div id="local-book-actions" class="source-actions" hidden>
      ${action('import-local-book', t('إضافة كتاب نصي…','Add a plain-text book…'), 'plus', 'outlined')}
      ${action('import-book-folder', t('إضافة مجلد كتب نصية…','Add a folder of text books…'), 'folder', 'outlined')}
      ${action('remove-local-book', t('إزالة النسخة من الفهرس…','Remove edition from index…'), 'trash', 'outlined')}
    </div>
    <label id="local-edition-field" class="field" hidden><span>${t('تصفية حسب الكتاب والطبعة','Filter by book and edition')}</span>
      <select name="local-edition"><option value="">${t('جميع الكتب المستوردة','All imported books')}</option></select>
    </label>
    <div class="source-grid" id="source-library">
      <section class="source-list">
        <div class="source-search-fields">
          ${field('source-query', t('كلمات من الحديث أو رقمه','Hadith words or edition number'), initialQuery, 'autocomplete="off" dir="auto" autofocus maxlength="180"')}
          <label class="field" id="source-book-field"><span>${t('الكتاب (اختياري)','Book within this collection (optional)')}</span><select name="source-book" disabled><option value="">${t('جميع الكتب','All books')}</option></select></label>
        </div>
        <details id="source-filters">
          <summary>${t('الباب والجزء والصفحة','Chapter, volume and page filters')}</summary>
          <label class="field"><span>${t('الباب','Chapter')}</span><select name="source-chapter" disabled></select></label>
          <div class="pair">
            ${field('source-volume', t('الجزء','Volume'), '', 'inputmode="numeric" maxlength="4"')}
            ${field('source-page', t('الصفحة','Page'), '', 'inputmode="numeric" maxlength="4"')}
          </div>
          ${field('source-number', t('رقم الحديث في الطبعة','Hadith number in this edition'), '', 'maxlength="28"')}
        </details>
        ${sunnah ? `<button type="button" data-source-site="dorar" class="link-button" title="${t('يفتح الموقع في المتصفح من غير إرسال نص البحث','Opens the website in your browser without sending your search text')}">${t('افتح الدرر السنية ↗','Open Dorar ↗')}</button>
        <button type="button" id="sunnah-online" class="link-button" hidden>${t('ابحث في كتب السنة على الشاملة ↗','Search Sunnah in Shamela online ↗')}</button>` : ''}
        <div id="source-count" class="eyebrow" aria-live="polite"></div>
        <div id="source-results" class="source-results" aria-label="${t('نتائج البحث','Search results')}"></div>
        <div id="source-pages" class="source-pages" hidden>
          <button type="button" id="source-prev" class="outlined">${t('السابق','Previous')}</button>
          <button type="button" id="source-next" class="outlined">${t('التالي','Next')}</button>
        </div>
      </section>
      <section id="source-detail-pane" aria-label="${t('نص المصدر','Source text')}" hidden>
        <div id="source-detail" class="source-preview">${t('اختر نتيجة لعرض النص والمرجع.','Choose a result to see its text and reference.')}</div>
        <p id="excerpt-state" class="muted" role="status"></p>
      </section>
    </div>
    <div id="personal-actions" class="source-actions" hidden>
       ${action('new-personal', t('حفظ اقتباس جديد','Save a new quotation'), 'plus', 'outlined')}
       ${action('import-personal-text', t('استيراد نص محلي','Import local text'), 'restore', 'outlined')}
       ${action('import-personal', t('استيراد اقتباسات','Import quotations'), 'restore', 'outlined')}
       ${action('export-personal', t('حفظ نسخة من اقتباساتي','Back up my quotes'), 'backup', 'outlined')}
    </div>
    ${sunnah ? `<details id="hadith-acknowledgements" class="muted">
      <summary>${t('المصادر والتراخيص','Source acknowledgements')}</summary>
      <p dir="ltr">${e(HADITH_NOTICE)}</p>
      <button type="button" data-source-site="samt" class="link-button">${t('مصدر النص الرقمي ↗','Digital source ↗')}</button>
    </details>` : ''}
    <div id="hadith-actions" class="source-actions" hidden>
      <button type="button" id="hadith-edition-link" class="link-button">${t('افتح الطبعة ↗','Open edition ↗')}</button>
    </div>
    <div class="source-insert-tray" hidden>${quoteFormatField()}
    <details class="insert-options" data-quote-box-controls>
      <summary>${t('المحاذاة ومكان الإدراج','Alignment and placement')}</summary>
      <div class="pair">${alignField('start')}${placeField()}</div>
    </details>
      <div class="dialog-actions source-insert-actions">
        <button type="button" id="insert-full" class="outlined" disabled>${t('إدراج الحديث كاملًا','Insert full hadith')}</button>
        <button type="button" id="insert-excerpt" class="primary" disabled>${t('إدراج الجزء المحدد','Insert selected excerpt')}</button>
        ${action('close', t('إلغاء','Cancel'), 'close')}
      </div>
    </div>`,
    sunnah ? 'source-picker library-picker sunnah-picker' : 'source-picker library-picker local-library-picker',
  )
  const format = setupQuoteFormat(f)
  const input = f.elements.namedItem('source-query') as HTMLInputElement
  const book = f.elements.namedItem('source-book') as HTMLSelectElement
  const chapter = f.elements.namedItem('source-chapter') as HTMLSelectElement
  const localEdition = f.elements.namedItem('local-edition') as HTMLSelectElement
  const removeEdition = f.querySelector<HTMLButtonElement>('[data-action=remove-local-book]')!
  removeEdition.disabled = true
  async function editions(prefer = localEdition.value) {
    const all = await api().localEditions()
    if (!live(f) || current !== 'local') return false
    localEdition.innerHTML = options([['', t('جميع الكتب المستوردة','All imported books')],
      ...all.map(b => [b.id, [b.title, b.author, b.edition].filter(Boolean).join(' · ')] as [string,string])], prefer)
    removeEdition.disabled = !localEdition.value
    return true
  }
  const filterInput = (name: string) => f.elements.namedItem('source-' + name) as HTMLInputElement
  const location = (name: string) => {
    const value = asciiDigits(filterInput(name).value.trim())
    if (!value) return undefined
    if (!/^[0-9]{1,4}$/.test(value) || +value < 1) throw new Error('Invalid page or volume')
    return +value
  }

  const prev = $<HTMLButtonElement>('source-prev'), next = $<HTMLButtonElement>('source-next')
  const detail = $('source-detail'), rows = $('source-results'), status = $('source-count')
  const excerptState = $('excerpt-state')
  const full = $<HTMLButtonElement>('insert-full'), part = $<HTMLButtonElement>('insert-excerpt')
  const tray = f.querySelector<HTMLElement>('.source-insert-tray')!
  const choosePart = () =>
    selected && textBox ? sourceExcerpt(selected, textBox.selectionStart, textBox.selectionEnd) : undefined
  function checkSelection() {
    if (!selected || !textBox) return
    const excerpt = choosePart()
    part.disabled = !excerpt || !editor.isEditable
    format.suggest(excerpt || !hadithOrigin(selected.origin) ? 'inline' : 'box')
    part.classList.toggle('primary', !!excerpt)
    full.classList.toggle('primary', !excerpt)
    full.classList.toggle('outlined', !!excerpt)
    const length = textBox.selectionEnd - textBox.selectionStart
    const msg = excerpt
      ? t('الجزء جاهز للإدراج. تظهر […] حيث حُذف شيء من النص.','Excerpt ready. […] marks omitted text.')
      : length && length < textBox.value.length
        ? t('حدّد كلمة كاملة أو أكثر من النص.','Select at least one whole word.')
        : selected.origin.excerpt ? t('هذا النص مقتطف محفوظ؛ يمكنك إدراجه كما هو.', 'This is an existing excerpt. Insert it as saved.')
          : t('ظلّل جزءًا من النص، أو أدرجه كاملًا.','Select part of the text, or insert it in full.')
    if (excerptState.textContent !== msg) excerptState.textContent = msg
  }
  function clear(prompt = t('اختر نتيجة لعرض النص والمرجع.','Choose a result to see its text and reference.')) {
    selected = textBox = undefined
    full.disabled = part.disabled = true
    detail.textContent = prompt
    tray.hidden = true
    $('hadith-actions').hidden = true
    $('source-detail-pane').hidden = true
    excerptState.textContent = ''
  }
  async function choose(kind: SourceKind, id: string) {
    const seq = ++revision
    clear(t('جارٍ فتح النص…','Opening source…'))
    $('source-detail-pane').hidden = false
    for (const r of rows.querySelectorAll<HTMLButtonElement>('[data-result]'))
      r.setAttribute('aria-pressed', String(r.dataset.result === id))
    const q = await api().sourceDetail(kind, id)
    if (!live(f) || seq !== revision) return
    if (!q) {
      clear(t('تعذّر فتح هذه النتيجة.','Could not open this result.'))
      $('source-detail-pane').hidden = false
      return
    }
    selected = q
    format.suggest(hadithOrigin(q.origin) ? 'box' : 'inline')
    const attribution = current === 'local' && q.origin.kind === 'personal'
      ? t('بيانات الطبعة من إدخالك. راجعها قبل النشر.', 'Edition details added by you. Check them before publishing.') + (q.origin.url ? ' · ' + q.origin.url : '')
      : creditText(q.origin)
    detail.innerHTML = `<div class="source-detail-head"><strong>${e(q.source)}</strong><small>${e(q.locator)}</small></div>
      <label for="hadith-text" class="eyebrow">${hadithOrigin(q.origin) ? t('نص الحديث','Hadith text') : t('نص الاقتباس','Quotation text')}</label>
      <textarea id="hadith-text" class="hadith-text" readonly rows="6" dir="${hadithOrigin(q.origin) ? 'rtl' : 'auto'}" aria-describedby="hadith-select-help"></textarea>
      <small id="hadith-select-help" class="muted">${t('يمكن التحديد بالفأرة أو بمفتاح Shift مع الأسهم.','Select with the mouse or Shift and the arrow keys.')}</small>
      ${attribution ? `<p class="source-credit" dir="auto">${e(attribution)}</p>` : ''}`
    detail.scrollTop = 0
    tray.hidden = false
    $('hadith-actions').hidden = !hadithOrigin(q.origin)
    if (hadithOrigin(q.origin)) {
      const site = collectionLabels[q.origin.kind].site
      $<HTMLButtonElement>('hadith-edition-link').onclick = () => { void api().sourceLink(site).catch(() => toast(t('تعذّر فتح صفحة المصدر.','Could not open the source page.'))) }
    }
    full.disabled = !editor.isEditable
    full.classList.add('primary')
    full.classList.remove('outlined')
    textBox = $<HTMLTextAreaElement>('hadith-text')
    textBox.value = q.text
    if (hadithOrigin(q.origin)) textBox.dataset.sourceCopy = q.origin.kind
    textBox.setSelectionRange(0, 0)
    if (getComputedStyle(textBox).direction === 'rtl') rtlExcerptKeys(textBox, checkSelection)
    for (const event of ['select', 'selectionchange', 'keyup', 'pointerup'])
      textBox.addEventListener(event, checkSelection)
    checkSelection()
    // The readonly text gets focus for keyboard selection, not the insert button.
    textBox.focus({preventScroll:true})
  }

  function insert(excerpt: boolean) {
    const q = excerpt ? choosePart() : selected
    if (!q || !live(f) || !editor.isEditable) return
    try {
      const a = new FormData(f)
      insertSourceBox(editor, { ...q, scope: 'quote', align: (value(a, 'align') || 'start') as Align }, value(a, 'place'), asInline(f))
    } catch {
      toast(t('تعذّر إدراج النص. لم يتغيّر الفصل.','Could not insert the text. The chapter is unchanged.'))
    }
  }
  full.onclick = () => insert(false)
  part.onclick = () => insert(true)
  async function search() {
    window.clearTimeout(timer)
    // A debounce can finish after Escape has closed the picker, or after
    // Books replaced it. Do not touch another dialog or start a stale lookup.
    if (!live(f) || editor.isDestroyed) return
    const seq = ++revision
    clear()
    status.textContent = t('جارٍ البحث…','Searching…')
    rows.innerHTML = ''
    prev.disabled = next.disabled = true
    try {
      if (current === 'installed') {
        const query = input.value.trim()
        if (!searchKey(query)) {
          status.textContent = t('اختر مجموعة لتصفّحها، أو ابحث في المجموعات المثبّتة كلّها.', 'Choose a collection to browse, or search across all installed collections.')
          return
        }
        const batches = await Promise.allSettled(collections.map(kind=>api().sourceSearch(kind,
          searchKey(collectionLabels[kind].title) === searchKey(query) ? '' : query)))
        if (seq !== revision || !live(f)) return
        let total = 0, failures = 0
        rows.innerHTML = batches.map((reply,index)=>{
          if (reply.status === 'rejected') { failures++; return '' }
          const hit = reply.value, kind = collections[index]
          if (!hit.count) return ''
          total += hit.count
          return `<section class="hadith-match"><button type="button" data-collection="${kind}" class="link-button">
            <bdi>${e(collectionLabels[kind].title)}</bdi> · ${t(digits(hit.count),String(hit.count))}</button>
            ${hit.results.slice(0,3).map(row => resultButton(row)).join('')}</section>`
        }).join('')
        status.textContent = (total ? t(digits(total) + ' نتيجة', total + ' results') :
          t('لا نتائج في المجموعات المثبّتة.', 'No matches in the installed collections.')) +
          (failures ? t(' تعذّر فتح بعض المجموعات.', ' Some collections could not be opened.') : '')
        return
      }
      const kind = current
      const hit = await api().sourceSearch(kind, input.value.trim(), current === 'local' ? localEdition.value : book.value, skip, hadithKind(current) ? {
        chapter: chapter.value || undefined, volume: location('volume'), page: location('page'),
        number: filterInput('number').value.trim() || undefined,
      } : {})
      if (seq !== revision || !live(f)) return
      if (bookKind !== current) {
        bookKind = current
        book.innerHTML = options([['', t('جميع الكتب','All books')], ...hit.books.map((b) => [b, b.replace(/[.،\s]+$/u, '')] as [string, string])], '')
        book.disabled = hit.books.length === 0
      }
      const wanted = chapter.value
      chapter.innerHTML = options([['', t('جميع الأبواب','All chapters')], ...(hit.chapters || []).map((c) => [c,c] as [string,string])], wanted)
      if (!chapter.value) chapter.value = ''
      chapter.disabled = !(hit.chapters || []).length
      $('source-pages').hidden = hit.count <= sourcePageSize
      prev.disabled = skip < sourcePageSize
      next.disabled = skip + sourcePageSize >= hit.count
      status.textContent = (hit.count === 1 ? t('نتيجة واحدة','One result') : t(digits(hit.count) + ' نتيجة', hit.count + ' results')) +
        (hit.count > sourcePageSize ? t(' · عرض ', ' · Showing ') + t(digits(skip + 1), String(skip + 1)) + '–' + digits(Math.min(skip + sourcePageSize, hit.count)) : '')
      rows.innerHTML = hit.results.map(resultButton).join('') || '<p class="muted">' + (current === 'local' && hit.total === 0
            ? t('لا كتب هنا بعد. أضف ملفات من جهازك أو افتح تبويب الشاملة.', 'No books here yet. Add your local files or switch to the Shamela tab.')
            : t('لا نتائج. جرّب عبارة أقصر أو اختر مجموعة أخرى.','No matches. Try a shorter phrase or another collection.')) + '</p>'
      if (focusId) {
        const id = focusId
        focusId = undefined
        await choose(kind, id)
      }
    } catch {
      if (seq === revision && live(f)) status.textContent = t('تعذّر قراءة هذه المجموعة على جهازك.','Could not search this collection. Check the filters and try again.')
    }
  }
  const resultButton = (r: SourceMatch) => `<button type="button" class="source-hit" data-result="${e(r.id)}" data-result-kind="${e(r.kind)}" aria-pressed="false">
    <strong dir="auto">${e(r.title)}</strong><small dir="auto">${e(r.locator)}</small><span dir="auto">${e(r.snippet)}</span></button>`
  function select(kind: SourcePlace) {
    if (kind !== current && (!sunnah || kind === 'local' || kind === 'personal')) input.value = ''
    if (current !== kind || bookKind === undefined) {
      bookKind = undefined
      book.innerHTML = options([['',t('جميع الكتب','All books')]], '')
      book.disabled = true
    }
    if (current !== kind) {
      chapter.innerHTML = ''
      for (const name of ['volume','page','number']) filterInput(name).value = ''
    }
    current = kind
    const hasHadith = hadithKind(kind)
    $('source-filters').hidden = !hasHadith
    $('local-edition-field').hidden = kind !== 'local'
    $('local-book-actions').hidden = kind !== 'local'
    const pageOnly = hasHadith && locationOnlyHadith(kind)
    filterInput('number').closest<HTMLElement>('label')!.hidden = pageOnly
    skip = 0
    $('source-pages').hidden = true
    $('source-book-field').hidden = !hasHadith
    for (const b of f.querySelectorAll<HTMLButtonElement>('[data-source-tab],[data-collection]'))
      b.setAttribute('aria-pressed', String((b.dataset.sourceTab || b.dataset.collection) === kind))
    $('personal-actions').hidden = kind !== 'personal'
    $('hadith-actions').hidden = true
    full.textContent = !sunnah ? t('إدراج النص كاملًا','Insert full text') : t('إدراج الحديث كاملًا','Insert full hadith')
    input.previousElementSibling!.textContent = kind === 'local' ? t('ابحث في النص أو باسم الكتاب أو المؤلف','Search text, title or author') :
      kind === 'personal' ? t('ابحث عن قائل أو كتاب أو عبارة','Author, book or phrase') :
      pageOnly ? t('كلمات من الحديث','Hadith words') : t('كلمات من الحديث أو رقمه','Hadith words or edition number')
    $('source-description').textContent =
      kind === 'personal'
        ? t('هذه نصوص أضفتها أنت. راجع مصدر الاقتباس قبل نشره.','These are your own entries. Check the source before publishing.')
        : kind === 'local'
          ? t('تظهر هنا الكتب التي أضفتها. تُنقَل بيانات الطبعات كما أدخلتها.', 'These are books you imported. Edition details come from your files.')
          : ''
    $('source-description').hidden = kind !== 'local' && kind !== 'personal'
    input.placeholder = sunnah ? t('مثل: الأعمال بالنيات', 'e.g. الأعمال بالنيات') : ''
    if (kind === 'local') {
      clearTimeout(timer)
      const seq = ++revision
      clear()
      rows.innerHTML = ''
      status.textContent = t('جارٍ فتح كتبك المستوردة…','Opening your imported books…')
      const preferred = editionId || localEdition.value
      editionId = ''
      void editions(preferred).then((ready) => {
        if (ready && seq === revision) void search()
      }).catch(() => {
        if (live(f) && seq === revision) status.textContent = t('تعذّرت قراءة فهرس الكتب.','Could not read the local book index.')
      })
    } else void search()
  }
  localLink(f)
  const tabs = libraryTabs(editor)
  function leave(open: () => void) {
    ++revision
    clearTimeout(timer)
    open()
  }
  f.querySelector<HTMLButtonElement>('[data-source-tab=books]')?.addEventListener('click',()=>leave(tabs.books))
  const online = f.querySelector<HTMLButtonElement>('#sunnah-online')
  const onlineVisibility = () => { if (online) online.hidden = !searchKey(input.value.trim()) }
  if (online) online.onclick = () => {
    const phrase = input.value.trim()
    if (searchKey(phrase)) leave(()=>shamelaView(editor,tabs,{sunnah:{phrase,back:()=>sourceLibrary(editor,current,undefined,'',phrase)}}))
  }
  book.onchange = () => { chapter.value = ''; skip = 0; void search() }
  chapter.onchange = () => { skip = 0; void search() }
  localEdition.onchange = () => {
    removeEdition.disabled = !localEdition.value
    skip = 0
    void search()
  }
  function scheduleLookup() {
    // Once the query or filters change, old cards no longer describe that
    // search. Remove them before the debounce so a click cannot open an
    // out-of-date detail only for the queued search to discard it.
    skip = 0
    ++revision
    clear()
    prev.disabled = next.disabled = true
    rows.replaceChildren()
    status.textContent = t('جارٍ البحث…','Searching…')
    clearTimeout(timer)
    timer = window.setTimeout(() => void search(), 160)
  }
  for (const name of ['volume','page','number']) {
    const el = filterInput(name)
    el.oninput = scheduleLookup
    el.onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); void search() } }
  }
  prev.onclick = () => { skip = Math.max(0, skip - sourcePageSize); void search() }
  next.onclick = () => { skip += sourcePageSize; void search() }
  input.oninput = () => { onlineVisibility(); scheduleLookup() }
  input.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void search()
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      rows.querySelector<HTMLButtonElement>('button')?.focus()
    }
  }
  rows.onkeydown = (event) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    event.preventDefault()
    const buttons = Array.from(rows.querySelectorAll<HTMLButtonElement>('button'))
    const next = buttons[buttons.indexOf(b) + (event.key === 'ArrowDown' ? 1 : -1)]
    if (next) next.focus()
    else if (event.key === 'ArrowUp') input.focus()
  }
  f.onclick = async (event) => {
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    const { sourceTab, result, resultKind, collection, action: key } = b.dataset
    try {
      if (collection === 'installed' || hadithKind(collection)) {
        select(collection)
        return
      }
      if (sourceTab === 'personal' || sourceTab === 'local') {
        select(sourceTab)
        return
      }
      if (result && (hadithKind(resultKind) || resultKind === 'personal' || resultKind === 'local')) {
        await choose(resultKind, result)
        return
      }
      if (key === 'import-book-folder') {
        localFolderDialog(editor)
        return
      }
      if (key === 'import-local-book') {
        localBookDialog(editor)
        return
      }
      if (key === 'remove-local-book' && localEdition.value) {
        removeLocalEdition(editor, localEdition.value)
        return
      }
      if (key === 'new-personal') {
        personalDialog(editor)
        return
      }
      if (key === 'import-personal-text') {
        localTextDialog(editor)
        return
      }
      if (key === 'import-personal') {
        const n = await api().importPersonal()
        if (n !== undefined && live(f)) {
          await search()
          toast('أضيف ' + digits(n) + ' من الاقتباسات.')
        }
      }
      if (key === 'export-personal' && (await api().exportPersonal())) toast(t('حُفظت نسخة من اقتباساتك.','Saved a backup of your quotes.'))
    } catch {
      toast(t('تعذّرت قراءة المجموعة أو حفظها.','Could not read or save the collection.'))
    }
  }
  select(initial)
  onlineVisibility()
}
function personalDialog(editor: Editor) {
  dialog(
    t('حفظ اقتباس جديد','Save a new quotation'),
    `<p class="muted">${t('أضف قولًا تحقّقت منه. لا يُنسب النص تلقائيًا لصاحبه ولا يُرسل إلى خدمة خارجية.','Add a quotation you have checked. Warraq does not automatically attribute it or send it to an external service.')}</p>
    <div class="pair">${field('author', t('القائل أو المؤلف','Speaker or author'), '', 'required autofocus maxlength="180"')}${field('title', t('الكتاب أو اللقاء','Book or interview'), '', 'required maxlength="260"')}</div>
    ${field('locator', t('الصفحة / الموضع','Page or location'), '', 'maxlength="200"')}
    ${field('url', t('رابط المصدر (اختياري)','Source link (optional)'), '', 'maxlength="700" placeholder="https://"')}
    <label class="field"><span>${t('النص كما ورد','Quoted text')}</span><textarea name="text" rows="5" dir="auto" required maxlength="24000"></textarea></label>
    <div class="dialog-actions"><button type="submit" class="primary">${t('حفظ ومعاينة','Save and preview')}</button>${action('close', t('إلغاء','Cancel'), 'close')}</div>`,
    '',
    async (f) => {
      const d = new FormData(f)
      const id = await api().addPersonal({
        text: String(d.get('text') || ''),
        origin: {
          kind: 'personal',
          author: value(d, 'author'),
          title: value(d, 'title'),
          locator: value(d, 'locator'),
          url: value(d, 'url'),
        },
      })
      if (live(f)) sourceLibrary(editor, 'personal', id)
    },
  )
}

function localTextDialog(editor: Editor) {
  dialog(t('استيراد نص محلي','Import local text'),
    `<p class="muted">${t(
      'اختر ملف TXT محفوظًا بترميز UTF-8. يفصل سطر فارغ بين المقاطع. أضف بيانات النسخة التي لديك فقط؛ لا يتحقق ورّاق من النسبة.',
      'Choose a UTF-8 TXT file you are allowed to use. A blank line separates passages. Enter your edition details; Warraq does not verify authorship.',
    )}</p><div class="pair">
    ${field('author', t('المؤلف','Author'), '', 'required maxlength="180" autofocus')}
    ${field('title', t('عنوان الكتاب','Book title'), '', 'required maxlength="260"')}
    </div>${field('locator', t('الطبعة / الموضع (اختياري)','Edition / location (optional)'), '', 'maxlength="200"')}
    ${field('url', t('رابط المصدر (اختياري)','Source link (optional)'), '', 'maxlength="700"')}
    ${endForm(t('اختر الملف','Choose file'))}`, '', async (form) => {
      const d = new FormData(form)
      const n = await api().importPersonal({ kind: 'personal', author: value(d, 'author'),
        title: value(d, 'title'), locator: value(d, 'locator'), url: value(d, 'url') })
      if (n === undefined) return
      sourceLibrary(editor, 'personal')
      toast(t('المقاطع الجديدة: ' + digits(n), 'New passages: ' + n))
    })
}

function localBookDialog(editor: Editor) {
  const form = dialog(t('إضافة كتاب إلى الفهرس المحلي','Add a book to the local index'),
    `<p class="muted">${t('اختر كتابًا نصيًا يحق لك استخدامه. يدعم ورّاق ملفات TXT حتى ٤ ميغابايت بترميز UTF‑8 أو UTF‑16 مع علامة الترميز. تفصل الأسطر الفارغة بين المقاطع؛ لا يستنتج ورّاق أرقام صفحات المطبوع.',
      'Choose a plain-text book you are allowed to use. Warraq supports TXT up to 4 MiB in UTF-8 or UTF-16 with a BOM. Blank lines separate passages; Warraq does not infer print page numbers.')}</p>
    <div class="pair">${field('author', t('المؤلف','Author'), '', 'required maxlength="180" autofocus')}
    ${field('title', t('عنوان الكتاب','Book title'), '', 'required maxlength="260"')}</div>
    ${field('edition', t('الطبعة (اختياري)','Edition (optional)'), '', 'maxlength="200"')}
    ${field('url', t('رابط الطبعة (اختياري)','Edition link (optional)'), '', 'maxlength="700" placeholder="https://"')}
    ${endForm(t('اختر ملفًا نصيًا','Choose a text file'))}`, '', async (f) => {
      const d = new FormData(f)
      try {
        const result = await api().importLocalBook({ kind: 'personal', author: value(d, 'author'),
          title: value(d, 'title'), locator: value(d, 'edition'), url: value(d, 'url') })
        if (!result || !live(form)) return
        sourceLibrary(editor, 'local', undefined, result.id)
        toast(result.added ? t('أُضيف الكتاب إلى الفهرس على هذا الجهاز.', 'Book added to the index on this device.')
          : t('هذه النسخة موجودة في الفهرس.', 'This edition is already in the index.'))
      } catch {
        toast(t('تعذّر إضافة الكتاب. تحقق من الترميز والحجم، ومن أن رابط الطبعة يبدأ بـ HTTPS.', 'Could not add the book. Check the encoding, size and any edition link starts with HTTPS.'))
      }
    })
}
function removeLocalEdition(editor: Editor, id: string) {
  dialog(t('إزالة النسخة من الفهرس؟','Remove this edition from the index?'),
    `<p>${t('لن يتغير الملف الأصلي أو أي اقتباس سبق إدراجه في المسودة. يمكنك إعادة إضافة الملف لاحقًا.',
      'The original file and quotations already inserted in manuscripts stay unchanged. You can add the file again later.')}</p>
      ${endForm(t('إزالة النسخة','Remove edition'))}`, '', async (f) => {
      try {
        await api().removeLocalBook(id)
        if (live(f)) sourceLibrary(editor, 'local')
      } catch {
        toast(t('تعذّرت إزالة النسخة.', 'Could not remove this edition.'))
      }
    })
}


function localFolderDialog(editor: Editor) {
  const form = dialog(t('إضافة مجلد كتب نصية','Add a folder of text books'),
    `<p>${t('اختر مجلدًا فيه ملفات TXT يحق لك استخدامها. يفهرس ورّاق الملفات في هذا المجلد فقط، دون المجلدات الفرعية أو الروابط، ويأخذ العنوان من اسم الملف. لا يستنتج المؤلف أو الطبعة أو أرقام الصفحات ولا يغيّر الملفات.',
      'Choose a folder of TXT files you may use. Warraq indexes files directly in the folder, not subfolders or links. Titles come from filenames; authors, editions and page numbers are not inferred. Original files remain unchanged.')}</p>
    <p class="muted" role="status" data-folder-status></p>
    <button type="button" data-folder-stop hidden>${t('إيقاف الفهرسة','Stop indexing')}</button>
    ${endForm(t('اختر المجلد','Choose folder'))}`, '', async (f) => {
    const button = f.querySelector<HTMLButtonElement>('button[type=submit]')!
    const running = f.querySelector<HTMLElement>('[data-folder-status]')!
    const stop = f.querySelector<HTMLButtonElement>('[data-folder-stop]')!
    let cancelled = false, settled = false
    const life = new AbortController()
    const stopScan = () => {
      if (settled) return
      cancelled = true
      stop.disabled = true
      running.textContent = t('جارٍ إيقاف الفهرسة…','Stopping the index…')
      void api().cancelBookFolder().catch(() => {})
    }
    stop.addEventListener('click',stopScan,{signal:life.signal})
    modal.addEventListener('close',stopScan,{once:true,signal:life.signal})
    button.disabled = true
    stop.hidden = false
    stop.disabled = false
    running.textContent = t('جارٍ اختيار المجلد وفهرسته…','Choosing and indexing the folder…')
    try {
      const result = await api().importBookFolder()
      settled = true
      if (!live(form)) return
      if (!result) {
        running.textContent = cancelled ? t('أُوقفت الفهرسة قبل حفظها.','Indexing stopped before saving.') : ''
        return
      }
      const list = (title: string, rows: string[], key: string) => `<details ${key === 'added' ? 'open' : ''} data-folder-result="${key}"><summary>${e(title)}: ${rows.length}</summary><ul>${rows.map(name => `<li dir="auto">${e(name)}</li>`).join('')}</ul></details>`
      const report = dialog(t('نتيجة فهرسة المجلد','Folder import report'),
        list(t('أضيفت','Added'), result.added, 'added') + list(t('موجودة مسبقًا','Already indexed'), result.duplicates, 'duplicates') +
        list(t('ملفات غير صالحة','Invalid or unreadable files'), result.invalid, 'invalid') +
        list(t('تجاوزت الحدود','Over the limits'), result.limited, 'limited') +
        `<p>${t('ملفات أو مجلدات غير مدعومة','Unsupported entries')}: ${result.unsupported}</p>` +
        (result.scanLimit ? `<p>${t('توقف الفحص بعد ٢٠٤٨ عنصرًا.','Folder scan stopped after 2,048 entries.')}</p>` : '') +
        endForm(t('عرض كتبي المستوردة','Show imported books')), '', () => { sourceLibrary(editor, 'local') })
      report.dataset.folderReport = 'true'
    } catch {
      toast(t('تعذّرت فهرسة المجلد. لم يتغيّر الفهرس.','Could not index this folder. The index was not changed.'))
    } finally {
      settled = true
      life.abort()
      if (live(form)) { button.disabled = false; stop.hidden = true; button.focus() }
    }
  })
}
