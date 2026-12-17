import type { Editor } from '@tiptap/core'
import { escape as e, digits } from './book.ts'
import { rtlExcerptKeys } from './excerpt-selection.ts'
import { t } from './locale.ts'
import type { Align } from './project.ts'
import { asInline, quoteFormatField, setupQuoteFormat } from './quote-format.ts'
import { quoteMatch } from './quote-match.ts'
import { shamelaPageAddress, type ShamelaQuery, type ShamelaHit, type ShamelaPage, type ShamelaResults } from './shamela-contract.ts'
import { exactExcerpt, searchKey } from './sources.ts'
import { action, field } from './view.ts'
import { alignField, dialog, insertSourceBox, modal, placeField, toast } from './workspace.ts'

export type BookTabs = { books: () => void; local: () => void; personal: () => void }
export function booksTabs(active: keyof BookTabs) {
  return `<div class="source-tabs" role="group" aria-label="${t('أقسام مكتبة الكتب','Book library sections')}">
    <button type="button" data-source-tab="books" aria-pressed="${active==='books'}">${t('كتب الشاملة','Shamela books')}</button>
    <button type="button" data-source-tab="local" aria-pressed="${active==='local'}">${t('كتبي المستوردة','Imported books')}</button>
    <button type="button" data-source-tab="personal" aria-pressed="${active==='personal'}">${t('اقتباساتي','My quotes')}</button>
  </div>`
}

