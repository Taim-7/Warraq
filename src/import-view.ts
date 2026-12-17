import { digits, escape as e } from './book.ts'
import { t } from './locale.ts'
import type { ImportWarning, PdfReviewPage } from './import-contract.ts'
import { dialog, modal } from './workspace.ts'
import { action } from './view.ts'
import type { Desktop } from './bridge.ts'

export function importReport(title: string, pages: number | undefined, warnings: ImportWarning[], review:PdfReviewPage[] = [], jump?:(page:PdfReviewPage)=>void) {
  const label = (code: ImportWarning) => ({
    'word-chapter-split': t('قُسّمت بعض الفصول الطويلة إلى أجزاء في قائمة الفصول. لم تُضَف عناوين إلى النص الأصلي.', 'Long sections were divided into parts in the chapter list. No headings were inserted into the imported text.'),
    tables: t('استُورد نص الجداول من غير أعمدة أو حدود.', 'Table text was imported without columns or borders.'),
    pictures: t('لم تُستورد الصور والمرفقات والعناصر المضمّنة.', 'Pictures, attachments, and embedded objects were not imported.'),
    fields: t('لم تُستورد الحقول المتغيّرة؛ بقي نصها الظاهر إن وُجد.', 'Live fields were not imported; their visible text was retained where available.'),
    revisions: t('استُورد النص الظاهر من غير سجل التغييرات.', 'The visible text was imported without revision history.'),
    'endnotes-to-footnotes': t('تحوّلت حواشي النهاية النصية إلى حواشٍ عادية عند مواضع الإحالة. لم يُنقل ترقيمها أو موضعها الأصلي.', 'Text endnotes became editable footnotes at their references. Original endnote numbering and placement were not preserved.'),
    'custom-note-mark': t('استُوردت العلامات المخصّصة غير المعروفة كنص عادي بجانب الحاشية. لم يستنتج ورّاق فئتها.', 'Unrecognised custom note marks were kept as plain text beside the note. Warraq did not infer their category.'),
    'unsupported-notes': t('لم تُستورد بعض الحواشي أو التعليقات أو حواشي النهاية.', 'Some footnotes, comments, or endnotes were not imported.'),
    'list-format': t('تعذّر استعادة بعض علامات القوائم. بقي نصها من غير ترقيم مخمّن.', 'Some list markers could not be recovered. Their text was kept without guessed numbering.'),
    'list-labels-as-text': t('أصبحت علامات القوائم المدعومة نصًا قابلًا للتحرير. لا تُعاد الأرقام تلقائيًا.', 'Supported list markers became editable text. They do not renumber automatically.'),
    'page-breaks': t('لم يُستورد تقسيم الأعمدة أو بعض فواصل الصفحات.', 'Column layouts or some page breaks were not imported.'),
    'pdf-text-only': t('يضمّ ورّاق بعض الأسطر المتتابعة في فقرات قابلة للتحرير. راجع حدود الفقرات وترتيب الأعمدة والنص المختلط. تُستورد حواشي PDF كنصّ عادي غير مرتبط.', 'Warraq joins some wrapped lines into editable paragraphs. Check paragraph breaks, columns and mixed Arabic text against the original. PDF footnotes are plain text, not linked notes.'),
    'pdf-columns': t('رُتّبت بعض الصفحات بحسب أعمدتها. راجع ترتيبها ومواقع الحواشي في الصفحات الأصلية.', 'Likely two-column pages were reordered by column. Compare their reading order and footnote placement against the original pages.'),
    'pdf-layout-check': t('يصعب تحديد ترتيب القراءة في بعض الصفحات. راجع النص مقابل الصفحات الأصلية المرقّمة.', 'Some pages have uncertain reading order. Compare the draft against the numbered original pages.'),
    'pdf-bidi-check': t('راجع مواضع علامات الترقيم بجانب الأرقام العربية أو اللاتينية في نهاية السطر. لم يُغيّر ورّاق الترقيم الملتبس.', 'Check punctuation beside numbers at the ends of right-to-left lines. Warraq left ambiguous punctuation unchanged.'),
    'pdf-glyph-check': t('يحمل بعض النص رموزًا غير معروفة في ترميز الملف. راجع الحروف في الأصل؛ لم يخمّن ورّاق بدلًا منها.', 'Some characters have an unknown mapping in the PDF. Compare them with the original; Warraq did not guess a replacement.'),
    'pdf-arabic-marks-check': t('راجع التشكيل في الصفحات المبيّنة. قد يفصل ملف PDF بعض الحركات عن حروفها؛ لم يحذفها ورّاق أو يخمّن موضعها.', 'Check Arabic vowel marks on the indicated pages. A PDF can separate marks from their letters; Warraq did not delete them or guess where they belong.'),
    'pdf-empty-pages': t('لم نجد نصًّا قابلًا للاستخراج في بعض الصفحات؛ تحتاج الصفحات الممسوحة إلى OCR قبل الاستيراد.', 'Some pages had no extractable text. Scanned pages need OCR before import.'),
  })[code]
  const shortCheck = (kind:PdfReviewPage['issues'][number]) => ({
    'pdf-columns':t('أعمدة','Reordered columns'), 'pdf-layout-check':t('ترتيب القراءة','Check reading order'),
    'pdf-glyph-check':t('أحرف غير واضحة','Check character mapping'), 'pdf-bidi-check':t('ترقيم واتجاه','Check punctuation and direction'),
    'pdf-empty-pages':t('لا نص يمكن استخراجه','No extractable text'),
    'pdf-arabic-marks-check':t('راجع التشكيل','Check Arabic vowel marks'),
  })[kind]
  const f = dialog(t('اكتمل استيراد المسودة', 'Editable draft imported'), `
    <div class="import-report-body" tabindex="0" role="region" aria-label="${t('تفاصيل الاستيراد', 'Import details')}">
    <h3 dir="auto">${e(title)}</h3>
    <p>${t('أُنشئ كتاب جديد في مكتبتي من غير تغيير الملف الأصلي.', 'A new book was created in Library. The original file was not changed.')}</p>
    <p class="muted">${pages !== undefined
      ? t('صفحات الملف الأصلي: ' + pages, 'Original PDF pages: ' + pages)
      : t('استُورد النص والعناوين والحواشي النصية المدعومة. لم يُنقل تصميم الصفحة أو الروابط الخارجية.', 'Text, headings, and supported text footnotes were imported. Page design and external links were not copied.')}</p>
    ${review.length ? `<details class="pdf-review"><summary>${t('قارن هذه الصفحات بالأصل','Pages to compare with the original')} · ${t(digits(review.length),String(review.length))}</summary>
      <p class="muted">${t('الأرقام هي مواضع الصفحات في ملف PDF، لا أرقام المطبوع. افتح الموضع في المسودة ثم قارنه بالملف الأصلي.','Numbers are physical PDF positions, not printed folios. Open the draft at a flagged page and compare it with the original.')}</p>
      <div class="source-results">${review.map(page=>{
        const label = t('صفحة '+digits(page.number),'Page '+page.number)+' · '+page.issues.map(shortCheck).join('، ')
        return page.chapter && jump ? `<button type="button" class="source-hit" data-pdf-review-page="${page.number}" data-pdf-review-issues="${page.issues.join(' ')}">${e(label)}</button>` :
          `<p class="muted">${e(label)}</p>`
      }).join('')}</div></details>` : ''}
    ${warnings.length ? '<ul>' + warnings.map((code) => '<li>' + e(label(code)) + '</li>').join('') + '</ul>' : ''}
    </div>
    <div class="dialog-actions">${action('close', t('متابعة التحرير', 'Continue editing'), 'next','primary')}</div>
  `,'document-import-report')
  for (const button of f.querySelectorAll<HTMLButtonElement>('[data-pdf-review-page]')) button.onclick = () => {
    const page = review.find(row=>row.number===Number(button.dataset.pdfReviewPage))
    if (!page || !jump) return
    modal.close()
    jump(page)
  }
}


