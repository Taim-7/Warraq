import { digits, escape as e } from './book.ts'
import type { ContentsHeading } from './contents.ts'
import type { OutlineEntry } from './editor.ts'
import { isEnglish, t } from './locale.ts'
import { volumes, type Project, type Section } from './project.ts'
import { headingsOf } from './contents.ts'
import { action, icon } from './view.ts'
import { volumeKey } from './chapter-order.ts'

export class AuthorOutline {
  private book = ''
  private readonly foldedVolumes = new Set<string>()
  private readonly chapterStates = new Map<string, boolean>()
  private readonly cached = new Map<string, ContentsHeading[]>()
  private top = 0
  reset(book: string) {
    if (this.book === book) return
    this.book = book
    this.foldedVolumes.clear(); this.chapterStates.clear(); this.cached.clear()
    this.top = 0
  }
  invalidate(chapter: string) { this.cached.delete(chapter) }
  revealVolume(id:string) { this.foldedVolumes.delete(id) }
  rememberTop(top: number) { this.top = top }
  restoreTop() { return this.top }
  private headingRows(chapter: string, headings: (ContentsHeading | OutlineEntry)[]) {
    return headings.filter((h) => h.level > 1).map(h =>
      `<button class="depth-${h.level}" type="button" data-outline-heading="${h.uid}" data-heading-chapter="${chapter}"><em></em><bdi>${e(h.title)}</bdi></button>`
    ).join('') || `<p class="muted outline-empty">${t('لا عناوين فرعية.','No subheadings.')}</p>`
  }
  render(project: Project, live: OutlineEntry[], undo = false) {
    this.reset(project.id)
    const vv = volumes(project)
    const toggle = (scope: 'volume'|'chapter', id: string, title: string, expanded: boolean) =>
      `<button type="button" class="outline-disclosure small" data-outline-toggle="${scope}" data-outline-id="${id}"
        aria-controls="outline-${scope}-${id}" aria-expanded="${expanded}"
        aria-label="${e(t('إظهار أو طيّ', 'Expand or collapse') + ': ' + title)}">${icon('down')}</button>`
    return `<div class="section-top"><h3>${t('فصول الكتاب','Book chapters')}</h3><span class="badge">${isEnglish() ? project.chapters.length : digits(project.chapters.length)}</span></div>
      ${action('new-chapter',t('فصل جديد','New chapter'),'plus','outline-add wide')}
      ${action('contents',t('فهرس المحتويات','Table of contents'),'tree','outline-contents wide')}
      ${undo ? action('undo-chapter-order',t('تراجع عن إعادة الترتيب','Undo move'),'undo','quiet wide') : ''}
      <div class="outline chapter-list">${vv.map(v => {
        const key = volumeKey(v), expanded = !this.foldedVolumes.has(key)
        const title = t('المجلد', 'Volume') + ' ' + (isEnglish() ? v.number : digits(v.number))
        const containsActive = v.chapters.some(c => c.id === project.active)
        return `<div class="volume-outline">
          ${vv.length > 1 ? `<div class="vol-label volume-outline-row" data-outline-volume="${key}">${toggle('volume',key,title,expanded)}<bdi>${title}</bdi>
          ${!expanded && containsActive ? `<small class="active-volume-indicator">${t('الفصل الحالي','Current chapter')}</small>` : ''}
          ${v.chapters.some(c=>c.kind==='chapter') ? `<button type="button" class="small chapter-grip" draggable="true" data-volume-grip="${key}"
            title="${t('انقر لاختيار الموضع، أو اسحب المجلد','Click to choose a position, or drag the volume')}"
            aria-label="${e(t('نقل','Move')+': '+title)}">${icon('tree')}</button>` : ''}</div>` : ''}
          <div id="outline-volume-${key}" ${vv.length > 1 && !expanded ? 'hidden' : ''}>${v.chapters.map(c => {
            const active = c.id === project.active, open = this.chapterStates.get(c.id) ?? active
            const known = active ? live : this.cached.get(c.id)
            return `<div class="chapter-row" data-outline-chapter="${c.id}">
              ${toggle('chapter',c.id,c.title,open)}
              <button class="depth-1 ${active ? 'active current-chapter' : ''}" type="button" data-select-chapter="${c.id}" ${active ? 'aria-current="page"' : ''}>
                ${icon(c.kind === 'intro' ? 'bookText' : 'book')}<bdi>${e(c.title)}</bdi></button>
              ${c.kind==='chapter'&&project.chapters.length>1 ? `<button type="button" class="small chapter-grip" draggable="true" data-chapter-grip="${c.id}"
                 title="${t('انقر لاختيار الموضع، أو اسحب الفصل','Click to choose a position, or drag the chapter')}"
                 aria-label="${e(t('نقل الفصل','Move chapter')+': '+c.title)}">${icon('tree')}</button>` : ''}
              </div><div class="outline-heading-list" id="outline-chapter-${c.id}" ${open ? '' : 'hidden'}>
              ${open ? known ? this.headingRows(c.id, known) : `<p class="muted">${t('جارٍ تحميل العناوين…','Loading headings…')}</p>` : ''}
              </div>`
          }).join('')}</div></div>`
      }).join('')}</div>${action('recovery', t('الفصول المحذوفة','Deleted chapters'),'trash','quiet wide')}`
  }
  async fill(panel: HTMLElement, project: Project, read: (id: string) => Promise<Section>) {
    const book = project.id
    // Expanded inactive chapters are loaded in sequence; no editor is created.
    for (const container of panel.querySelectorAll<HTMLElement>('.outline-heading-list:not([hidden])')) {
      if (!container.isConnected || book !== this.book) return
      const chapter = container.id.slice('outline-chapter-'.length)
      if (chapter === project.active || this.cached.has(chapter) || container.closest('[hidden]')) continue
      try {
        const headings = headingsOf(await read(chapter))
        if (!container.isConnected || book !== this.book) return
        if (this.cached.size >= 48) this.cached.delete(this.cached.keys().next().value!)
        this.cached.set(chapter, headings)
        container.innerHTML = this.headingRows(chapter, headings)
      } catch {
        if (container.isConnected) container.textContent = t('تعذّر تحميل العناوين.','Could not load headings.')
      }
    }
  }
  toggle(chapterOrVolume: string, scope: 'volume'|'chapter', expanded: boolean) {
    if (scope === 'chapter') this.chapterStates.set(chapterOrVolume,!expanded)
    else if (expanded) this.foldedVolumes.add(chapterOrVolume)
    else this.foldedVolumes.delete(chapterOrVolume)
  }
}