export function shamelaView(editor: Editor, tabs: BookTabs, settings: { citedPage?: string; sunnah?: { phrase: string; back: () => void } } = {}) {
  const desk = window.warraq, {citedPage,sunnah} = settings
  let revision = 0, previewRevision = 0
  let pending = false, more = false, inserting = false
  let page: ShamelaPage | undefined
  let submittedQuery = '', scope: { token:string; title:string; phrase:string } | undefined
  const hits = new Map<string,ShamelaHit>()
  const f = dialog(sunnah ? t('كتب السنة في الشاملة','Sunnah in Shamela') : t('مكتبة الكتب','Book library'),
    `${sunnah ? action('sunnah-back', t('العودة إلى مجموعات الحديث','Back to the hadith collections'), 'prev','outlined') : booksTabs('books')}
    <div class="shamela-basic-search">
      <div class="shamela-search-row">
        ${field('shamela-phrase', t('كلمات من النص','Words from the text'), sunnah?.phrase || '', 'dir="auto" autofocus maxlength="180"')}
        <button type="submit" class="primary" id="shamela-search">${t('ابحث في الشاملة','Search Shamela')}</button>
        <button type="button" id="shamela-cancel" hidden>${t('إيقاف الطلب','Cancel request')}</button>
      </div>
      ${sunnah ? '' : `<div class="pair">${field('shamela-title',t('عنوان الكتاب (اختياري)','Book title (optional)'), '', 'dir="auto" maxlength="180"')}
        ${field('shamela-author',t('المؤلف (اختياري)','Author (optional)'), '', 'dir="auto" maxlength="180"')}</div>`}
      <p class="muted">${sunnah ? t('بحث في قسم كتب السنة على الشاملة.','Searches Shamela’s Sunnah collection online.') : t('تُرسل حقول البحث هذه فقط إلى الشاملة. لا تُرسل مسودتك.','Only these search fields are sent to Shamela. Your manuscript stays private.')}</p>
    </div>
    <details class="shamela-direct" ${sunnah ? 'hidden' : ''}><summary>${t('فتح صفحة برابط الشاملة','Open a Shamela page link')}</summary>
      <div class="quote-locate-row">${field('shamela-link',t('رابط صفحة محدّدة، لا رابط الكتاب فقط','Link to a specific page, not just the book'), '', 'dir="ltr" maxlength="90" placeholder="https://shamela.ws/book/…/…"')}
        <button type="button" class="outlined" id="shamela-open-link">${t('افتح الصفحة','Open page online')}</button></div>
      <small class="muted">${t('رقم الصفحة في الرابط هو رقم الشاملة، وقد يختلف عن الجزء والصفحة في الطبعة.','A Shamela link uses a digital page ID, which can differ from the volume and page printed in the edition.')}</small>
    </details>
    <div class="source-grid research-grid">
      <section class="source-list">
        <h3 class="eyebrow section-eyebrow">${t('نتائج الشاملة','Shamela results')}</h3>
        <p id="shamela-result-label" class="eyebrow" dir="auto"></p>
        <p id="shamela-status" class="muted" role="status"></p>
        <div id="shamela-results" class="source-results" aria-label="${t('نتائج الشاملة','Shamela results')}"></div>
        <button type="button" class="outlined" id="shamela-more" hidden>${t('مزيد من النتائج','More results')}</button>
      </section>
      <section>
        <p id="shamela-empty" class="muted">${t('اختر نتيجة لتقرأ النص والمرجع، ثم أدرج النص كله أو الجزء المحدّد.','Open a result to read the text and reference, then insert the passage or just the selected words.')}</p>
        <div id="shamela-page" class="source-preview" hidden>
          <div class="source-detail-head"><strong id="shamela-page-title" dir="auto"></strong><small id="shamela-page-cite" dir="auto"></small>
            <small id="shamela-digital-page"></small></div>
          <label for="shamela-page-text" class="eyebrow">${t('نص المصدر','Source text')}</label>
          <textarea class="hadith-text" id="shamela-page-text" dir="rtl" lang="ar" readonly rows="6" aria-describedby="shamela-selection"></textarea>
          <p id="shamela-selection" role="status" class="muted"></p>
          <details id="research-find-details" class="quote-locate"><summary>${t('تحديد كلمات في هذا النص','Select words in this passage')}</summary>
            <div class="quote-locate-row">${field('quote-find',t('الكلمات المطلوبة','Words to select'), '', 'maxlength="180"')}
              <button type="button" class="outlined" id="research-find">${t('حدّد التطابق التالي','Select next match')}</button></div>
            <small id="research-find-status" class="muted" role="status"></small></details>
          <div class="source-actions shamela-navigation" id="shamela-navigation" hidden>
            <button type="button" class="outlined" id="shamela-prev-page">${t('الصفحة السابقة','Previous page')}</button>
            <button type="button" class="outlined" id="shamela-next-page">${t('الصفحة التالية','Next page')}</button>
            <button type="button" class="outlined" id="shamela-page-more" hidden>${t('بقية هذه الصفحة','More on this page')}</button>
          </div>
          <details id="shamela-scope" hidden><summary>${t('البحث في هذه الطبعة فقط','Find in this edition only')}</summary>
            <div class="quote-locate-row">${field('shamela-scope-query',t('عبارة من نص هذه الطبعة','Words from this edition'), '', 'maxlength="180"')}
              <button type="button" class="outlined" id="shamela-scope-run">${t('ابحث في الطبعة','Search edition online')}</button></div></details>
        </div>
      </section>
    </div>
    <details class="insert-options" data-quote-box-controls><summary>${t('محاذاة الإطار ومكانه','Box alignment and position')}</summary>
      <div class="pair">${alignField('start')}${placeField()}</div></details>
    <div class="source-insert-tray" id="research-insert-tray" hidden>${quoteFormatField('inline')}
      <div class="dialog-actions source-insert-actions"><button type="button" class="outlined" id="shamela-insert-full" disabled>${t('إدراج النص المعروض','Insert shown passage')}</button>
        <button type="button" class="primary" id="shamela-insert" disabled>${t('إدراج الكلمات المحدّدة','Insert selected words')}</button>
        ${action('close',t('إلغاء','Cancel'),'close')}</div>
    </div>`, 'source-picker library-picker shamela-picker',
    () => searchRemote(false),
  )
  const el = <E extends HTMLElement = HTMLElement>(id: string) => f.querySelector<E>('#' + id)!
  const input = (name:string) => f.elements.namedItem(name) as HTMLInputElement
  const button = (id:string) => el<HTMLButtonElement>(id)
  const live = () => modal.open && modal.contains(f) && !editor.isDestroyed
  const status = el('shamela-status'), results = el('shamela-results')
  const openPanel = el('shamela-page'), empty = el('shamela-empty')
  const text = el<HTMLTextAreaElement>('shamela-page-text')
  const insert = button('shamela-insert'), insertFull = button('shamela-insert-full')
  const nextResults = button('shamela-more')
  const prevPage = button('shamela-prev-page'), nextPage = button('shamela-next-page'), pageMore = button('shamela-page-more')
  const find = input('quote-find'), specific = input('shamela-scope-query')
  setupQuoteFormat(f)
  const readQuery = ():ShamelaQuery => ({ phrase:input('shamela-phrase').value.trim(),
    title: input('shamela-title')?.value.trim() || '', author: input('shamela-author')?.value.trim() || '',
    scope:sunnah?'sunnah':'books' })
  const selection = () => {
    if (!page) return
    const start = text.selectionStart, end = text.selectionEnd
    if (start === end) return
    if ((start === 0 && end === text.value.length) || exactExcerpt(text.value,start,end)) return {start,end}
  }
  function controls() {
    const picked = selection()
    const canQuote = editor.isEditable && !pending && !inserting && !!page && !!text.value.trim()
    insert.disabled = !canQuote || !picked
    insertFull.disabled = !canQuote || (!picked && text.selectionStart !== text.selectionEnd)
    insert.classList.toggle('primary', !!picked)
    insertFull.classList.toggle('primary', !picked && canQuote)
    insertFull.classList.toggle('outlined', !!picked || !canQuote)
    nextResults.hidden = !more || (scope ? scope.phrase !== specific.value.trim() : submittedQuery !== JSON.stringify(readQuery()))
    nextResults.disabled = pending || inserting
    button('shamela-search').disabled = pending || inserting
    el('research-find-details').hidden = !page
    button('shamela-open-link').disabled = pending || inserting
    button('shamela-scope-run').disabled = pending || inserting || !page || !searchKey(specific.value)
    el('shamela-cancel').hidden = !pending
    el('shamela-navigation').hidden = !page
    el('shamela-scope').hidden = !page
    prevPage.disabled = pending || inserting || !page?.previous
    nextPage.disabled = pending || inserting || !page?.next
    pageMore.hidden = !page?.remainder
    pageMore.disabled = pending || inserting
    openPanel.hidden = !page
    el('research-insert-tray').hidden = !page
    empty.hidden = !!page
    const tip = page
      ? !editor.isEditable ? t('لا يمكن إدراج اقتباس في نسخة للقراءة فقط.','This manuscript is read-only; you can still inspect the source.')
      : picked ? t('الكلمات المحدّدة جاهزة. يُحفظ النص حرفيًا مع مرجعه.','Selection ready. The original words and their reference are kept.')
      : text.selectionStart !== text.selectionEnd ? t('حدّد كلمات كاملة حتى لا يُقطع جزء من الكلمة.','Select whole words to avoid cutting part of a word.')
      : page?.remainder || page?.continued
        ? t('هذا جزء من الصفحة. يمكنك إدراجه أو تحديد بعض كلماته.','This is part of the page. Insert it or select just the words you need.')
        : t('أدرج النص المعروض أو ظلّل الكلمات التي تريدها.','Insert the shown passage or highlight the words you want.')
      : ''
    if (el('shamela-selection').textContent !== tip) el('shamela-selection').textContent = tip
  }
  for (const name of ['select','selectionchange','pointerup','keyup']) text.addEventListener(name,controls)
  for (const name of ['shamela-phrase','shamela-title','shamela-author','shamela-scope-query'])
    input(name)?.addEventListener('input',controls)
  const closeLife = new AbortController()
  function stop(report = true) {
    ++revision
    pending = false
    void desk.shamelaCancel().catch(() => {})
    if (live() && report) {
      status.textContent = t('أُوقف الطلب.','Request cancelled.')
      controls()
      input('shamela-phrase').focus()
    }
  }
  const navigate = (callback: () => void) => {
    closeLife.abort()
    if (pending) stop(false)
    callback()
  }
  modal.addEventListener('close', () => {
    closeLife.abort()
    if (pending) stop(false)
  }, {once:true,signal:closeLife.signal})
  for (const item of f.querySelectorAll<HTMLButtonElement>('[data-source-tab]'))
    item.onclick = () => {
      const key = item.dataset.sourceTab as keyof BookTabs
      if (key !== 'books') navigate(tabs[key])
    }
  f.querySelector<HTMLButtonElement>('[data-action=sunnah-back]')?.addEventListener('click', () => navigate(sunnah!.back))
  button('shamela-cancel').onclick = () => stop()

  function resetPreview() {
    ++previewRevision
    page = undefined
    text.value = ''
  }
  function setPreview(content:string, title:string, citation:string) {
    el('shamela-page-title').textContent = title
    el('shamela-page-cite').textContent = citation
    el('shamela-digital-page').textContent = page
      ? t('رقم الصفحة في الشاملة: ', 'Shamela digital page ID: ') + t(digits(page.pageId), String(page.pageId))
      : ''
    text.value = content
    text.setSelectionRange(0,0)
    el('research-find-status').textContent = ''
    find.value = scope?.phrase || readQuery().phrase
    rtlExcerptKeys(text,controls)
    controls()
    focusPassage()
  }
  function focusPassage() {
    text.focus({preventScroll:true})
    const header = modal.querySelector('.modal-header')!.getBoundingClientRect()
    const tray = f.querySelector('.source-insert-tray')!.getBoundingClientRect()
    const top = openPanel.getBoundingClientRect().top, body = text.getBoundingClientRect()
    if (top < header.bottom || body.bottom > tray.top - 8)
      modal.scrollTop += top - header.bottom - 6
  }

  function populate(response: ShamelaResults) {
    for (const h of response.hits) hits.set(h.bookId + ':' + h.pageId,h)
    results.innerHTML = Array.from(hits, ([key,h]) => `<button type="button" class="source-hit" data-shamela-hit="${key}">
      <strong dir="auto">${e(h.title)}</strong><small dir="auto">${e([h.author,h.printedPage].filter(Boolean).join('، '))}</small>
      ${h.preview ? '<span dir="rtl">' + e(h.preview) + '</span>' : ''}</button>`).join('')
    more = response.more
    status.textContent = hits.size
      ? t(digits(hits.size) + ' نتيجة معروضة.', hits.size + ' results shown.') +
        (response.partial ? t(' النتائج المعروضة جزئية.',' These results are partial.') : '') +
        (response.suggested ? t(' أضف عبارة من النص لتحسين البحث.',' Add a phrase from the text for a better match.') : '')
      : (response.partial ? t('تعذّر البحث في بعض أقسام الشاملة. أعد المحاولة.','Some of Shamela could not be searched. Try again.') :
        t('لم تظهر نتائج. جرّب كلمات من الكتاب أو غيّر اسم المؤلف.','No results. Try words from the book or a different author.'))
  }

  async function searchRemote(next: boolean, selected?: { token:string; title:string; phrase:string }) {
    if (!live() || pending || inserting) return
    const q = readQuery()
    if (next && (scope ? scope.phrase !== specific.value.trim() : submittedQuery !== JSON.stringify(q))) return
    if (!next && !searchKey(selected ? selected.phrase : q.phrase || q.title || q.author)) {
      status.textContent = t('اكتب عبارة أو اسم كتاب أو مؤلف أولًا.','Enter a phrase, book title or author first.')
      return
    }
    const seq = ++revision
    pending = true
    if (!next) {
      const direct = f.querySelector<HTMLDetailsElement>('.shamela-direct')!
      direct.open = false
      hits.clear()
      results.replaceChildren()
      if (!selected) resetPreview()
      more = false
      scope = selected
      submittedQuery = JSON.stringify(q)
      el('shamela-result-label').textContent = selected
        ? t('هذه الطبعة: ', 'This edition: ') + selected.title + ' · ' + selected.phrase
        : t('نتائج البحث: ', 'Results for: ') + [q.phrase,q.title,q.author].filter(Boolean).join(' · ')
    }
    status.textContent = t('جارٍ البحث في الشاملة…','Searching Shamela…')
    controls()
    try {
      const response = await (next ? desk.shamelaMore() : selected ? desk.shamelaEdition(selected.token,selected.phrase) : desk.shamelaSearch(q))
      if (live() && seq === revision) populate(response)
    } catch {
      if (live() && seq === revision) status.textContent = t('تعذّر البحث في الشاملة. جرّب نصًّا أقصر أو اسمًا آخر، أو أعد المحاولة.','Could not complete the Shamela search. Try shorter wording or a different author name, or retry.')
    } finally {
      if (live() && seq === revision) { pending = false; controls() }
    }
  }

  async function open(readPage: () => Promise<ShamelaPage>) {
    if (!live() || pending || inserting) return
    const seq = ++revision
    ++previewRevision
    pending = true
    controls()
    status.textContent = t('جارٍ فتح الصفحة من الشاملة…','Opening the Shamela page…')
    try {
      const read = await readPage()
      if (!live() || seq !== revision) return
      if (read.bookId !== page?.bookId) specific.value = readQuery().phrase
      page = read
      status.textContent = read.continued ? t('تكملة من الصفحة نفسها.','Continuation of the same page.') : ''
      pending = false
      setPreview(read.text, read.title, [read.author,read.printedPage || t('لا ترقيم مطبوع في نتيجة الشاملة.','Shamela did not supply a printed page number.')].filter(Boolean).join(' · '))
    } catch {
      if (live() && seq === revision) status.textContent = t('تعذّر فتح النص والمرجع لهذه الصفحة.','Could not open and match this page’s text and reference.')
    } finally {
      if (live() && seq === revision) { pending = false; controls() }
    }
  }
  results.onclick = ev => {
    const hit = hits.get((ev.target as HTMLElement).closest<HTMLElement>('[data-shamela-hit]')?.dataset.shamelaHit || '')
    if (hit) void open(() => desk.shamelaPage(hit.bookId,hit.pageId))
  }
  nextResults.onclick = () => void searchRemote(true)
  prevPage.onclick = () => { if (page?.previous) { const {bookId, previous} = page; void open(() => desk.shamelaPage(bookId,previous)) } }
  nextPage.onclick = () => { if (page?.next) { const {bookId, next} = page; void open(() => desk.shamelaPage(bookId,next)) } }
  pageMore.onclick = () => { if (page?.remainder) { const {bookId,pageId,token} = page; void open(() => desk.shamelaPage(bookId,pageId,token)) } }
  button('shamela-open-link').onclick = () => {
    const link = input('shamela-link').value.trim()
    if (!shamelaPageAddress(link)) {
      status.textContent = t('أدخل رابط صفحة كاملة من الشاملة، مثل https://shamela.ws/book/21713/459.','Enter a complete Shamela page link, e.g. https://shamela.ws/book/21713/459.')
      input('shamela-link').focus()
      return
    }
    void open(() => desk.shamelaLink(link))
  }
  button('shamela-scope-run').onclick = () => {
    if (page && searchKey(specific.value)) void searchRemote(false, {token:page.token,title:page.title,phrase:specific.value.trim()})
  }
  button('research-find').onclick = () => {
    const hit = quoteMatch(text.value,find.value,text.selectionEnd)
    el('research-find-status').textContent = hit ? '' : t('لم نجد هذه الكلمات كاملة في النص المعروض.','Those whole words are not in the displayed passage.')
    if (hit) {
      text.setSelectionRange(hit.start,hit.end)
      focusPassage()
      controls()
    }
  }
  for (const [key,target] of [['shamela-scope-query','shamela-scope-run'],['shamela-link','shamela-open-link'],['quote-find','research-find']])
    input(key).onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); button(target).click() } }

  async function addQuote(full: boolean) {
    const part = full ? {start:0,end:text.value.length} : selection()
    if (!part || !page || !live() || pending || inserting || !editor.isEditable) return
    const seq = previewRevision, active = page, fmt = asInline(f), d = new FormData(f)
    inserting = true
    controls()
    try {
      const q = await desk.shamelaQuote(active.token,part.start,part.end)
      if (!q || !live() || seq !== previewRevision || active !== page) return
      closeLife.abort()
      if (pending) stop(false)
      insertSourceBox(editor,{ ...q, align:String(d.get('align') || 'start') as Align },String(d.get('place') || 'after'),fmt)
    } catch {
      if (live()) toast(t('تعذّر إدراج النص. أعد فتح المصدر عند الحاجة.','Could not insert the text. Reopen its source if needed.'))
    } finally {
      if (live()) { inserting = false; controls() }
    }
  }
  insert.onclick = () => void addQuote(false)
  insertFull.onclick = () => void addQuote(true)

  controls()
  if (citedPage && shamelaPageAddress(citedPage)) {
    input('shamela-link').value = citedPage
    f.querySelector<HTMLDetailsElement>('.shamela-direct')!.open = true
    // Only called by the explicit online action on an already saved quotation.
    void open(() => desk.shamelaLink(citedPage))
  } else if (sunnah?.phrase) void searchRemote(false)
}
