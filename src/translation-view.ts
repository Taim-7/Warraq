import { escape as e } from './book.ts'
import type { Desktop } from './bridge.ts'
import { t } from './locale.ts'
import { acknowledgmentHTML, copyCreditKinds } from './proof.ts'
import { eligibleArabic, localModelName, translationLimits, type TranslationIssue } from './local-translation.ts'
import type { Project } from './project.ts'
import { dialog, toast } from './workspace.ts'

let dirtyDraft = () => false
export const translationUnsaved = () => dirtyDraft()

export async function showTranslation(desk: Desktop, project: Project, chapter = project.active, legacy = false) {
  const data = await desk.translation(project.id, chapter)
  const draft = data.draft
  if (!legacy && !draft) return openSegments(desk, project, chapter)
  const stale = draft && draft.sourceRevision !== data.sourceRevision
  const notices = copyCreditKinds(data.parts.flatMap(p => [p.sourceKind, ...(p.runs || []).map(r => r.sourceKind)].filter((k): k is string => !!k)))
  const f = dialog(t('مساحة الترجمة اليدوية', 'Manual translation workspace'),
    `<p class="muted">${t('ترجم بنفسك فصلًا فصلًا. لا تتصل هذه الأداة بالإنترنت، وتبقى المسودة منفصلة عن الكتاب وملفات التصدير والنسخ الاحتياطية.', 'Translate one chapter at a time. Drafts stay offline, separate from your manuscript, exports and backup files.')}</p>
    <label class="field"><span>${t('الفصل','Chapter')}</span><select name="translation-chapter">${project.chapters.map(c => `<option value="${c.id}" ${c.id === chapter ? 'selected' : ''}>${e(c.title)}</option>`).join('')}</select></label>
    <p aria-live="polite">${stale ? t('تغيّر نص المصدر: راجع المسودة مع النص الحالي.', 'The source changed. Check your draft against the current text.') : draft?.status === 'reviewed' ? t('تمت المراجعة مع المصدر الحالي.', 'Reviewed against the current source.') : t('مسودة غير مراجعة.', 'Unreviewed draft.')}</p>
    ${data.clipped ? `<p>${t('الفصل طويل؛ يُعرض أوله فقط. المراجعة الكاملة غير متاحة هنا.', 'This chapter exceeds the preview limit. Only the beginning is shown; review is disabled.')}</p>` : ''}
    <div class="translation-columns">
      <div><h3>${t('النص العربي المحفوظ', 'Saved Arabic text')}</h3><div class="translation-source" tabindex="0" dir="rtl" lang="ar">${data.parts.map(p => `<p ${p.sourceKind ? 'data-source-copy="' + e(p.sourceKind) + '"' : ''}>${p.runs ? p.runs.map(r => r.sourceKind ? `<bdi dir="rtl" data-source-copy="${e(r.sourceKind)}">${e(r.text)}</bdi>` : e(r.text)).join('') : e(p.text)}</p>`).join('')}${acknowledgmentHTML(notices, true)}</div></div>
      <label class="field"><span>${t('مسودة الترجمة الإنجليزية', 'English translation draft')}</span>
      <textarea name="translation-text" rows="12" maxlength="100000" lang="en" dir="ltr">${e(draft?.text || '')}</textarea></label>
    </div>
    <div class="pair"><button type="button" data-open-segments>${t("الترجمة بالفقرات", "Translate by paragraph")}</button><button class="primary" type="submit" value="draft">${t('حفظ المسودة','Save draft')}</button>
      <button class="outlined" type="submit" value="reviewed" ${data.clipped ? 'disabled' : ''}>${t('حفظ بعد المراجعة','Save as reviewed')}</button>
      <button class="outlined" type="button" data-translation-copy>${t('نسخ الترجمة','Copy translation')}</button>
      <button class="outlined" type="button" data-translation-reset>${t('إلغاء التعديلات غير المحفوظة','Discard unsaved changes')}</button></div>`, 'translation-workspace',
    async (form) => {
      const next = await desk.saveTranslation(project.id, chapter, field.value, data.sourceRevision, status === 'reviewed')
      original = next.text
      await showTranslation(desk, project, chapter)
      toast(t('حُفظت الترجمة على جهازك.', 'Translation saved on this device.'))
    })
  f.querySelector<HTMLButtonElement>("[data-open-segments]")!.onclick = () => {
    if (dirty()) return remind()
    void openSegments(desk, project, chapter).catch(() => toast(t("تعذّر فتح الترجمة.", "Could not open translation.")))
  }
  const selector = f.querySelector<HTMLSelectElement>('[name=translation-chapter]')!
  const field = f.querySelector<HTMLTextAreaElement>('[name=translation-text]')!
  const modal = f.closest('dialog')!
  let original = field.value, status = 'draft'
  const dirty = () => field.value !== original
  dirtyDraft = () => f.isConnected && modal.open && dirty()
  field.oninput = () => { selector.disabled = dirty() }
  f.addEventListener('submit', (ev) => {
    status = (ev.submitter as HTMLButtonElement | null)?.value || 'draft'
  }, { capture: true })
  selector.onchange = () => { void showTranslation(desk, project, selector.value).catch(() => {
    selector.value = chapter
    toast(t('تعذّر فتح المسودة.', 'Could not open the draft.'))
  }) }
  f.querySelector<HTMLButtonElement>('[data-translation-reset]')!.onclick = () => {
    field.value = original
    selector.disabled = false
  }
  f.querySelector<HTMLButtonElement>('[data-translation-copy]')!.onclick = () => {
    if (field.value.trim()) void desk.copyTitle(field.value).then(
      () => toast(t('نُسخ نص الترجمة.', 'Translation copied.')),
      () => toast(t('تعذّر نسخ الترجمة.', 'Could not copy the translation.')),
    )
  }
  const remind = () => toast(t('احفظ المسودة أو ألغِ التعديلات أولًا.', 'Save the draft or discard your changes first.'))
  // Attach to the current nodes so opening another dialog removes the handlers.
  modal.querySelector<HTMLButtonElement>('[data-action=close]')?.addEventListener('click', (ev) => {
    if (dirty()) { ev.stopImmediatePropagation(); remind() }
  })
  f.onkeydown = (ev) => {
    if (ev.key === 'Escape' && dirty()) { ev.preventDefault(); ev.stopPropagation(); remind() }
  }
}

