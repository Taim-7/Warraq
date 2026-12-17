import { contextBridge, ipcRenderer } from 'electron'
import type { Desktop } from '../src/bridge.ts'

const api: Desktop = {
  startup: () => ipcRenderer.invoke('warraq:startup'),
  recoveryCopy: (id) => ipcRenderer.invoke('warraq:recovery-copy', id),
  shelf: () => ipcRenderer.invoke('warraq:shelf'),
  trashList: () => ipcRenderer.invoke('warraq:trash-list'),
  spellCheck: tokens => ipcRenderer.invoke('warraq:spell-check',tokens),
  spellSuggest: token => ipcRenderer.invoke('warraq:spell-suggest',token),
  deleteTrashedBook: (id, confirmation) => ipcRenderer.invoke('warraq:delete-trashed-book',id,confirmation),
  moveBook: (id, restore) => ipcRenderer.invoke('warraq:move-book', id, restore),
  translation: (id, chapter) => ipcRenderer.invoke('warraq:translation', id, chapter),
  translationModels: () => ipcRenderer.invoke('warraq:translation-ai-models'),
  translateLocal: (spec) => ipcRenderer.invoke('warraq:translation-ai-start',spec),
  cancelTranslation: () => ipcRenderer.invoke('warraq:translation-ai-cancel'),
  onTranslationProgress: (callback) => {
    const listener: Parameters<typeof ipcRenderer.on>[1] = (_event,state) => callback(state)
    ipcRenderer.on('warraq:translation-ai-progress',listener)
    return () => ipcRenderer.removeListener('warraq:translation-ai-progress',listener)
  },
  translationSegments: (...args) => ipcRenderer.invoke('warraq:translation-segments', ...args),
  saveTranslationSegment: (...args) => ipcRenderer.invoke('warraq:translation-segment-save', ...args),
  exportTranslationChapter: (...args) => ipcRenderer.invoke('warraq:translation-export', ...args),
  saveTranslation: (...args) => ipcRenderer.invoke('warraq:translation-save', ...args),
  open: (id) => ipcRenderer.invoke('warraq:open', id),
  read: (id, chapter) => ipcRenderer.invoke('warraq:read', id, chapter),
  searchManuscript: (id, query) => ipcRenderer.invoke('warraq:search-manuscript', id, query),
  cancelManuscriptSearch: () => ipcRenderer.invoke('warraq:cancel-manuscript-search'),
  illustrations: (id) => ipcRenderer.invoke('warraq:illustrations',id),
  cancelIllustrations: () => ipcRenderer.invoke('warraq:cancel-illustrations'),
  contents: (id) => ipcRenderer.invoke('warraq:contents', id),
  contextMenu: (kind, canCopy, canDelete, x, y, details) => ipcRenderer.invoke('warraq:context-menu', kind, canCopy, canDelete, x, y, details),
  copyTitle: (text) => ipcRenderer.invoke('warraq:copy-title', text),
  setMenuLanguage: (lang) => ipcRenderer.invoke('warraq:menu-language', lang),
  reloadInterface: () => ipcRenderer.invoke('warraq:reload-interface'),
  removeChapter: (id, chapter) => ipcRenderer.invoke('warraq:remove-chapter', id, chapter),
  deleted: (id) => ipcRenderer.invoke('warraq:deleted', id),
  undelete: (id, token) => ipcRenderer.invoke('warraq:undelete', id, token),
  surahs: () => ipcRenderer.invoke('warraq:surahs'),
  surah: (index) => ipcRenderer.invoke('warraq:surah', index),
  sourceSearch: (kind, q, book, skip, filter) => ipcRenderer.invoke('warraq:source-search', kind, q, book, skip, filter),
  sourceDetail: (kind, id) => ipcRenderer.invoke('warraq:source-detail', kind, id),
  shamelaSearch: (query) => ipcRenderer.invoke('warraq:shamela-search', query),
  searchQuran: (q, skip) => ipcRenderer.invoke('warraq:search-quran', q, skip),
  shamelaEdition: (token, q) => ipcRenderer.invoke('warraq:shamela-edition', token, q),
  shamelaLink: (url) => ipcRenderer.invoke('warraq:shamela-link', url),
  shamelaMore: () => ipcRenderer.invoke('warraq:shamela-more'),
  shamelaPage: (book, page, continuation) => ipcRenderer.invoke('warraq:shamela-page', book, page, continuation),
  shamelaQuote: (token, start, end) => ipcRenderer.invoke('warraq:shamela-quote', token, start, end),
  shamelaCancel: () => ipcRenderer.invoke('warraq:shamela-cancel'),
  addPersonal: (entry) => ipcRenderer.invoke('warraq:add-personal', entry),
  importPersonal: (attribution) => ipcRenderer.invoke('warraq:import-personal', attribution),
  localEditions: () => ipcRenderer.invoke('warraq:local-editions'),
  importLocalBook: (attribution) => ipcRenderer.invoke('warraq:import-local-book', attribution),
  importBookFolder: () => ipcRenderer.invoke('warraq:import-book-folder'),
  cancelBookFolder: () => ipcRenderer.invoke('warraq:cancel-book-folder'),
  removeLocalBook: (id) => ipcRenderer.invoke('warraq:remove-local-book', id),
  exportPersonal: () => ipcRenderer.invoke('warraq:export-personal'),
  sourceLink: (site) => ipcRenderer.invoke('warraq:source-link', site),
  save: (project, changes) => ipcRenderer.invoke('warraq:save', project, changes),
  clipboardAction: (action) => ipcRenderer.invoke('warraq:clipboard-action', action),
  sample: (kind) => ipcRenderer.invoke('warraq:sample', kind),
  image: () => ipcRenderer.invoke('warraq:choose-image'),
  imageData: (ref) => ipcRenderer.invoke('warraq:image-data', ref),
  backup: (id) => ipcRenderer.invoke('warraq:backup', id),
  restore: () => ipcRenderer.invoke('warraq:restore'),
  importDocument: () => ipcRenderer.invoke('warraq:import-document'),
  cancelDocumentImport: () => ipcRenderer.invoke('warraq:cancel-document-import'),
  onDocumentImportProgress: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, value: Parameters<typeof handler>[0]) => handler(value)
    ipcRenderer.on('warraq:document-import-progress', listener)
    return () => { ipcRenderer.removeListener('warraq:document-import-progress', listener) }
  },
  word: (id, scope, style) => ipcRenderer.invoke('warraq:word', id, scope, style),
  pdf: (id, scope, style, folios) => ipcRenderer.invoke('warraq:pdf', id, scope, style, folios),
  pdfVolumes: (id, style, folios) => ipcRenderer.invoke('warraq:pdf-volumes', id, style, folios),
  pageProof: (id, scope, style, folios) => ipcRenderer.invoke('warraq:page-proof', id, scope, style, folios),
  saveProofRange: (id,scope,style,folios,range,count) => ipcRenderer.invoke('warraq:save-proof-range',id,scope,style,folios,range,count),
  onVolumeProgress: (handler) => ipcRenderer.on('warraq:volume-progress', (_e, index, count) => handler(index, count)),
  print: (id, scope, style) => ipcRenderer.invoke('warraq:print', id, scope, style),
  onMenu: (fn) => {
    ipcRenderer.on('warraq:menu', (_event, action) => fn(action))
  },
  onClose: (fn) => {
    ipcRenderer.on('warraq:close', () => fn())
  },
  closeReady: (ok) => ipcRenderer.invoke('warraq:close-ready', ok),
}
contextBridge.exposeInMainWorld('warraq', api)
