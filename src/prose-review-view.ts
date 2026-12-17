import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { t } from './locale.ts'
import { dialog,modal } from './workspace.ts'
import { action } from './view.ts'
import { digits, escape as e } from './book.ts'
import { reviewProse,type ProseRule } from './prose-review.ts'

const rules:Record<ProseRule,[string,string]>={
  'space-before':['مسافة قبل علامة الترقيم','Space before punctuation'],
  'space-after':['أضف مسافة بعد علامة الترقيم','Missing space after punctuation'],
  repeat:['تكرار كلمة متجاورة، راجع المقصود','Repeated word: check whether it is intentional'],
  'en-agreement':['مطابقة الفعل مع الضمير في الإنجليزية','English subject–verb agreement'],
}
export function showProseReview(ed:Editor,chapter:string) {
  const form=dialog(t('علامات الترقيم والقواعد الأساسية','Punctuation and basic grammar'),[
    '<h3 dir="auto">'+e(chapter)+'</h3>',
    '<p class="muted">'+t('اقتراحات محليّة للفصل المفتوح: مسافات الترقيم وتكرار الكلمات بالعربية والإنجليزية، وبعض حالات مطابقة الفعل في الإنجليزية فقط. ليست مراجعة نحوية شاملة ولا تغيّر النص تلقائيًا. النقطة · في الاقتراح تُظهر المسافة.',
      'Offline suggestions for this chapter: punctuation spacing and repeated words in Arabic and English, plus a few English agreement patterns. Not a full grammar check. No automatic edits. · marks a space in suggestions.')+'</p>',
    '<p id="prose-status" role="status" class="eyebrow"></p>',
    '<section id="prose-findings" class="source-results prose-findings"></section>',
    '<div class="source-actions"><button type="button" id="prose-next" class="outlined">'+t('راجع الجزء التالي','Check next part')+'</button>'+
    '<button type="button" id="prose-first" class="outlined">'+t('ابدأ من أول الفصل','Restart chapter review')+'</button></div>',
    '<div class="dialog-actions">'+action('close',t('إغلاق','Close'),'close','outlined')+'</div>',
  ].join(''),'spelling-review')
  const status=form.querySelector<HTMLElement>('#prose-status')!
  const list=form.querySelector<HTMLElement>('#prose-findings')!
  const nextButton=form.querySelector<HTMLButtonElement>('#prose-next')!
  let cursor=0, ignored=new Set<string>()
  const live=()=>modal.open && modal.contains(form) && ed.isEditable && !ed.isDestroyed
  function draw() {
    if(!live()) return
    const doc=ed.state.doc
    const {findings,next}=reviewProse(doc,cursor)
    const key=(f:typeof findings[number])=>[f.rule,f.from,f.original].join(':')
    const kept=findings.filter(f=>!ignored.has(key(f)))
    status.textContent=kept.length?t(digits(kept.length)+' موضعًا للمراجعة',kept.length+' suggestions'):t('لم يظهر شيءٌ في الجزء المفحوص.','No suggestions in this part.')
    nextButton.hidden=next===undefined
    nextButton.onclick=()=>{if(next!==undefined){cursor=next;draw()}}
    list.replaceChildren()
    for(const f of kept) {
      const row=document.createElement('article')
      row.className='prose-finding'
      const visible=(value:string)=>e(value.replace(/ /g,'·').replace(/\t/g,'⇥')) || t('حذف','Remove')
      row.innerHTML='<strong>'+t(...rules[f.rule])+'</strong>'+
        '<p dir="auto">'+e(f.context)+'</p>'+
        '<small class="muted">'+t('قبل: ','Before: ')+'<bdi>'+visible(f.original)+'</bdi> · '+
        t('بعد: ','After: ')+'<bdi>'+visible(f.replacement)+'</bdi></small>'+
        '<div class="source-actions"><button type="button" class="outlined" data-prose-apply>'+
        t('تطبيق الاقتراح','Apply suggestion')+'</button><button type="button" class="outlined" data-prose-ignore>'+
        t('تجاهل','Ignore')+'</button></div>'
      row.querySelector<HTMLButtonElement>('[data-prose-apply]')!.onclick=()=>{
        if(!live()) return
        if(ed.state.doc!==doc || doc.textBetween(f.from,f.to)!==f.original){cursor=0;draw();return}
        ed.view.dispatch(closeHistory(ed.state.tr).insertText(f.replacement,f.from,f.to))
        ignored.clear()
        draw()
        status.focus()
      }
      row.querySelector<HTMLButtonElement>('[data-prose-ignore]')!.onclick=()=>{ignored.add(key(f));draw();status.focus()}
      list.append(row)
    }
  }
  status.tabIndex=-1
  form.querySelector<HTMLButtonElement>('#prose-first')!.onclick=()=>{cursor=0;ignored=new Set();draw();status.focus()}
  draw()
}
