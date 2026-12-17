import { digits, escape as e } from './book.ts'
import { volumes, type ChapterIndex, type Project } from './project.ts'
import { $, action } from './view.ts'
import { loadImages } from './setup-view.ts'
import { t, isEnglish } from './locale.ts'
import {
  chapterAnchor, proofCover, proofImageAttribute, renderChapter, runningTitle, typography,
} from './proof.ts'
import type { CitationStyle } from './citation-format.ts'

export { runningTitle }
export function paperStyle(b: Project, node: HTMLElement) {
  for (const [key, value] of Object.entries(typography(b))) node.style.setProperty(key, value)
  node.dataset.preset = b.layout.preset
}

type Slot = {
  c: ChapterIndex
  element: HTMLElement
  state: 'empty' | 'pending' | 'ready' | 'failed'
  height: number
  task?: Promise<void>
}
type Reader = {
  id: string
  active: string
  near(id: string, heading?: string): Promise<void>
  dispose(): void
}
let current: Reader | undefined
export const readerChapter = () => current?.active
export const readerJump = (id: string, heading?: string) => current?.near(id, heading)
export function setReaderCovers(shown: boolean) {
  if (!current) return
  const view = $('print')
  const slot = view.querySelector<HTMLElement>(
    '[data-reader-slot="' + CSS.escape(current.active) + '"]',
  )
  const top = slot?.getBoundingClientRect().top
  const atStart = view.scrollTop === 0
  for (const cover of view.querySelectorAll<HTMLElement>('.continuous-book > .paper-cover')) cover.hidden = !shown
  if (slot && top !== undefined && !atStart)
    view.scrollTop += slot.getBoundingClientRect().top - top
}
export async function drawReader(
  p: Project,
  withCovers: boolean,
  style: CitationStyle,
  start = p.active,
) {
  const view = $('print')
  current?.dispose()
  const groups = volumes(p)
  view.innerHTML = `<div class="proof-bar full-reader-bar">
    ${action('write', t('رجوع إلى الكتابة', 'Back to writing'), 'next', 'outlined')}
    ${action('reader-edit-chapter', t('تحرير هذا الفصل', 'Edit this chapter'), 'pencil')}
    <label class="tick"><input id="preview-cover" type="checkbox" ${withCovers ? 'checked' : ''} ${p.layout.cover ? '' : 'disabled'}> ${t('الأغلفة في المعاينة', 'Preview covers')}</label>
    <div class="spacer"></div>
    ${action('page-proof', t('صفحات الطباعة','Print pages'), 'eye')}
    ${action('pdf', t('PDF للكتاب كله', 'Whole-book PDF'), 'download', 'primary')}
    ${action('print', t('طباعة الكتاب', 'Print book'), 'print')}
  </div>
  <div class="full-reader-view">
    <aside class="continuous-guide" aria-label="${t('المجلدات والفصول', 'Volumes and chapters')}">
      <h3 dir="auto">${e(p.title)}</h3>
      ${action('contents', t('فهرس المحتويات', 'Table of contents'), 'tree', 'outlined wide')}
      <nav class="reader-hierarchy" aria-label="${t('الفصول', 'Chapters')}">${groups.map((g) => {
        const active = g.chapters.some((c) => c.id === start)
        return `<details data-reader-volume="${g.number}" ${active || groups.length === 1 ? 'open' : ''}>
         <summary>${groups.length > 1 ? (isEnglish() ? 'Volume ' + g.number : 'المجلد ' + digits(g.number)) : t('الفصول', 'Chapters')}</summary>
         ${g.chapters.map((c) => `<button type="button" data-reader-jump="${c.id}"${c.id === start ? ' aria-current="location"' : ''}><bdi>${e(c.title)}</bdi></button>`).join('')}
        </details>`
      }).join('')}</nav>
      <p class="muted">${t('تُفتح الفصول أثناء التمرير. حواشي PDF في نهاية كل فصل.', 'Chapters load as you scroll. PDF notes are at the end of each chapter.')}</p>
      ${action('source-ack', t('إقرار بمصادر النصوص', 'Source acknowledgements'), 'bookText', 'quiet wide')}
    </aside>
    <div class="continuous-book manuscript-proof">${groups.map((g) => (
      p.layout.cover ? proofCover(p, groups.length > 1 ? g.number : undefined, proofImageAttribute)
        .replace('<section ', withCovers ? '<section ' : '<section hidden ') : ''
    ) + g.chapters.map((c) => `<article dir="rtl" class="reader-slot proof-sheet reader-placeholder" id="${chapterAnchor(c.id)}"
      data-reader-slot="${c.id}" aria-label="${e(c.title)}"><h2 dir="auto">${e(c.title)}</h2>
      <button type="button" data-reader-jump="${c.id}">${t('تحميل الفصل', 'Load chapter')}</button></article>`).join('')).join('')}</div>
  </div>`
  paperStyle(p, view.querySelector<HTMLElement>('.continuous-book')!)
  $('workbench').hidden = true
  view.hidden = false
  let alive = true, tick = 0, pinned: string | undefined
  let seen = ''
  const chapters = new Map(p.chapters.map((c) => [c.id, c]))
  const slots: Slot[] = Array.from(view.querySelectorAll<HTMLElement>('[data-reader-slot]'), (element) => {
    const c = chapters.get(element.dataset.readerSlot!)!
    // Estimate height so a long book scrolls immediately; use exact height once seen.
    const height = Math.min(850_000, Math.max(360, 265 + c.words * 5 + c.notes * 32))
    element.style.minHeight = height + 'px'
    return { c, element, state: 'empty', height }
  })
  const byId = new Map(slots.map((slot) => [slot.c.id, slot]))
  const mounted = new Set<Slot>()
  const queue = new Set<Slot>()
  let inFlight = 0
  function load(slot: Slot, urgent = false) {
    if (slot.task) return slot.task
    if (!alive || slot.state === 'ready') return Promise.resolve()
    if (inFlight >= 3 && !urgent) {
      queue.add(slot)
      return Promise.resolve()
    }
    queue.delete(slot)
    slot.state = 'pending'
    slot.element.setAttribute('aria-busy', 'true')
    inFlight++
    slot.task = window.warraq.read(p.id, slot.c.id).then(async (section) => {
      if (!alive) return
      const { html } = renderChapter(p, section, { style, english: isEnglish() })
      slot.element.innerHTML = html
      slot.element.style.removeProperty('min-height')
      slot.element.classList.remove('reader-placeholder')
      slot.state = 'ready'
      mounted.add(slot)
      await loadImages(slot.element)
      if (!alive) return
      slot.height = slot.element.getBoundingClientRect().height
      if (slot.element.querySelector('img[data-ready=missing]'))
        slot.element.insertAdjacentHTML('beforeend', ' <p class="muted">' + t('تتعذر قراءة إحدى الصور.', 'An illustration is unavailable.') + '</p>')
    }).catch(() => {
      if (!alive) return
      slot.state = 'failed'
      slot.element.innerHTML = `<p role="status">${t('تعذّر تحميل هذا الفصل.', 'This chapter could not be loaded.')}</p>
      <button type="button" data-reader-jump="${slot.c.id}">${t('إعادة المحاولة', 'Try again')}</button>`
    }).finally(() => {
      inFlight--
      slot.task = undefined
      slot.element.removeAttribute('aria-busy')
      queue.delete(slot)
      const first = queue.values().next().value
      if (alive && first && inFlight < 3) void load(first)
      schedule()
    })
    return slot.task
  }
  function setActive(id: string) {
    if (seen === id) return
    seen = session.active = id
    for (const button of view.querySelectorAll<HTMLButtonElement>('.reader-hierarchy [data-reader-jump]')) {
      if (button.dataset.readerJump === id) {
        button.setAttribute('aria-current', 'location')
        // Do not close any details the reader opened manually.
        button.closest('details')!.open = true
      } else button.removeAttribute('aria-current')
    }
  }
  function nearest(y: number) {
    let lo = 0, hi = slots.length - 1
    while (lo < hi) {
      const i = (lo + hi) >>> 1
      if (slots[i].element.getBoundingClientRect().bottom < y) lo = i + 1
      else hi = i
    }
    return lo
  }
  function update() {
    tick = 0
    if (!alive) return
    const { top, height } = view.getBoundingClientRect()
    const active = nearest(top + 105)
    setActive(pinned || slots[active].c.id)
    const first = Math.max(0, nearest(top - height * .7) - 1)
    const last = Math.min(slots.length - 1, nearest(top + height * 1.65) + 1)
    queue.clear()
    for (let i = Math.max(0, first); i <= last; i++) {
      const slot = slots[i]
      if (slot.state === 'empty') void load(slot)
    }
    if (mounted.size <= 9) return
    const selection = getSelection()
    for (const slot of mounted) {
      if (slot.task || slot.c.id === pinned || slot.c.id === seen || slot.element.contains(document.activeElement)) continue
      if (selection?.anchorNode && (slot.element.contains(selection.anchorNode) || slot.element.contains(selection.focusNode))) continue
      const r = slot.element.getBoundingClientRect()
      if (r.bottom >= top - height * 2.7 && r.top <= top + height * 3.7) continue
      slot.height = r.height
      slot.element.replaceChildren()
      slot.element.style.minHeight = slot.height + 'px'
      slot.state = 'empty'
      mounted.delete(slot)
    }
  }
  function schedule() {
    if (!tick && alive) tick = requestAnimationFrame(update)
  }
  async function near(id: string, heading?: string) {
    const slot = byId.get(id)
    if (!alive || !slot) return
    pinned = id
    setActive(id)
    slot.element.scrollIntoView({ block: 'start' })
    await load(slot, true)
    if (alive && pinned === id) {
      const target = heading ? slot.element.querySelector<HTMLElement>('[data-hid="' + CSS.escape(heading) + '"]') : undefined
      ;(target || slot.element).scrollIntoView({ block: 'start' })
      pinned = undefined
      schedule()
    }
  }
  const click = (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-reader-jump]')
    if (b && !b.disabled) void near(b.dataset.readerJump!)
  }
  const session: Reader = {
    id: p.id, active: start, near,
    dispose() {
      alive = false
      queue.clear()
      view.removeEventListener('scroll', schedule)
      view.removeEventListener('click', click)
      window.removeEventListener('resize', schedule)
      if (tick) cancelAnimationFrame(tick)
    },
  }
  current = session
  view.addEventListener('scroll', schedule, { passive: true })
  view.addEventListener('click', click)
  window.addEventListener('resize', schedule)
  void loadImages(view).catch(() => {})
  // Opening at the cover should leave it visible, not jump past it to chapter one.
  view.scrollTop = 0
  if (start === p.chapters[0].id) {
    setActive(start)
    schedule()
    await load(slots[0], true)
  } else await near(start)
}
export function hideReader() {
  current?.dispose()
  current = undefined
  $('print').hidden = true
  $('print').innerHTML = ''
  $('workbench').hidden = false
}
