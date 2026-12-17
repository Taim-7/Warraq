import { t } from './locale.ts'

type QuotationFormat = 'inline' | 'box'

/** Keep both choices in sight, rather than hiding the inline option in a list. */
export function quoteFormatField(initial: QuotationFormat = 'box', manual = false) {
  return `<fieldset class="quote-format"><legend>${t('شكل الاقتباس في الكتاب','Quotation format')}</legend><div class="quote-format-options">
    <label><input type="radio" name="presentation" value="inline" ${initial === 'inline' ? 'checked' : ''}>
      <span><b>${t('داخل الفقرة','Inline at cursor')}</b><small>${manual
        ? t('نص قابل للتحرير، وحاشية إذا أضفت مرجعًا','Editable text. A footnote if you add a reference.')
        : t('عند المؤشر، مع حاشية للمرجع','In the paragraph, with a reference footnote.')}</small></span></label>
    <label><input type="radio" name="presentation" value="box" ${initial === 'box' ? 'checked' : ''}>
      <span><b>${t('في إطار مستقل','In a separate box')}</b><small>${t('النص والمرجع في كتلة منفصلة','Text and reference in a separate block.')}</small></span></label></div></fieldset>`
}
export const asInline = (form: HTMLFormElement) => form.querySelector<HTMLInputElement>('[name=presentation]:checked')?.value === 'inline'

export function setupQuoteFormat(form: HTMLFormElement) {
  let chosen = false
  function update() {
    const inline = asInline(form)
    for (const block of form.querySelectorAll<HTMLElement>('[data-quote-box-controls]')) block.hidden = inline
    for (const name of ['place','align']) {
      const control = form.elements.namedItem(name) as HTMLSelectElement | null
      if (control) {
        control.disabled = inline
        control.closest('label')!.hidden = inline
      }
    }
  }
  for (const input of form.querySelectorAll<HTMLInputElement>('[name=presentation]'))
    for (const event of ['click','change']) input.addEventListener(event, () => {
      chosen = true
      update()
    })
  update()
  return {
    suggest(format: QuotationFormat) {
      // An explicitly chosen box stays a box even after the excerpt changes.
      if (chosen) return
      const input = form.querySelector<HTMLInputElement>(`[name=presentation][value="${format}"]`)
      if (input) input.checked = true
      update()
    },
  }
}