export function importProgressView(desk: Desktop) {
  const form = dialog(t('استيراد كتاب', 'Importing a book'), `
    <p id="import-stage" role="status">${t('اختر ملف Word أو PDF.', 'Choose a Word or PDF file.')}</p>
    <progress aria-labelledby="import-stage" hidden></progress>
    <p class="muted">${t('تبقى مسودتك الحالية والملف الأصلي كما هما.', 'Your current manuscript and the original file stay unchanged.')}</p>
    <div class="dialog-actions"><button type="button" id="import-cancel" autofocus>${t('إلغاء الاستيراد','Cancel import')}</button></div>
  `,'document-import-progress')
  modal.querySelector<HTMLButtonElement>('.modal-header [data-action=close]')!.hidden = true
  const button = form.querySelector<HTMLButtonElement>('#import-cancel')!
  const status = form.querySelector<HTMLElement>('#import-stage')!
  const bar = form.querySelector<HTMLProgressElement>('progress')!
  const cancel = () => {
    if (button.disabled) return
    button.disabled = true
    status.textContent = t('جارٍ الإلغاء…', 'Cancelling…')
    void desk.cancelDocumentImport().catch(() => {})
  }
  button.onclick = cancel
  const cancelEvent = (event: Event) => { event.preventDefault(); cancel() }
  modal.addEventListener('cancel', cancelEvent)
  const unsubscribe = desk.onDocumentImportProgress((state) => {
    if (button.disabled && state.stage !== 'saving') return
    bar.hidden = false
    if (state.stage === 'pdf-pages' && typeof state.done === 'number' && state.total) {
      bar.max = state.total
      bar.value = state.done
      const n = (value: number) => digits(String(value))
      status.textContent = t(`قراءة صفحات PDF: ${n(state.done)} من ${n(state.total)}`, `Reading PDF pages: ${state.done} of ${state.total}`)
    } else {
      bar.removeAttribute('value')
      status.textContent = state.stage === 'reading' ? t('قراءة الملف…', 'Reading the selected file…')
        : state.stage === 'word-text' ? t('استخراج النص والعناوين والحواشي من Word…', 'Extracting Word text, headings, and footnotes…')
        : t('حفظ المسودة الجديدة…', 'Saving the new manuscript…')
      if (state.stage === 'saving') button.disabled = true
    }
  })
  return { close() { unsubscribe(); modal.removeEventListener('cancel',cancelEvent); if (modal.classList.contains('document-import-progress')) modal.close() } }
}

