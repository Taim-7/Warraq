import { AnnotationMode, GlobalWorkerOptions, getDocument, type PDFDocumentProxy, type PDFDocumentLoadingTask, type RenderTask } from 'pdfjs-dist'
import workerCode from 'warraq-proof-worker'
import { dialog, modal } from './workspace.ts'
import { t } from './locale.ts'
import { action, options, smallButton } from './view.ts'
import { pageSpans, rangeText } from './page-ranges.ts'
import { asciiDigits } from './sources.ts'
import type { ProofPdf } from './folio-contract.ts'
import type { OutputScope } from './proof.ts'

type Display = { frame: HTMLElement; canvas: HTMLCanvasElement; rendering?: RenderTask }
type Dimensions = { w:number; h:number; scale:number; density:number; step:number; columns:1|2 }
export type ProofArrangement = 'auto'|'one'|'two'
const arrangementKey='warraq-proof-arrangement', spreadGap=18
const storedArrangement=():ProofArrangement=>{
  const saved=localStorage.getItem(arrangementKey)
  return saved==='one'||saved==='two'?saved:'auto'
}
const boundedProofZoom=(percent:number)=>Math.max(30,Math.min(160,Math.round(percent)))
type ExportRange = (scope:OutputScope, selection:string, count:number)=>Promise<{filename:string; pages:number; acknowledgementPages:number}|undefined>
export function pagedView(
  trim: string, chapter: string, volume: number | undefined,
  fetchPDF: (scope:OutputScope)=>Promise<ProofPdf>, saveRange?:ExportRange,
  editRunning?:(part:'header'|'footer')=>void, startRange=false, initialArrangement?:ProofArrangement,
) {
  let doc: PDFDocumentProxy | undefined, task: PDFDocumentLoadingTask | undefined
  let version=0, current=1, gone=false, resize=0, frame=0
  let contentsPage=0, referencePages=false, saving=false
  let folios: ProofPdf['folios']='not-requested'
  let base: {width:number; height:number} | undefined
  let dimensions: Dimensions | undefined
  let percent=100
  if (initialArrangement) localStorage.setItem(arrangementKey,initialArrangement)
  const visible = new Map<number,Display>()
  const scopes: [string,string][] = [['chapter', t('الفصل الحالي','Current chapter')]]
  if (volume) scopes.push(['volume', t('المجلد الحالي','Current volume')])
  scopes.push(['book', t('الكتاب كله','Whole book')])
  const ui = dialog(t('صفحات الطباعة','Print pages'),
    '<p class="muted proof-caption">'+t('صفحات PDF الفعلية للقراءة. نطاق الفصل يبدأ بلا غلاف أو فهرس.', 'Read-only PDF sheets. The chapter scope starts without a cover or contents.')+'</p>' +
    '<div class="proof-controls">' +
      '<label class="field"><span>'+t('النطاق','Scope')+'</span><select id="page-proof-scope">'+options(scopes,startRange?'book':'chapter')+'</select></label>' +
      smallButton('proof-refresh',t('تحديث صفحات الطباعة','Refresh print pages'),'redo') +
      smallButton('proof-contents',t('انتقل إلى الفهرس','Go to contents'),'tree') +
      '<label class="field"><span>'+t('الصفحات','Pages')+'</span><select id="page-proof-arrangement">'+options([
        ['auto',t('تلقائي','Automatic')],['one',t('صفحة واحدة','One page')],['two',t('صفحتان','Two pages')]],initialArrangement||storedArrangement())+'</select></label>'+
      '<label class="field"><span>'+t('حجم العرض','View size')+'</span><select id="page-proof-fit">' +
        '<option value="page">'+t('ملاءمة الصفحة','Fit page')+'</option><option value="width">'+t('ملاءمة العرض','Fit width')+'</option>'+
        '<option value="zoom">'+t('نسبة محدّدة','Custom zoom')+'</option></select></label>' +
      '<div class="proof-zoom" role="group" aria-label="'+t('تكبير صفحات الطباعة','Print-page zoom')+'">'+
        smallButton('proof-zoom-out',t('تصغير صفحات الطباعة','Zoom out of print pages'),'minus')+
        '<label class="field"><span>'+t('تكبير ٪','Zoom %')+'</span><input id="page-proof-zoom" type="text" inputmode="numeric" dir="ltr" maxlength="4" value="100"></label><span class="proof-percent" aria-hidden="true">%</span>'+
        smallButton('proof-zoom-in',t('تكبير صفحات الطباعة','Zoom in on print pages'),'plus')+'</div>'+
      '<div class="proof-page-nav" role="group" aria-label="'+t('التنقّل بين الصفحات','Navigate pages')+'">' +
        smallButton('proof-previous',t('الورقة السابقة','Previous sheet'),'prev') +
        '<label class="field"><span>'+t('ورقة','Sheet')+'</span><input id="page-proof-number" type="number" min="1" max="1" value="1" dir="ltr"></label>' +
        '<output id="page-proof-total" aria-live="polite" dir="ltr"></output>'+smallButton('proof-next',t('الورقة التالية','Next sheet'),'next') +
      '</div>' +
    '</div>' +
    '<p id="page-proof-status" role="status" class="muted"></p>' +
    '<div id="page-proof-scroll" class="paged-stage" tabindex="0" aria-label="'+t('صفحات PDF مرتبة','PDF sheets in order')+'"><div id="page-proof-stack"></div></div>' +
    (saveRange ? '<details id="proof-ranges"'+(startRange?' open':'')+'><summary>'+t('حفظ صفحات محدّدة PDF','Save selected pages as PDF')+'</summary>' +
      '<div class="proof-range-controls"><label class="field"><span>'+t('أرقام الأوراق، مثل ١٧–١٩','Physical sheets, e.g. 17–19')+
      '</span><input id="proof-range-text" dir="ltr" maxlength="200" autocomplete="off" aria-describedby="proof-range-hint proof-range-status"></label>'+
      action('proof-range',t('حفظ النطاق','Save selected pages'),'export','primary') +
      '</div><p id="proof-range-hint" class="muted">'+t('هذه أرقام الأوراق في النطاق المعروض، وتشمل الأغلفة. لا يتغيّر ترقيم الأصل؛ قد لا تعمل الروابط إلى أوراق لم تُحفظ.',
      'Use physical sheet numbers in this view, including covers. Printed numbering stays as shown. Links to omitted sheets may not work.')+
      '</p><p id="proof-range-credits" class="muted" hidden>'+t('تُضمّ صفحات الإقرار بالمصادر عند الحاجة حتى لو لم تكن ضمن النطاق.',
      'Required source-acknowledgement sheets are included even if they are outside your selection.')+'</p><p id="proof-range-status" role="status"></p></details>' : '') +
    '<div class="form-actions">'+(editRunning?action('proof-running',t('تعديل رأس الصفحة وتذييلها','Edit header and footer'),'pencil','outlined'):'')+
      action('close',t('الرجوع إلى الكتاب','Back to book'),'pencil','outlined')+'</div>', 'page-proof')
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>ui.querySelector<T>('#'+id)!
  const stage=el('page-proof-scroll'), stack=el('page-proof-stack'), status=el('page-proof-status')
  const scope=el<HTMLSelectElement>('page-proof-scope'), fit=el<HTMLSelectElement>('page-proof-fit')
  const input=el<HTMLInputElement>('page-proof-number'), total=el<HTMLOutputElement>('page-proof-total')
  const arrangement=el<HTMLSelectElement>('page-proof-arrangement'), zoom=el<HTMLInputElement>('page-proof-zoom')
  const range=el<HTMLInputElement>('proof-range-text'), credits=el('proof-range-credits'), rangeStatus=el('proof-range-status')
  const button=(id:string)=>ui.querySelector<HTMLButtonElement>('[data-action=proof-'+id+']')!
  const selectedScope=():OutputScope=>scope.value==='book' ? {kind:'book'} : scope.value==='volume'&&volume
    ? {kind:'volume',volume} : {kind:'chapter', chapter}
  const live=()=>!gone && modal.open && ui.isConnected
  function flags() {
    input.disabled=fit.disabled=zoom.disabled=arrangement.disabled=!doc
    button('zoom-out').disabled=!doc||Number(zoom.value)<=30
    button('zoom-in').disabled=!doc||Number(zoom.value)>=160
    button('previous').disabled=!doc||current<=1
    button('next').disabled=!doc||current>=doc.numPages
    button('contents').disabled=!doc||!contentsPage
    total.value=doc ? '/ '+doc.numPages : ''
    if (saveRange) {
      range.disabled=button('range').disabled=!doc||saving
      credits.hidden=!referencePages
    }
  }
  function release(display:Display) {
    display.rendering?.cancel()
    display.frame.remove()
  }
  function clear() {
    for (const display of visible.values()) release(display)
    visible.clear()
    stack.style.height='0px'
  }
  function broken(error?:unknown) {
    if (!live()) return
    const notes=error instanceof Error&&error.message.includes('PAGE_NOTE_LAYOUT')
    status.textContent=notes
      ? t('لم تتّسع فقرة وحواشيها في الصفحة نفسها، أو تعذّر التحقق من موضع الحواشي. جرّب تقسيم الفقرة أو تصدير Word.',
          'A block and its typed notes did not fit a page, or their placement could not be verified. Split the paragraph or export to Word.')
      : t('تعذّرت معاينة الصفحات. جرّب فصلًا أو مجلدًا أصغر أو صدّر PDF لفتحه.',
          'Could not show these pages. Try a chapter or volume, or export PDF to open it.')
  }
  async function paint(number:number, display:Display, metrics:Dimensions, active:PDFDocumentProxy) {
    try {
      const page=await active.getPage(number)
      if (!live() || visible.get(number)!==display || doc!==active) return
      const view=page.getViewport({scale:metrics.scale*metrics.density})
      display.canvas.width=Math.ceil(view.width)
      display.canvas.height=Math.ceil(view.height)
      display.rendering=page.render({canvas:display.canvas,viewport:view,annotationMode:AnnotationMode.DISABLE})
      try {
        await display.rendering.promise
        if (live() && visible.get(number)===display) display.canvas.dataset.renderedPage=String(number)
      } finally { page.cleanup() }
    } catch (error) {
      if (live() && visible.get(number)===display) broken(error)
    }
  }
  function showVisible() {
    if (!live() || !doc || !dimensions) return
    const d=dimensions, active=doc
    const center=stage.scrollTop+Math.min(stage.clientHeight/2,d.step/2)
    const row=Math.max(0,Math.min(Math.ceil(active.numPages/d.columns)-1,Math.floor(center/d.step)))
    if (Math.floor((current-1)/d.columns)!==row) {current=row*d.columns+1;input.value=String(current);flags()}
    const startRow=Math.max(0,Math.floor(stage.scrollTop/d.step)-1)
    const endRow=Math.min(Math.ceil(active.numPages/d.columns)-1,Math.floor((stage.scrollTop+stage.clientHeight)/d.step)+1,startRow+5)
    const first=startRow*d.columns+1, last=Math.min(active.numPages,(endRow+1)*d.columns)
    for (const [n,item] of visible) if (n<first||n>last) {visible.delete(n);release(item)}
    // The recovered ID remains the active numbered sheet even in a spread.
    stack.querySelector('#page-proof-canvas')?.removeAttribute('id')
    for (let n=first;n<=last;n++) {
      let item=visible.get(n)
      if (!item) {
        const sheet=document.createElement('div')
        sheet.className='proof-physical-sheet'
        sheet.dataset.proofSheet=String(n)
        const y=Math.floor((n-1)/d.columns)*d.step+8
        const lone=d.columns===2&&n===active.numPages&&n%2===1
        // Arabic manuscripts turn from right to left, regardless of app language.
        const pair=d.columns===2&&!lone, off=(d.w+spreadGap)/2
        sheet.style.top=y+'px'
        if (pair) sheet.style.left=`calc(50% ${n%2===1?'+':'-'} ${off}px)`
        sheet.style.width=d.w+'px'; sheet.style.height=d.h+'px'
        const canvas=document.createElement('canvas')
        canvas.style.width='100%'; canvas.style.height='100%'
        canvas.setAttribute('role','img')
        canvas.setAttribute('aria-label',t('ورقة','Sheet')+' '+n+' / '+active.numPages)
        sheet.append(canvas); stack.append(sheet)
        item={frame:sheet,canvas}
        visible.set(n,item)
        void paint(n,item,d,active)
      }
      if (n===current) item.canvas.id='page-proof-canvas'
      item.frame.dataset.active=String(n===current)
    }
  }
  function jump(page:number) {
    if (!doc || !dimensions) return
    current=Math.min(doc.numPages,Math.max(1,Math.floor(page)||1))
    input.value=String(current)
    stage.scrollTop=Math.floor((current-1)/dimensions.columns)*dimensions.step
    flags()
    showVisible()
  }
  function measure(page:number) {
    if (!doc||!base) return
    const space=Math.max(72,stage.clientWidth-40), pageSpace=Math.max(48,stage.clientHeight-22)
    const automatic=arrangement.value==='auto'&&fit.value==='zoom'&&percent<=70&&2*base.width*percent/100+spreadGap<=space
    const columns=doc.numPages>1&&(arrangement.value==='two'||automatic)?2:1
    const width=Math.max(.12,(space-(columns-1)*spreadGap)/(columns*base.width))
    const scale=fit.value==='zoom'?percent/100: Math.min(1.6,width,fit.value==='page'?pageSpace/base.height:Infinity)
    const w=Math.ceil(base.width*scale), h=Math.ceil(base.height*scale)
    clear()
    dimensions={w,h,scale,density:Math.min(2,window.devicePixelRatio||1),step:h+22,columns}
    stage.dataset.columns=String(columns)
    zoom.value=String(Math.round(scale*100))
    stack.style.width=Math.max(stage.clientWidth,w*columns+(columns-1)*spreadGap+28)+'px'
    // The last row can align at the top even in a tall screen.
    stack.style.height=(dimensions.step*(Math.ceil(doc.numPages/columns)-1)+Math.max(dimensions.step,stage.clientHeight))+'px'
    jump(page)
  }
  function setZoom(value:number) {
    if (!doc||!Number.isFinite(value)) return
    percent=boundedProofZoom(value)
    fit.value='zoom'
    measure(current)
  }
  function commitZoom() {
    const value=asciiDigits(zoom.value).trim().replace(/[%٪]$/u,'').trim()
    if (/^[0-9]{1,3}$/u.test(value)) setZoom(Number(value))
    else if (dimensions) zoom.value=String(Math.round(dimensions.scale*100))
  }
  async function load(keep=false) {
    const serial=++version, restore=keep?current:1
    const old=task
    task=undefined; doc=undefined; base=undefined; contentsPage=0; referencePages=false
    clear()
    scope.disabled=button('refresh').disabled=true
    status.textContent=t('يجري تنضيد صفحات PDF…','Laying out the PDF sheets…')
    if (rangeStatus) rangeStatus.textContent=''
    flags()
    try {
      await old?.destroy().catch(()=>{})
      if (!live()||serial!==version) return
      const result=await fetchPDF(selectedScope())
      if (!live()||serial!==version) return
      folios=result.folios; referencePages=!!result.hasSourceAcknowledgements
      if (!GlobalWorkerOptions.workerSrc) GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
      task=getDocument({data:result.data,useSystemFonts:false,disableFontFace:true,useWasm:false,useWorkerFetch:false,stopAtErrors:true})
      const active=await task.promise
      const first=(await active.getPage(1)).getViewport({scale:1})
      if (!live()||serial!==version) return
      doc=active; base=first
      const mm=[first.width,first.height].map(v=>Math.round(v*25.4/72)).join(' × ')
      status.textContent=trim+' · '+mm+' mm · '+t('أرقام الأوراق في هذا النطاق','Physical sheets for this scope')+
        (folios==='unverified'?' · '+t('الفهرس بروابط دون أرقام مُتحقّقة','Contents links only; page numbers could not be verified'):'')
      input.max=String(active.numPages)
      measure(restore)
      if (result.hasContents) void active.getOutline().then(async outline=>{
        const toc=[...(outline||[])].reverse().find(h=>h.title==='فهرس المحتويات')
        const named:unknown=typeof toc?.dest==='string'?await active.getDestination(toc.dest):toc?.dest
        const ref=Array.isArray(named)?named[0]:undefined
        if (!ref) return
        const index=typeof ref==='number'?ref:await active.getPageIndex(ref)
        if (live()&&serial===version&&index>=0&&index<active.numPages) {contentsPage=index+1;flags()}
      }).catch(()=>{})
    } catch (error) { if (serial===version) broken(error) }
    finally { if (live()&&serial===version) scope.disabled=button('refresh').disabled=false }
  }
  if (saveRange) {
    function start() {
      if (!doc||saving) return
      let value:string
      try { value=rangeText(pageSpans(range.value,doc.numPages)) }
      catch { rangeStatus.textContent=t('أدخل أوراقًا ضمن النطاق المعروض، مثل ١٧–١٩.','Enter an in-range sheet number or range such as 17–19.'); range.focus(); return }
      const activeScope=selectedScope(), count=doc.numPages
      saving=true; flags(); scope.disabled=button('refresh').disabled=true
      rangeStatus.textContent=t('جارٍ إعداد الأوراق المختارة…','Preparing the selected sheets…')
      void saveRange!(activeScope,value,count).then(saved=>{
        if (!live()) return
        rangeStatus.textContent=saved
          ? t('حُفظت أوراق PDF: ','PDF sheets saved: ')+saved.pages+(saved.acknowledgementPages?' · '+t('يشمل الإقرار بالمصادر','Includes source acknowledgement sheets'):'')
          : t('لم يُحفظ ملف.','No file was saved.')
      }).catch(()=>{
        if (live()) rangeStatus.textContent=t('لم يُحفظ ملف. حدّث المعاينة وحاول مرة أخرى، أو صدّر النطاق كاملًا.',
          'Nothing was saved. Refresh this proof and retry, or export the full scope.')
      }).finally(()=>{saving=false;if(live()) {flags();scope.disabled=button('refresh').disabled=false}})
    }
    button('range').onclick=start
    range.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();start()}}
    el('proof-ranges').addEventListener('toggle',()=>{if(!range.value)range.value=String(current)})
  }
  if (editRunning) {
    button('running').onclick=()=>editRunning('header')
    stage.ondblclick=event=>{
      const sheet=(event.target as HTMLElement).closest('.proof-physical-sheet')
      if (!sheet) return
      const box=sheet.getBoundingClientRect(), fraction=(event.clientY-box.top)/box.height
      // Print view is read-only; only the trim's header and footer regions open the settings.
      if (fraction<=.13||fraction>=.87) editRunning(fraction<.5?'header':'footer')
    }
  }
  scope.onchange=()=>void load()
  button('refresh').onclick=()=>void load(true)
  button('contents').onclick=()=>{if(contentsPage)jump(contentsPage)}
  button('previous').onclick=()=>jump(current-1)
  button('next').onclick=()=>jump(current+1)
  input.onchange=()=>jump(Number(input.value))
  input.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();jump(Number(input.value))}}
  fit.onchange=()=>{if(fit.value==='zoom')setZoom(Number(zoom.value)); else measure(current)}
  arrangement.onchange=()=>{localStorage.setItem(arrangementKey,arrangement.value);measure(current)}
  zoom.onchange=commitZoom
  zoom.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();commitZoom();zoom.select()}}
  button('zoom-out').onclick=()=>setZoom(Number(zoom.value)-10)
  button('zoom-in').onclick=()=>setZoom(Number(zoom.value)+10)
  stage.onscroll=()=>{ if (!frame) frame=requestAnimationFrame(()=>{frame=0;showVisible()}) }
  const viewportChanged=()=>{
    clearTimeout(resize)
    resize=window.setTimeout(()=>{if(live())measure(current)},100)
  }
  const observer=new ResizeObserver(viewportChanged)
  observer.observe(stage)
  const leave=()=>{
    if (modal.open&&modal.contains(ui)) return
    modal.removeEventListener('close',leave)
    observer.disconnect()
    clearTimeout(resize)
    cancelAnimationFrame(frame)
    gone=true;version++;clear()
    void task?.destroy().catch(()=>{})
  }
  modal.addEventListener('close',leave)
  void load()
}
