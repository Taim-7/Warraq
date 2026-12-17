export type Locale = 'ar' | 'en'
const key = 'warraq-interface-language'
export function getLocale(): Locale {
  try { return localStorage.getItem(key) === 'en' ? 'en' : 'ar' }
  catch { return 'ar' }
}
export const isEnglish = () => getLocale() === 'en'
export const t = (ar: string, en: string) => isEnglish() ? en : ar
export function setLocale(value: Locale) { localStorage.setItem(key, value === 'en' ? 'en' : 'ar') }
