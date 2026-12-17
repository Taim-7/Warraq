import { digits, escape as e } from './book.ts'
import { field } from './view.ts'
import { isEnglish, t } from './locale.ts'
import { manuscriptSearchLimit, type ManuscriptHit, type ManuscriptResults } from './manuscript-search.ts'

const n = (value: number) => isEnglish() ? String(value) : digits(value)
export function showManuscriptFind(
  panel: HTMLElement,
  search: (query: string, stillCurrent: () => boolean) => Promise<ManuscriptResults | undefined>,
  cancel: () => void,
  jump: (hit: ManuscriptHit, stillCurrent: () => boolean) => Promise<void>,
  onClose: () => void,
) {
  panel.innerHTML = `<div class="section-top compact-find-head"><h3>${t('بحث في الكتاب','Find in book')}</h3>
      <button type="button" class="small" id="find-close" aria-label="${t('إغلاق البحث','Close search')}">×</button></div>
    ${field('find', t('بحث في النص','Search text'), '', 'maxlength="120"')}
    <p class="muted find-scope">${t('كل المجلدات؛ المتن والعناوين دون الحواشي أو بطاقات المصادر.','All volumes; manuscript text and headings, not footnotes or source boxes.')}</p>
    <div role="status" id="find-status" class="eyebrow"></div>
    <div id="find-results" class="compact-find-results"></div>`
  const query = panel.querySelector<HTMLInputElement>('[name=find]')!
  const list = panel.querySelector<HTMLElement>('#find-results')!, status = panel.querySelector<HTMLElement>('#find-status')!
  let generation = 0, timer = 0, hits: ManuscriptHit[] = []
  let pending = false, openFirst = false
  const stop = () => {
    generation++
    clearTimeout(timer)
    pending = openFirst = false
    cancel()
  }
  const valid = (seq: number) => seq === generation && list.isConnected
  function render() {
    stop()
    const seq = generation, value = query.value.trim()
    hits = []; list.replaceChildren()
    status.textContent = value ? t('جارٍ البحث…','Searching…') : t('اكتب كلمة أو عبارة.','Type a word or phrase.')
    if (!value) return
    pending = true
    timer = window.setTimeout(async () => {
      if (!valid(seq)) return
      try {
        const result = await search(value, () => valid(seq))
        if (!valid(seq) || !result) return
        hits = result.hits
        status.textContent = result.more ? t(`أول ${n(manuscriptSearchLimit)} نتيجة؛ ضيّق البحث لرؤية المزيد.`, `First ${manuscriptSearchLimit} matches. Narrow your search to see others.`)
          : hits.length === 1 ? t('نتيجة واحدة','1 match') : t(`${n(hits.length)} نتيجة`, `${hits.length} matches`)
        list.innerHTML = hits.map((m, i) =>
          `<button type="button" class="toc-row manuscript-hit" data-find="${i}">
           <small>${t('المجلد','Volume')} ${n(m.volume)} · <bdi>${e(m.chapterTitle)}</bdi>${m.headingTitle && m.headingTitle !== m.chapterTitle ? ' / <bdi>' + e(m.headingTitle) + '</bdi>' : ''}</small>
           <bdi>${e(m.before)}<mark>${e(m.match)}</mark>${e(m.after)}</bdi></button>`
        ).join('')
        if (openFirst) go(0)
      } catch {
        if (valid(seq)) status.textContent = t('تعذّر البحث في الكتاب.','Could not search this book.')
      } finally {
        if (valid(seq)) pending = openFirst = false
      }
    }, 160)
  }
  const go = (index: number) => {
    const hit = hits[index], seq = generation
    if (hit) void jump(hit, () => valid(seq)).catch(() => {
      if (valid(seq)) status.textContent = t('تعذّر فتح النتيجة.','Could not open the match.')
    })
  }
  query.oninput = render
  query.onkeydown = (ev) => {
    if (ev.isComposing || ev.keyCode === 229) return
    if (ev.key === 'Enter') {
      ev.preventDefault()
      if (pending) openFirst = true
      else go(0)
    }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); list.querySelector<HTMLButtonElement>('button')?.focus() }
    else if (ev.key === 'Escape') { ev.preventDefault(); onClose() }
  }
  list.onkeydown = (ev) => {
    const btn = (ev.target as HTMLElement).closest('button[data-find]')
    if (ev.key === 'Escape') { ev.preventDefault(); onClose(); return }
    if (!btn || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return
    ev.preventDefault()
    const dest = ev.key === 'ArrowUp' ? btn.previousElementSibling || query : btn.nextElementSibling
    ;(dest as HTMLElement | null)?.focus()
  }
  panel.querySelector<HTMLButtonElement>('#find-close')!.onclick = onClose
  list.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-find]')
    if (b) go(Number(b.dataset.find))
  }
  render()
  return { focus: () => query.focus(), render, stop, connected: () => list.isConnected }
}
