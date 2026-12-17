export type Theme = 'system' | 'light' | 'dark'

const themeKey = 'warraq-appearance'
const zoomKey = 'warraq-draft-zoom'
const wheelKey = 'warraq-draft-wheel-zoom'
const system = window.matchMedia('(prefers-color-scheme: dark)')
export const minimumZoom = 35
export const maximumZoom = 160

export function appearance(): Theme {
  const value = localStorage.getItem(themeKey)
  return value === 'light' || value === 'dark' ? value : 'system'
}
function applyAppearance() {
  const theme = appearance()
  document.documentElement.dataset.theme = theme === 'dark' || (theme === 'system' && system.matches) ? 'dark' : 'light'
}
export function startAppearance() {
  applyAppearance()
  system.addEventListener('change', applyAppearance)
}
export function saveAppearance(value: FormDataEntryValue | null, wheel: boolean) {
  localStorage.setItem(themeKey, value === 'light' || value === 'dark' ? value : 'system')
  localStorage.setItem(wheelKey, wheel ? '1' : '0')
  applyAppearance()
}
export const wheelZoom = () => localStorage.getItem(wheelKey) !== '0'
export const clampDraftZoom = (value: number) => Math.max(minimumZoom, Math.min(maximumZoom, Math.round(value)))
export function draftZoom() {
  const value = Number(localStorage.getItem(zoomKey))
  return value > 0 && Number.isFinite(value) ? clampDraftZoom(value) : 100
}
export function saveDraftZoom(value: number) { localStorage.setItem(zoomKey, String(value)) }