/** Match messages from our own importer, not filenames, paths or raw parser
 * errors. Give an author one next step without surfacing internals. */
export function importFailure(error: unknown, back?: () => void) {
  const raw = error instanceof Error ? error.message : ''
  const reason = /scann|OCR|selectable|extractable|no readable text/iu.test(raw)
    ? t('لم يجد ورّاق نصًا قابلاً للنسخ. تحتاج صفحات PDF المصوّرة إلى OCR أولًا، ثم أعد الاستيراد.', 'Scanned PDFs need OCR before import. Open a copy with selectable text, then try again.')
    : /limit|size|large|too many/iu.test(raw)
    ? t('الملف أكبر مما يمكن تحويله بأمان. جرّب استيراد المجلدات أو نطاقات الصفحات على حدة.', 'The editable content exceeds the safe import limit. Try individual volumes or smaller page ranges.')
    : /word document|unencrypted|archive|\bdocx\b/iu.test(raw)
    ? t('تعذّرت قراءة ملف Word. افتحه في Word واحفظ نسخة ‎.docx غير محمية بكلمة مرور ثم جرّبها.', 'Could not read the Word file. Save an unencrypted .docx copy in Word and try that file.')
    : /password|encrypt/iu.test(raw)
    ? t('الملف محمي بكلمة مرور. استورد نسخة غير محمية تملك صلاحية استخدامها.', 'The document is password-protected. Import an unencrypted copy you are allowed to use.')
    : t('تعذّرت قراءة الملف. تأكّد أنه يفتح، أو جرّب نسخة جديدة بصيغة ‎.docx أو PDF.', 'Could not read this file. Check that it opens, or try a fresh .docx or PDF copy.')
  const form = dialog(t('لم يتم الاستيراد','Import did not finish'), `
    <p role="alert">${e(reason)}</p>
    <p class="muted">${t('لم يُغيّر ورّاق الملف الأصلي أو مسودتك المفتوحة.', 'Warraq did not change the original file or your open manuscript.')}</p>
    <div class="dialog-actions">${action('import-document',t('اختر ملفًا آخر','Choose another file'),'docx','primary')}
      ${back ? '<button type="button" data-import-back>'+t('العودة إلى مكتبتي','Back to My library')+'</button>' : action('close',t('إغلاق','Close'),'close','outlined')}</div>
  `,'document-import-failure')
  if (back) form.querySelector<HTMLButtonElement>('[data-import-back]')!.onclick = back
}
