import type { CitationStyle } from './citation-format.ts'
const key = 'warraq-hadith-citation'
const pdfFolios = 'warraq-pdf-contents-folios'
export const numberedContentsPreference = () => localStorage.getItem(pdfFolios) !== 'no'
export const setNumberedContentsPreference = (on: boolean) => localStorage.setItem(pdfFolios, on ? 'yes' : 'no')
export function citationPreference(): CitationStyle {
  const s = localStorage.getItem(key)
  return s === 'brief' || s === 'page' ? s : 'standard'
}
export function setCitationPreference(style: unknown) {
  if (style !== 'standard' && style !== 'brief' && style !== 'page') return false
  const changed = style !== citationPreference()
  localStorage.setItem(key, style)
  return changed
}
