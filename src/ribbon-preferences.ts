import { getLocale, t, type Locale } from './locale.ts'
import { action, endForm, options } from './view.ts'
import { dialog } from './workspace.ts'
import { appearance, saveAppearance, wheelZoom } from './app-preferences.ts'
import { citationPreference, setCitationPreference } from './publication-preferences.ts'

const key = 'warraq-home-shortcuts'
const available = [
  ['page-margins','الهوامش','Margins','brush'],
  ['layout','حجم الخط وتباعد السطور','Font size and spacing','text'],
  ['setup','الغلاف ورأس الصفحة','Cover and header','book'],
  ['volumes','تقسيم إلى مجلدات','Organise volumes','library'],
  ['contents','فهرس المحتويات','Table of contents','tree'],
  ['new-note','إدراج حاشية','Insert footnote','footnote'],
  ['show-notes','حواشي الفصل','Chapter footnotes','notes'],
  ['show-quotes','اقتباسات الفصل','Chapter quotations','quote'],
  ['preview','معاينة القراءة المتصلة','Continuous reading preview','eye'],
  ['export','تصدير Word أو PDF','Export Word or PDF','export'],
] as const
const lookup = (id: string) => available.find((row) => row[0] === id)
const limit = 6
function load() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(saved) ? [...new Set(saved.filter((s):s is string => typeof s === 'string' && !!lookup(s)))].slice(0, limit) : []
  } catch { return [] }
}
export function homeShortcutButtons() {
  return load().map((id) => {
    const item = lookup(id)!
    return action(id, t(item[1], item[2]), item[3])
  }).join('')
}
export function showInterfaceSettings(onLanguage: (locale: Locale) => Promise<void>, onRibbonChanged: () => void) {
  let list = load()
  const form = dialog(t('إعدادات ورّاق','Warraq settings'), `
    <fieldset><legend>${t('العرض واللغة','Appearance and language')}</legend>
    <label class="field"><span>${t('المظهر','Theme')}</span>
    <select name="appearance">${options([['system',t('حسب النظام','System default')],['light',t('فاتح','Light')],['dark',t('داكن','Dark')]], appearance())}</select></label>
    <p class="muted">${t('يتغير مظهر التطبيق والمسودة فقط. لا يتغير ورق القراءة أو الطباعة أو التصدير.', 'Changes the app and draft only. Reading and printed or exported paper are unchanged.')}</p>
    <label class="zoom-option"><input type="checkbox" name="wheel-zoom" ${wheelZoom() ? 'checked' : ''}> ${t('تكبير المسودة باستخدام Ctrl وعجلة الفأرة','Use Ctrl + mouse wheel to zoom the draft')}</label>
    <label class="field"><span>${t('لغة الواجهة','Interface language')}</span>
    <select name="locale">${options([['ar','العربية'],['en','English']], getLocale())}</select></label>
    <p class="muted">${t('تتغير لغة الأزرار، لا لغة الكتاب أو اتجاه نصّه.','Changes the controls, not the language or direction of your manuscript.')}</p>
    </fieldset><fieldset><legend>${t('المراجع','References')}</legend>
    <label class="field"><span>${t('شكل توثيق الحديث','Hadith citation style')}</span>
    <select name="citation-style">${options([['standard',t('كامل: الكتاب والباب والرقم والصفحة والطبعة','Full: work, chapter, number, page and edition')],['brief',t('مختصر: الكتاب والرقم والصفحة','Short: work, number and page')],['page',t('الجزء والصفحة فقط','Volume and page only')]], citationPreference())}</select></label>
    <p class="muted">${t('يُطبّق على العرض والتصدير. يبقى أصل الاقتباس محفوظًا، وتظهر إقرارات المصادر منفصلة.','Applies to reading and export. The source record stays intact, and required acknowledgements are separate.')}</p>
    </fieldset><fieldset><legend>${t('اختصارات الصفحة الرئيسية','Home shortcuts')}</legend>
    <p class="muted">${t('أضف حتى ستة أوامر من التخطيط والمراجعة والمراجع. تبقى الأوامر في تبويباتها الأصلية.','Pin up to six layout, review and reference commands. The original tabs keep their commands.')}</p>
    <div id="shortcut-order"></div>
    <label class="field"><span>${t('إضافة اختصار','Add shortcut')}</span><select id="shortcut-add"></select></label>
    <button type="button" id="shortcut-reset" class="outlined">${t('إعادة الشريط إلى الافتراضي','Reset ribbon to defaults')}</button>
    </fieldset>
    ${endForm(t('حفظ الإعدادات','Save settings'))}
  `, 'app-preferences', async (f) => {
    const values = new FormData(f)
    saveAppearance(values.get('appearance'), values.has('wheel-zoom'))
    const lang = values.get('locale') === 'en' ? 'en' : 'ar'
    localStorage.setItem(key, JSON.stringify(list))
    onRibbonChanged()
    const style = values.get('citation-style')
    const changed = setCitationPreference(style)
    if (lang !== getLocale() || changed) await onLanguage(lang)
    else f.closest('dialog')?.close()
  })
  const order = form.querySelector<HTMLElement>('#shortcut-order')!
  const add = form.querySelector<HTMLSelectElement>('#shortcut-add')!
  function render() {
    order.innerHTML = list.map((id, i) => {
      const item = lookup(id)!
      return `<div class="pair"><b>${t(item[1], item[2])}</b><div>
        <button type="button" data-index="${i}" data-change="up" ${i === 0 ? 'disabled' : ''} aria-label="${t('تقديم','Move up')}">↑</button>
        <button type="button" data-index="${i}" data-change="down" ${i === list.length - 1 ? 'disabled' : ''} aria-label="${t('تأخير','Move down')}">↓</button>
        <button type="button" data-index="${i}" data-change="remove">${t('إزالة','Remove')}</button></div></div>`
    }).join('') || `<p class="muted">${t('لا اختصارات مخصّصة.','No custom shortcuts.')}</p>`
    add.innerHTML = options([['', t('اختر أمرًا…','Choose a command…')], ...available.filter(([id]) => !list.includes(id)).map(([id, ar, en]):[string,string] => [id,t(ar,en)])], '')
    add.disabled = list.length >= limit
  }
  add.onchange = () => { if (lookup(add.value) && !list.includes(add.value) && list.length < limit) list.push(add.value); render() }
  order.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-index]')
    if (!b || b.disabled) return
    const i = Number(b.dataset.index)
    let target = i
    if (b.dataset.change === 'remove') {
      list.splice(i,1)
      target = Math.min(i, list.length - 1)
    } else {
      target += b.dataset.change === 'up' ? -1 : 1
      ;[list[i],list[target]] = [list[target],list[i]]
    }
    const direction = b.dataset.change
    render()
    const active = order.querySelector<HTMLButtonElement>(`[data-index="${target}"][data-change="${direction}"]:not(:disabled)`)
      ?? order.querySelector<HTMLButtonElement>(`[data-index="${target}"][data-change="remove"]`)
    ;(active ?? add).focus()
  }
  form.querySelector<HTMLButtonElement>('#shortcut-reset')!.onclick = () => { list = []; render() }
  render()
}