async function openSegments(desk: Desktop, project: Project, chapter: string) {
  const data = await desk.translationSegments(project.id, chapter)
  let segments = data.segments
  const slots = data.keys.flatMap((k, i) => k && !(data.clipped && i === data.keys.length - 1) ? [i] : [])
  const active = new Set(data.keys)
  const archived = Object.entries(segments).filter(([key]) => !active.has(key))
  const kinds = data.parts.flatMap(p => [p.sourceKind, ...(p.runs || []).map(r => r.sourceKind)].filter((k): k is string => !!k))
  const notices = copyCreditKinds([...kinds,...archived.flatMap(([,row])=>row.sourceKinds || [])])
  const f = dialog(t('الترجمة الإنجليزية', 'English translation'),
    `<p class="muted">${t('هذه ترجمة على جهازك فقط. لا يتغير المخطوط. راجع المراجع والحواشي والصور وأضف ما تحتاج إليه إلى نسخة الترجمة؛ لا تنتقل تلقائيًا.', 'Work offline without changing the manuscript. References, footnotes, images, and formatting are not carried over; add anything you need to the translated copy.')}</p>
    <label class="field">${t('الفصل', 'Chapter')} <select name="segment-chapter">${project.chapters.map(c => `<option value="${e(c.id)}" ${c.id === chapter ? 'selected' : ''}>${e(c.title)}</option>`).join('')}</select></label>
    ${data.clipped ? `<p>${t('يظهر أول الفصل فقط لطوله. تصدير هذا الفصل غير متاح هنا.', 'Only the beginning of this long chapter is shown. Chapter export is not available here.')}</p>` : ''}
    <label class="field translation-jump"><span>${t('انتقل إلى فقرة', 'Jump to paragraph')}</span><select data-seg-jump></select></label>
    <div class="translation-nav"><button type="button" data-seg-prev>${t('السابقة','Previous')}</button>
    <button type="button" data-seg-next>${t('التالية','Next')}</button>
    <button type="button" data-seg-todo>${t('التالية دون مراجعة','Next needing review')}</button>
    <button type="button" data-seg-expand aria-pressed="false">${t('وسّع العرض','Enlarge comparison')}</button>
    <button type="button" data-ai-toggle aria-controls="local-translation-panel" aria-expanded="false">${t('ترجمة آلية','Auto translate')}</button></div>
    <p data-seg-status aria-live="polite"></p>
    <div class="translation-columns">
      <section><h3>${t('النص الأصلي','Source text')}</h3><div class="translation-source" data-seg-source tabindex="0" dir="auto"></div></section>
      <label class="field"><span>${t('الترجمة الإنجليزية','English text')}</span><textarea name="segment-text" dir="ltr" lang="en" maxlength="25000" rows="8"></textarea></label>
    </div>
    <div class="translation-actions"><button class="primary" type="button" data-seg-review>${t('اعتماد الترجمة','Mark reviewed')}</button>
      <button type="button" data-seg-save>${t('حفظ المسودة','Save draft')}</button>
      <button type="button" data-seg-discard>${t('إلغاء التعديل','Discard edit')}</button>
      <button type="button" data-seg-export>${t('تصدير الفصل المراجع إلى Word','Export reviewed chapter to Word')}</button>
      ${data.draft ? `<button type="button" data-seg-legacy>${t('فتح مسودة الفصل السابقة','Open previous chapter draft')}</button>` : ''}
    </div>
    <section id="local-translation-panel" class="translation-ai" hidden>
      <p class="muted">${t('مسودات إنجليزية من Ollama على جهازك. راجعها قبل الاعتماد.', 'English drafts from Ollama on this PC. Review them before use.')}</p>
      <div class="translation-nav">
        <button type="button" data-ai-detect>${t('أعد فحص Ollama','Recheck Ollama')}</button>
        <label>${t('النموذج المحلي','Local model')} <select data-ai-model disabled></select></label>
      </div>
      <p role="status" tabindex="-1" data-ai-status></p>
      <details data-ai-setup>
        <summary>${t('إعداد Ollama على Windows','Set up Ollama on Windows')}</summary>
        <ol>
          <li>${t('من الأيقونات قرب الساعة، انقر بزر الفأرة الأيمن على Ollama واختر خروج (Quit). إغلاق نافذة المحادثة وحده لا يكفي.', 'Right-click the Ollama icon near the clock and choose Quit. Closing its chat window is not enough.')}</li>
          <li>${t('من قائمة البدء، ابحث عن «تعديل متغيرات البيئة لحسابك». أضف متغيرًا في قسم متغيرات المستخدم:', 'In Start, search for “Edit environment variables for your account”. Under User variables, add:')} <bdi dir="ltr"><code>OLLAMA_NO_CLOUD</code> = <code>1</code></bdi>.</li>
          <li>${t('شغّل Ollama من قائمة البدء، ثم اختر «أعد فحص Ollama» هنا. لا يغيّر ورّاق إعدادات Ollama أو يثبّت نموذجًا تلقائيًا.', 'Start Ollama again from Start, then choose Recheck Ollama here. Warraq does not change Ollama settings or install models for you.')}</li>
        </ol>
      </details>
      <details class="translation-recommendations">
        <summary>${t('نماذج مقترحة وأوامر التثبيت','Suggested models and install commands')}</summary>
        <p class="muted">${t('إن كان نموذجك الحالي يعمل، احتفظ به وقارن فقرتين قبل تنزيل نموذج آخر. ينزّل الأمر ملفات النموذج فقط؛ ورّاق ينسخه ولا يشغّله.', 'If your current model works, keep it. Compare a couple of passages before downloading another. The command downloads model files only; Warraq copies it and never runs it.')}</p>
        <div class="translation-model-card"><bdi dir="ltr">Qwen 3.5 9B Q4</bdi><small>${t('تجربة للجودة · 6.6 GB تقريبًا · قد يستخدم الذاكرة والـ CPU أيضًا على بطاقة 8 GB.', 'Quality candidate · about 6.6 GB · may still use system memory and CPU on an 8 GB GPU.')}</small>
          <code dir="ltr">ollama pull qwen3.5:9b-q4_K_M</code><button type="button" data-ai-copy="quality">${t('نسخ الأمر','Copy command')}</button></div>
        <div class="translation-model-card"><bdi dir="ltr">Qwen 3 4B Instruct</bdi><small>${t('أخف للجهاز أو للـ CPU · 2.5 GB تقريبًا. راجع المصطلحات والإحالات حرفيًا.', 'Lighter fallback for the GPU or CPU · about 2.5 GB. Check specialist terms and references closely.')}</small>
          <code dir="ltr">ollama pull qwen3:4b-instruct-2507-q4_K_M</code><button type="button" data-ai-copy="light">${t('نسخ الأمر','Copy command')}</button></div>
        <p class="muted">${t('نفّذ الأمر بنفسك في PowerShell ثم اضغط «أعد فحص Ollama». حجم التنزيل ليس مقدار ذاكرة التشغيل.', 'Run the command yourself in PowerShell, then use Recheck Ollama. Download size is not runtime memory use.')}</p>
      </details>
      <label class="field"><span>${t('اسم عرض المترجم (على هذا الجهاز فقط)', 'Translator display name (this device only)')}</span>
        <input data-ai-alias type="text" dir="auto" maxlength="60" autocomplete="off" disabled></label>
      <details data-ai-terms-help>
        <summary>${t('مصطلحات وتوضيح المعنى (اختياري)','Translation hints (optional)')}</summary>
        <label class="field"><span>${t('مثال: الوقف = charitable endowment','For example: الوقف = charitable endowment')}</span>
          <textarea data-ai-terms dir="auto" rows="2" maxlength="${translationLimits.terms}"></textarea>
        </label>
      </details>
      <label><input type="checkbox" data-ai-consent> ${t('أسمح لـ Ollama على هذا الجهاز بترجمة النص المحدد.', 'Let Ollama on this PC translate the selected text.')}</label>
      <div class="translation-nav">
        <button type="button" data-ai-one>${t('ترجم هذه الفقرة','Translate this paragraph')}</button>
        <button type="button" data-ai-chapter>${t('ترجم الفقرات الفارغة في الفصل','Translate blank paragraphs in this chapter')}</button>
        <button type="button" data-ai-stop hidden>${t('إيقاف الترجمة','Stop translation')}</button>
      </div>
      <p class="muted" data-ai-skips></p>
    </section>
    ${archived.length ? `<details><summary>${t('مسودات تغيّر نصها أو حُذف','Drafts with changed or removed source')} (${archived.length})</summary>
    <p>${t('هذه النصوص محفوظة هنا لتراجعها أو تنسخ منها؛ لن تظهر في التصدير.', 'These are kept here for review or copying. They do not appear in the export.')}</p>
    ${archived.map(([, d]) => `<div class="translation-columns"><p dir="auto" ${d.sourceKinds?.length ? 'data-source-copy="' + e(d.sourceKinds.join(' ')) + '"' : ''}>${e(d.source)}</p><p dir="ltr" lang="en">${e(d.text)}</p></div>`).join('')}</details>` : ''}
    ${acknowledgmentHTML(notices, true)}`, 'translation-workspace translation-segments')
  const modal = f.closest('dialog')!
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => f.querySelector<T>(selector)!
  const field = find<HTMLTextAreaElement>('[name=segment-text]')
  const select = find<HTMLSelectElement>('[name=segment-chapter]')
  const jump = find<HTMLSelectElement>('[data-seg-jump]')
  const button = (name: string) => find<HTMLButtonElement>('[data-seg-' + name + ']')
  let cursor = slots.findIndex(i => !segments[data.keys[i]]?.reviewed)
  if (cursor < 0) cursor = 0
  const key = () => data.keys[slots[cursor]]
  let saved = '', busy = false, running = false, finding = false, aiReady = false
  const ai = (name:string) => find<HTMLButtonElement>('[data-ai-' + name + ']')
  const model = find<HTMLSelectElement>('[data-ai-model]')
  const alias = find<HTMLInputElement>('[data-ai-alias]')
  const aliasKey = (name:string) => 'warraq.translation-label.' + name
  const displayModel = (name:string) => {
    const label = localModelName(name) ? localStorage.getItem(aliasKey(name))?.slice(0,60) : undefined
    return label ? label + ' (' + name + ')' : name
  }
  const consent = find<HTMLInputElement>('[data-ai-consent]')
  const terms = find<HTMLTextAreaElement>('[data-ai-terms]')
  const aiStatus = find('[data-ai-status]')
  const setup = find<HTMLDetailsElement>('[data-ai-setup]')
  const missing = () => slots.filter(i=>!segments[data.keys[i]] && eligibleArabic(data.parts[i].text))
  const dirty = () => field.value !== saved
  dirtyDraft = () => f.isConnected && modal.open && (dirty() || busy)
  function controls() {
    const reviewed = slots.filter(i => segments[data.keys[i]]?.reviewed).length
    const current = segments[key()]
    const status = !slots.length ? t('لا توجد فقرات نصية.','No text paragraphs.') :
      t(`الفقرة ${cursor + 1} من ${slots.length} · تمت مراجعة ${reviewed} · `, `Paragraph ${cursor + 1} of ${slots.length} · ${reviewed} reviewed · `) +
      (dirty() ? t('تعديل غير محفوظ','Unsaved edit') : current?.reviewed ? t('مراجَعة','Reviewed') : current?.generatedBy
        ? t('مسودة آلية تحتاج مراجعة: ', 'Generated draft needs review: ') + displayModel(current.generatedBy)
        : current ? t('مسودة','Draft') : t('لم تترجم بعد','Not translated'))
    const statusNode = find('[data-seg-status]')
    if (statusNode.textContent !== status) statusNode.textContent = status
    const blocked = dirty() || busy
    select.disabled = blocked
    jump.disabled = blocked || !slots.length
    field.readOnly = busy || !slots.length
    for (const name of ['prev','next','todo','export']) button(name).disabled = blocked || !slots.length
    button('prev').disabled ||= cursor === 0
    button('next').disabled ||= cursor >= slots.length - 1
    button('todo').disabled ||= reviewed === slots.length
    button('export').disabled ||= !!data.clipped || reviewed !== slots.length
    button('save').disabled = busy || !dirty()
    button('discard').disabled = busy || !dirty()
    button('review').disabled = busy || !field.value.trim() || (!dirty() && !!current?.reviewed)
    if (data.draft) button('legacy').disabled = blocked
    ai('detect').disabled = busy || finding
    model.disabled = busy || finding || model.options.length <= 1
    alias.disabled = busy || finding || !localModelName(model.value)
    for (const control of f.querySelectorAll<HTMLButtonElement>('[data-ai-copy]')) control.disabled = busy
    consent.disabled = terms.readOnly = busy
    const allowed = aiReady && !blocked && !finding && !!model.value && consent.checked
    ai('one').disabled = !allowed || !key() || !!current || !eligibleArabic(data.parts[slots[cursor]]?.text ?? '')
    ai('chapter').disabled = !allowed || !missing().length
    ai('stop').hidden = !running
    const skipped = slots.filter(i=>!segments[data.keys[i]] && !eligibleArabic(data.parts[i].text)).length
    find('[data-ai-skips]').textContent = skipped ? t('فقرات تحتاج ترجمة يدوية: ', 'Paragraphs needing manual translation: ') + count(skipped) : ''
  }
  function reviewList() {
    jump.replaceChildren(...slots.map((index, i)=>{
      const part=data.parts[index]
      const row=segments[data.keys[index]]
      const snippet=Array.from(part.text.trim().replace(/\s+/gu,' ')).slice(0,64).join('')
      const state=row?.reviewed ? t('مراجَعة','Reviewed') :
        row ? t('مسودة','Draft') : t('فارغة','Blank')
      const option=document.createElement('option')
      option.value=String(i)
      option.textContent=count(i + 1) + ' · ' + state + ' · ' + snippet
      return option
    }))
    jump.value=String(cursor)
  }
  function display(focus = false) {
    const part = data.parts[slots[cursor]]
    const source = find('[data-seg-source]')
    source.innerHTML = part?.runs ? part.runs.map(r => r.sourceKind ? `<bdi dir="rtl" data-source-copy="${e(r.sourceKind)}">${e(r.text)}</bdi>` : e(r.text)).join('') : e(part?.text || '')
    if (part?.sourceKind) source.dataset.sourceCopy = part.sourceKind
    else delete source.dataset.sourceCopy
    source.scrollTop = 0
    field.value = saved = segments[key()]?.text || ''
    field.scrollTop = 0
    jump.value = String(cursor)
    controls()
    if (focus) field.focus()
  }
  function todo() {
    for (let i = 1; i <= slots.length; i++) {
      const next = (cursor + i) % slots.length
      if (!segments[data.keys[slots[next]]]?.reviewed) { cursor = next; display(true); return }
    }
    controls()
  }
  async function save(reviewed: boolean) {
    busy = true
    controls()
    try {
      segments = await desk.saveTranslationSegment(project.id, chapter, key(), field.value, data.sourceRevision, reviewed)
      saved = field.value
      reviewList()
      if (reviewed) todo()
      else field.focus()
    } catch { toast(t('تعذّر حفظ الفقرة. لم تتغير المسودة المحفوظة.', 'Could not save this paragraph. The saved draft was not changed.')) }
    finally { busy = false; controls(); field.focus() }
  }
  const problem = (code?:TranslationIssue) => {
    switch (code) {
      case 'offline': return t('شغّل Ollama على هذا الجهاز (127.0.0.1:11434)، ثم حدّث القائمة.', 'Start the Ollama app on this PC (127.0.0.1:11434), then refresh.')
      case 'cloud': return t('Ollama يعمل، لكن السحابة مفعّلة. لم يُرسل ورّاق الفقرة. اتبع خطوات الإعداد أدناه (OLLAMA_NO_CLOUD).', 'Ollama is running with cloud features enabled. Warraq did not send the passage. Follow the setup steps below (OLLAMA_NO_CLOUD).')
      case 'protocol': return t('تعذّر التحقق من الوضع المحلي. حدّث Ollama وجرّب مرة أخرى.', 'Could not verify local-only mode. Update Ollama and try again.')
      case 'model': return t('النموذج غير متاح للترجمة المحلية أو تغيّر. اعرض النماذج من جديد.', 'The model changed or cannot generate text locally. Refresh installed models.')
      case 'timeout': return t('توقّف العمل بعد انتهاء مهلة الترجمة.', 'Translation exceeded its time limit.')
      case 'output': return t('لم ينتج النموذج ترجمة مكتملة. لم تُحفظ الفقرة.', 'The model did not return a complete translation. That paragraph was not saved.')
      case 'stale': return t('تغيّر النص أو تعذّر الحفظ. أعد فتح الفصل للمحاولة.', 'The source changed or the draft could not be saved. Reopen the chapter before retrying.')
      default: return t('تعذّر بدء الترجمة المحلية.', 'Could not start local translation.')
    }
  }
  const count = (n:number) => t(n.toLocaleString('ar', {numberingSystem:'arab'}),String(n))
  async function detectModels() {
    if (finding || busy) return
    aiReady=false; finding=true; controls()
    aiStatus.textContent=t('جارٍ التحقق من Ollama…','Checking Ollama…')
    try {
      const result=await desk.translationModels()
      if (!f.isConnected || !modal.open) return
      const previous=model.value || localStorage.getItem('warraq.translation-model') || ''
      const placeholder=document.createElement('option')
      placeholder.value=''
      placeholder.textContent=t('اختر نموذجًا…','Choose a model…')
      model.replaceChildren(placeholder,...result.models.map(row=>{
        const name=document.createElement('option')
        name.value=row.name
        name.textContent=row.name + ' · ' + (row.size / 1e9).toFixed(1) + ' GB'
        return name
      }))
      aiReady=!result.issue && result.models.length > 0
      // A fresh safety check never carries forward permission from an earlier result.
      consent.checked=false
      setup.open=result.issue === 'cloud' || result.issue === 'offline'
      model.value=result.models.some(row=>row.name===previous) ? previous : result.models.length === 1 ? result.models[0].name : ''
      readAlias()
      aiStatus.textContent=result.issue ? problem(result.issue) : result.models.length
        ? t('الوضع المحلي مؤكّد والسحابة معطّلة. اختر النموذج واسمح باستخدامه قبل الترجمة.', 'Local-only mode verified. Choose a model and give permission before translating.')
        : t('لم يُعثر على نموذج نصّي محلي مثبّت.', 'No supported local text model was found. Check that it appears in the Ollama model list, then refresh.')
    } catch { model.replaceChildren(); readAlias(); consent.checked=false; setup.open=true; aiStatus.textContent=problem('offline') }
    finally { finding=false; controls() }
  }
  ai('detect').onclick=detectModels
  const aiPanel=find('#local-translation-panel')
  ai('toggle').onclick=()=> {
    aiPanel.hidden=!aiPanel.hidden
    ai('toggle').setAttribute('aria-expanded',String(!aiPanel.hidden))
    if (!aiPanel.hidden) {
      aiPanel.scrollIntoView({block:'nearest'})
      void detectModels()
    }
  }
  const readAlias=()=> { alias.value=localModelName(model.value) ? localStorage.getItem(aliasKey(model.value)) || '' : '' }
  alias.oninput=()=> {
    if (!localModelName(model.value) || busy) return
    const label=alias.value.replace(/[\p{Cc}\p{Cf}]/gu,'').trim()
    if (label) localStorage.setItem(aliasKey(model.value),label)
    else localStorage.removeItem(aliasKey(model.value))
    controls()
  }
  alias.onblur=readAlias
  const commandByChoice={quality:'ollama pull qwen3.5:9b-q4_K_M',light:'ollama pull qwen3:4b-instruct-2507-q4_K_M'} as const
  for(const copy of f.querySelectorAll<HTMLButtonElement>('[data-ai-copy]')) copy.onclick=async()=>{
    const choice=copy.dataset.aiCopy
    if (choice!=='quality' && choice!=='light') return
    try {
      await desk.copyTitle(commandByChoice[choice])
      toast(t('نُسخ الأمر. لم يُشغَّل شيء.', 'Command copied. Nothing was run.'))
    } catch { toast(t('تعذّر النسخ. يمكنك تحديد الأمر ونسخه بنفسك.', 'Could not copy. You can select and copy the command manually.')) }
  }
  consent.onchange=controls
  model.onchange=()=> {
    if (model.value) localStorage.setItem('warraq.translation-model',model.value)
    else localStorage.removeItem('warraq.translation-model')
    consent.checked=false
    readAlias()
    controls()
  }
  async function generate(chapterMode:boolean) {
    const target=chapterMode ? undefined : key()
    if (chapterMode ? ai('chapter').disabled : ai('one').disabled) return
    busy=running=true; ai('stop').disabled=false; controls()
    aiStatus.textContent=t('جارٍ إعداد الترجمة…','Preparing local translation…')
    let review=false
    const unlisten=desk.onTranslationProgress(({done,total})=>{
      if (f.isConnected && running && !ai('stop').disabled)
        aiStatus.textContent=t('مسودات حُفظت: ','Drafts saved: ') + count(done) + ' / ' + count(total)
    })
    try {
      const result=await desk.translateLocal({id:project.id,chapter,revision:data.sourceRevision,model:model.value,
        ...(target ? {key:target} : {}), ...(terms.value.trim() ? {terms:terms.value.trim()} : {}),consent:true})
      const next=await desk.translationSegments(project.id,chapter)
      if (next.sourceRevision === data.sourceRevision) { segments=next.segments; reviewList(); display(); review=!!target && result.done > 0 }
      if (result.state === 'error' && ['cloud','offline','protocol','model'].includes(result.issue || '')) {
        // A server can restart or change after the initial check. Recheck before retrying.
        aiReady=false; consent.checked=false
        if (result.issue === 'cloud' || result.issue === 'offline') setup.open=true
      }
      aiStatus.textContent=t('المسودات الجديدة: ','New drafts: ') + count(result.done) + '. ' +
        (result.state==='error' ? problem(result.issue)
          : result.state==='stopped' ? t('أُوقفت الترجمة. بقي ما حُفظ.', 'Stopped. Saved drafts were kept.')
          : result.remaining > 0 ? t('يمكنك متابعة الدفعة التالية.', 'You can run the next batch.')
          : t('راجع المسودات قبل تصديرها.', 'Review drafts before export.'))
    } catch { aiStatus.textContent=problem() }
    finally {
      unlisten(); busy=running=false; controls()
      if (review) field.focus()
      else aiStatus.focus({preventScroll:true})
    }
  }
  ai('one').onclick=()=>void generate(false)
  ai('chapter').onclick=()=>void generate(true)
  ai('stop').onclick=()=>{
    ai('stop').disabled=true
    aiStatus.textContent=t('جارٍ إيقاف الترجمة…','Stopping translation…')
    void desk.cancelTranslation().catch(()=>{ ai('stop').disabled=false; aiStatus.textContent=problem() })
  }
  button('expand').onclick = () => {
    const expanded=modal.classList.toggle('translation-expanded')
    button('expand').setAttribute('aria-pressed',String(expanded))
    button('expand').textContent=expanded ? t('صغّر العرض','Compact comparison') : t('وسّع العرض','Enlarge comparison')
  }
  field.oninput = controls
  jump.onchange = () => {
    const i=Number(jump.value)
    if (dirty() || busy || !Number.isInteger(i) || i<0 || i>=slots.length) { jump.value=String(cursor); return }
    cursor=i
    display(true)
  }
  button('prev').onclick = () => { cursor--; display(true) }
  button('next').onclick = () => { cursor++; display(true) }
  button('todo').onclick = todo
  button('save').onclick = () => void save(false)
  button('review').onclick = () => void save(true)
  button('discard').onclick = () => display(true)
  button('export').onclick = async () => {
    busy = true; controls()
    try {
      if (await desk.exportTranslationChapter(project.id, chapter))
        toast(t('صُدّر الفصل المراجع.', 'Reviewed chapter exported.'))
    } catch { toast(t('تعذّر تصدير الفصل.', 'Could not export the chapter.')) }
    finally { busy = false; controls() }
  }
  select.onchange = () => {
    const destination = select.value
    busy = true; controls()
    void openSegments(desk, project, destination).catch(() => {
      busy = false; select.value = chapter; controls()
      toast(t('تعذّر فتح الفصل.', 'Could not open the chapter.'))
    })
  }
  if (data.draft) button('legacy').onclick = () => {
    void showTranslation(desk, project, chapter, true).catch(() => toast(t('تعذّر فتح المسودة.', 'Could not open the draft.')))
  }
  const guard = (event: Event) => {
    if (dirty() || busy) {
      event.preventDefault(); event.stopImmediatePropagation()
      toast(t('احفظ التعديل أو ألغِه أولًا.', 'Save or discard this edit first.'))
    }
  }
  modal.querySelector('[data-action=close]')?.addEventListener('click', guard)
  f.onkeydown = ev => { if (ev.key === 'Escape') guard(ev) }
  reviewList()
  display()
}
