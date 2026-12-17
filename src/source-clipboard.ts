import { acknowledgmentHTML, copyCreditKinds, creditHeading } from './proof.ts'
import type { EditorView } from '@tiptap/pm/view'

function write(event: ClipboardEvent, html: HTMLElement | DocumentFragment, text: string, kinds: string[]) {
  if (!event.clipboardData) return false
  const notices = copyCreditKinds(kinds)
  if (!notices.length) return false
  const wrapper = document.createElement('div')
  wrapper.append(html)
  // Printed/clipboard credit is independent of the publication's per-quote citation style.
  const aside = document.createElement('aside')
  aside.dataset.warraqCopyNotice = 'true'
  aside.innerHTML = acknowledgmentHTML(notices)
  const urls = notices.map((n) => n.startsWith('Tanzil') ? 'https://tanzil.net/' : 'https://github.com/samt-qa/open-hadith-data')
  wrapper.append(aside)
  event.clipboardData.clearData()
  event.clipboardData.setData('text/html', wrapper.innerHTML)
  event.clipboardData.setData('text/plain', text.trimEnd() + '\n\n' + creditHeading + '\n' + notices.map((n, i) => n + '\n' + urls[i]).join('\n\n'))
  event.preventDefault()
  return true
}
export function copyFromEditor(view: EditorView, event: ClipboardEvent, cut = false) {
  const selection = view.state.selection
  if (selection.empty || (cut && !view.editable)) return false
  const slice = selection.content()
  const kinds: string[] = []
  slice.content.descendants((n) => {
    if ((n.type.name === 'quoteBox' || n.type.name === 'sourceQuote') && n.attrs.origin?.kind) kinds.push(n.attrs.origin.kind)
  })
  if (!kinds.length) return false
  const { dom, text } = view.serializeForClipboard(slice)
  // Keep ProseMirror's outer fragment and data-pm-slice attributes in the rich copy.
  const child = document.createDocumentFragment()
  while (dom.firstChild) child.append(dom.firstChild)
  if (!write(event, child, text, kinds)) return false
  if (cut) view.dispatch(view.state.tr.deleteSelection().scrollIntoView().setMeta('uiEvent', 'cut'))
  return true
}
export function stripCopiedNotice(html: string) {
  if (!html.includes('data-warraq-copy-notice')) return html
  const box = document.createElement('template')
  box.innerHTML = html
  box.content.querySelectorAll('[data-warraq-copy-notice]').forEach((el) => el.remove())
  return box.innerHTML
}
export function copyFromProof(event: ClipboardEvent, host: HTMLElement) {
  const active = document.activeElement
  if (active instanceof HTMLTextAreaElement && host.contains(active) && active.dataset.sourceCopy) {
    const text = active.value.slice(active.selectionStart, active.selectionEnd)
    if (text) {
      const snippet = document.createElement('p')
      snippet.dir = 'rtl'
      snippet.textContent = text
      write(event, snippet, text, [active.dataset.sourceCopy])
      return
    }
  }
  const sel = getSelection()
  if (!sel?.rangeCount || sel.isCollapsed || !host.contains(sel.anchorNode) || !host.contains(sel.focusNode)) return
  const range = sel.getRangeAt(0)
  const kinds = Array.from(host.querySelectorAll<HTMLElement>('[data-source-copy]'))
    .filter((el) => range.intersectsNode(el.querySelector('.quoted-text') || el))
    .flatMap((el) => el.dataset.sourceCopy!.split(/\s+/u))
  if (kinds.length) write(event, range.cloneContents(), sel.toString(), kinds)
}
