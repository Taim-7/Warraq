import { digits, escape as e } from './book.ts'
import type { Desktop } from './bridge.ts'
import type { IllustrationHit, IllustrationResults } from './illustrations.ts'
import { t } from './locale.ts'
import { searchKey } from './sources.ts'
import { action, field } from './view.ts'
import { dialog, modal, toast } from './workspace.ts'

export function browseIllustrations(desk:Desktop, project:string, jump:(hit:IllustrationHit)=>Promise<void>) {
  const f = dialog(t('الأشكال والجداول في الكتاب','Figures and tables in this book'),
    `<div class="illustrations-filters">
      ${field('illustration-query',t('عنوان الشكل أو الفصل','Figure or chapter title'),'', 'maxlength="160" autofocus')}
      <label class="field"><span>${t('نوع العنصر','Object type')}</span><select name="illustration-kind">
        <option value="">${t('الكل','All')}</option><option value="picture">${t('الصور','Pictures')}</option>
        <option value="table">${t('الجداول','Tables')}</option><option value="bars">${t('الرسوم','Charts')}</option></select></label>
    </div>
    <label class="illustration-missing"><input type="checkbox" name="illustration-missing"> ${t('الصور التي ينقصها تعليق أو وصف بديل','Pictures missing a caption or alt text')}</label>
    <p id="illustrations-status" role="status">${t('جارٍ فحص فصول الكتاب…','Checking the chapters…')}</p>
    <div id="illustrations-rows" class="source-results illustrations-results" aria-label="${t('نتائج الأشكال والجداول','Figure and table results')}"></div>
    <div class="dialog-actions">${action('close',t('إغلاق','Close'),'close')}</div>`,'source-picker illustrations-picker')
  const get = (name:string) => f.elements.namedItem(name) as HTMLInputElement
  const host = f.querySelector<HTMLElement>('#illustrations-rows')!
  const status = f.querySelector<HTMLElement>('#illustrations-status')!
  const life = new AbortController()
  const active = () => f.isConnected && modal.open
  let data:IllustrationResults|undefined
  modal.addEventListener('close',() => {
    life.abort()
    if (!data) void desk.cancelIllustrations().catch(()=>{})
  },{once:true,signal:life.signal})
  const type = (kind:IllustrationHit['kind']) => kind === 'picture' ? t('صورة','Picture') :
    kind === 'table' ? t('جدول','Table') : t('رسم','Chart')
  function render() {
    if (!data || !active()) return
    const query = searchKey(get('illustration-query').value), kind = get('illustration-kind').value
    const missing = get('illustration-missing').checked
    const rows = data.rows.filter(row => (!kind || kind === row.kind) &&
      (!missing || row.missingAlt || row.missingCaption) &&
      (!query || searchKey(row.title+' '+row.chapterTitle).includes(query)))
    status.textContent = (rows.length ? t('النتائج: '+digits(rows.length),'Results: '+rows.length) :
      t('لا عناصر مطابقة.','No matching figures or tables.')) +
      (data.more ? t(' عُرض أول ٨٠٠ عنصر فقط.',' Showing only the first 800 objects in the book.') : '')
    host.innerHTML = rows.map(row => {
      const flags = [row.missingCaption && t('بلا تعليق','No caption'),row.missingAlt && t('بلا وصف بديل','No alt text')].filter(Boolean)
      return `<button type="button" class="source-hit" data-illustration="${row.id}" data-illustration-chapter="${row.chapter}">
        <strong dir="auto">${e(row.title || t('صورة بلا عنوان','Untitled picture'))}</strong>
        <small dir="auto">${e([type(row.kind),t('المجلد '+digits(row.volume),'Volume '+row.volume),row.chapterTitle,...flags].join(' · '))}</small>
        <span>${t('انتقل إلى العنصر','Go to object')}</span></button>`
    }).join('')
  }
  get('illustration-query').oninput = render
  get('illustration-kind').onchange = get('illustration-missing').onchange = render
  f.onsubmit = (event) => { event.preventDefault(); host.querySelector<HTMLButtonElement>('button')?.focus() }
  host.onkeydown = (event) => {
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return
    const row = (event.target as HTMLElement).closest('button')
    if (!row) return
    event.preventDefault()
    const next = (event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null
    if (next) next.focus()
    else if (event.key === 'ArrowUp') get('illustration-query').focus()
  }
  host.onclick = (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('button[data-illustration]')
    const row = data?.rows.find(r=>r.id===button?.dataset.illustration && r.chapter===button?.dataset.illustrationChapter)
    if (row && active()) {
      life.abort()
      modal.close()
      void jump(row).catch(()=>toast(t('تعذّر فتح هذا العنصر.','Could not open this object.')))
    }
  }
  void desk.illustrations(project).then(result=>{
    if (!active() || !result) return
    data = result
    render()
  }).catch(()=>{
    if (active()) status.textContent = t('تعذّر فحص الكتاب.','Could not check the book.')
  })
  return f
}
