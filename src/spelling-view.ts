import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { action } from './view.ts'
import { dialog,modal,toast } from './workspace.ts'
import { escape as e,digits } from './book.ts'
import { t } from './locale.ts'
import { spellKey,spellToken,spellWords,dictionaryLimit,type SpellWord } from './spelling.ts'

const key = 'warraq-spelling-dictionary-v1'
const n = (value:number) => t(digits(value),String(value))
function dictionary() {
  try {
    const values:unknown = JSON.parse(localStorage.getItem(key) || '[]')
    return new Set<string>(Array.isArray(values) ? values.slice(0,dictionaryLimit).filter(
      (value):value is string => {
        if (typeof value !== 'string') return false
        const token = spellToken(value.slice(3))
        return !!token && spellKey(token) === value
      }) : [])
  } catch { return new Set<string>() }
}

export function showSpelling(editor: Editor, chapter: string) {
  const f = dialog(t('التدقيق الإملائي', 'Spelling review'),`
    <h3 class="spell-chapter" dir="auto">${e(chapter)}</h3>
    <p class="muted">${t('يراجع الفصل المفتوح بالعربية والإنجليزية البريطانية على جهازك. لا يُغيّر النص من تلقاء نفسه، ولا يفحص النصوص المنقولة أو صحة المعنى.', 'Checks the open chapter in Arabic and British English on this device. It does not change your text automatically or check quotations or meaning.')}</p>
    <p id="spell-status" class="eyebrow" role="status"></p>
    <section id="spell-detail" hidden>
      <div class="spell-readout"><strong id="spell-word" dir="auto"></strong><span id="spell-index" dir="ltr"></span>
        <p id="spell-context" dir="auto"></p></div>
      <div id="spell-suggestions" class="source-actions" role="group" aria-label="${t('بدائل إملائية','Spelling suggestions')}"></div>
      <div class="source-actions">
        <button type="button" class="outlined" id="spell-ignore">${t('تجاهل الآن','Ignore for now')}</button>
        <button type="button" class="outlined" id="spell-add">${t('أضف إلى قاموسي','Add to my dictionary')}</button>
        <button type="button" class="link-button" id="spell-goto">${t('أظهره في المسودة','Show in draft')}</button>
      </div>
    </section>
    <div class="source-actions">
      <button type="button" class="outlined" id="spell-prev" hidden>${t('السابق','Previous word')}</button>
      <button type="button" class="outlined" id="spell-next" hidden>${t('التالي','Next word')}</button>
      <button type="button" class="primary" id="spell-next-block" hidden>${t('راجع بقية الفصل','Check next part of chapter')}</button>
      <button type="button" class="outlined" id="spell-retry" hidden>${t('أعد الفحص','Try again')}</button>
    </div>
    <details class="spell-dictionary"><summary>${t('قاموسي','My dictionary')}</summary><div id="spell-dictionary-words" class="source-results"></div></details>
    <div class="dialog-actions">${action('close',t('إغلاق','Close'),'close','outlined')}</div>
  `,'spelling-review')
  const desk=window.warraq
  const el=<E extends HTMLElement=HTMLElement>(id:string)=>f.querySelector<E>('#'+id)!
  const b=(id:string)=>el<HTMLButtonElement>(id)
  const live=()=>modal.open && modal.contains(f) && !editor.isDestroyed
  const ignored = new Set<string>(), saved = dictionary()
  let order=0, range=0, next:number|undefined, scanned=0, candidates:SpellWord[]=[], doc=editor.state.doc
  let serial=0, wordSerial=0
  let requests:Promise<unknown>=Promise.resolve()
  const exactKey = (word:SpellWord) => word.language + ':' + word.word
  function renderDictionary() {
    const items = [...saved].sort((a,b)=>a.slice(3).localeCompare(b.slice(3)))
    el('spell-dictionary-words').innerHTML = items.map((word,i)=>
      '<div class="library-entry"><bdi>'+e(word.slice(3))+'</bdi><button type="button" class="outlined" data-spell-remove="'+i+
      '" aria-label="'+e(t('أزل: ','Remove: ')+word.slice(3))+'">'+t('أزل','Remove')+'</button></div>').join('') ||
      '<p class="muted">'+t('لا كلمات مخصّصة بعد.','No custom words yet.')+'</p>'
    for(const button of el('spell-dictionary-words').querySelectorAll<HTMLButtonElement>('[data-spell-remove]')) button.onclick = () => {
      const word = items[Number(button.dataset.spellRemove)]
      if(!word) return
      saved.delete(word)
      if(writeDictionary()) { renderDictionary(); void scan() }
      else saved.add(word)
    }
  }
  function writeDictionary() {
    try { localStorage.setItem(key,JSON.stringify(Array.from(saved))); return true }
    catch { toast(t('تعذّر حفظ القاموس.','Could not save your spellcheck dictionary.')); return false }
  }
  function valid(word:SpellWord) {
    return live() && editor.isEditable && editor.state.doc === doc &&
      doc.textBetween(word.start,word.end,'\n') === word.original
  }
  function update() {
    const word = candidates[order]
    const flagCount = candidates.length
    el('spell-status').textContent = flagCount
      ? t('كلمات للمراجعة: '+n(flagCount),n(flagCount)+' possible misspellings')+
        t(' · الكلمات المفحوصة: ',' · Words checked: ')+n(scanned)
      : t('لم يظهر خطأ إملائي محتمل في الجزء المفحوص.','No possible misspellings in this part.')
    el('spell-detail').hidden = !word
    b('spell-next-block').hidden = next === undefined
    b('spell-prev').hidden = b('spell-next').hidden = flagCount <= 1
    b('spell-prev').disabled = order <= 0
    b('spell-next').disabled = order >= flagCount-1
    if (!word) return
    el('spell-word').textContent = word.original
    el('spell-context').textContent = word.context
    el('spell-index').textContent = n(order+1)+' / '+n(flagCount)
    const panel=el('spell-suggestions')
    panel.textContent=t('جارٍ البحث عن بدائل…','Checking suggestions…')
    const token=++wordSerial, snapshot=serial
    requests = requests.catch(()=>{}).then(async () => {
      if(!live() || token!==wordSerial || snapshot!==serial) return
      try {
        const suggestions=await desk.spellSuggest({language:word.language,word:word.word})
        if(!live() || token!==wordSerial || snapshot!==serial) return
        panel.innerHTML=suggestions.map((value,i)=>
          '<button type="button" data-spell-replace="'+i+'" class="outlined" dir="auto" aria-label="'+
          e(t('استبدل بـ ','Replace with ')+value)+'">'+e(value)+'</button>').join('') ||
          '<span class="muted">'+t('لا بديل مقترح.','No suggestion available.')+'</span>'
        for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-spell-replace]')) button.onclick=()=>{
          const value=suggestions[Number(button.dataset.spellReplace)]
          if(!value || !valid(word)) { void scan(true); return }
          editor.view.dispatch(closeHistory(editor.state.tr).insertText(value,word.start,word.end))
          void scan()
        }
      } catch {
        if(live() && token===wordSerial && snapshot===serial)
          panel.textContent=t('لا تتوفّر البدائل الآن.','Suggestions are not available right now.')
      }
    })
  }
  async function scan(reset=false) {
    if (!live()) return
    const seq=++serial
    if (reset || editor.state.doc!==doc) range=0
    doc=editor.state.doc
    el('spell-status').textContent=t('جارٍ تدقيق الإملاء…','Checking spelling…')
    el('spell-detail').hidden=b('spell-prev').hidden=b('spell-next').hidden=b('spell-next-block').hidden=b('spell-retry').hidden=true
    try {
      const batch=spellWords(doc,range)
      const check=batch.words.filter(word=>!saved.has(spellKey(word)) && !ignored.has(spellKey(word)))
      const unique = new Map(check.map(word=>[exactKey(word),{language:word.language,word:word.word}]))
      await requests.catch(()=>{})
      if(!live() || seq!==serial) return
      const verdict=await desk.spellCheck(Array.from(unique.values()))
      if(!live() || seq!==serial) return
      if(doc!==editor.state.doc) { void scan(true); return }
      const flagged=new Set(Array.from(unique.keys()).filter((_,i)=>verdict[i]))
      candidates=check.filter(word=>flagged.has(exactKey(word)))
      next=batch.next
      scanned=batch.words.length
      order=0
      update()
    } catch {
      if(live() && seq===serial) {
        el('spell-status').textContent=t('تعذّر فتح قاموس التدقيق الإملائي.','Could not open the spellcheck dictionaries.')
        b('spell-retry').hidden=false
      }
    }
  }
  const ignoreWord=(keep:boolean)=>{
    const word=candidates[order]
    if(!word) return
    const id=spellKey(word)
    if(keep) {
      if(saved.size>=dictionaryLimit) {
        toast(t('قاموسك ممتلئ. أزل كلمة قبل الإضافة.','My dictionary is full. Remove a word before adding another.'))
        return
      }
      saved.add(id)
      if(!writeDictionary()) { saved.delete(id); return }
      renderDictionary()
    } else ignored.add(id)
    candidates=candidates.filter(item=>spellKey(item)!==id)
    order=Math.max(0,Math.min(order,candidates.length-1))
    update()
    if(!candidates.length) (next===undefined ? f.querySelector<HTMLButtonElement>('[data-action=close]') : b('spell-next-block'))?.focus()
  }
  b('spell-ignore').onclick=()=>ignoreWord(false)
  b('spell-add').onclick=()=>ignoreWord(true)
  b('spell-next').onclick=()=>{order++;update(); if(b('spell-next').disabled) b('spell-prev').focus()}
  b('spell-prev').onclick=()=>{order--;update(); if(b('spell-prev').disabled) b('spell-next').focus()}
  b('spell-next-block').onclick=()=>{if(next!==undefined){range=next;void scan()}}
  b('spell-retry').onclick=()=>void scan()
  b('spell-goto').onclick=()=>{
    const word=candidates[order]
    if(!word || !valid(word)) { void scan(true); return }
    modal.close()
    editor.chain().setTextSelection({from:word.start,to:word.end}).focus().scrollIntoView().run()
  }
  renderDictionary()
  void scan()
}
