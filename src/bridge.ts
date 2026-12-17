import type { QuranMatches } from './quran-search.ts'
import type { ShamelaPage, ShamelaQuery, ShamelaQuote, ShamelaResults } from './shamela-contract.ts'
import type { LocalEdition, FolderImport } from './local-books.ts'
import type { Project, Raster, Section } from './project.ts'
import type { IllustrationResults } from './illustrations.ts'
import type { ChapterContents } from './contents.ts'
import type { RemovedChapter } from './recovery.ts'
import type { SourceResults, SourceKind, SourceFilter, Surah, SurahText, QuoteHit } from './sources.ts'
import type { OutputScope } from './proof.ts'
import type { FolioStatus, PdfBatch, ProofPdf, PdfRangeSave } from './folio-contract.ts'
import type { CitationStyle } from './citation-format.ts'
import type { TranslationModels, TranslationProgress, TranslationRequest, TranslationRun } from './local-translation.ts'
import type { SegmentDraft, SegmentPage, TranslationDraft, TranslationPage } from './translation-draft.ts'
import type { ManuscriptResults } from './manuscript-search.ts'
import type { SpellToken } from './spelling.ts'
export type ContextKind = 'volume' | 'chapter' | 'heading' | 'box' | 'picture' | 'figure' | 'note' | 'editor-text' | 'text' | 'read' | 'reader'
export type ContextDetails = { expanded?: boolean; moveUp?: boolean; moveDown?: boolean; paragraph?: boolean; moveTo?: boolean }
export type ContextCommand =
  | 'open' | 'delete' | 'contents' | 'rename' | 'preview' | 'properties' | 'copy-title' | 'copy-block'
  | 'move-to' | 'heading-2' | 'heading-3' | 'heading-4' | 'subtitle' | 'pull-quote' | 'subheading' | 'new-note' | 'note-T' | 'note-E' | 'note-R' | 'find' | 'fold' | 'move-up' | 'move-down' | 'page-proof'
  | 'bold' | 'italic' | 'underline' | 'rtl' | 'ltr' | 'bullet' | 'numbered'
  | 'insert-quran' | 'sunnah' | 'sources' | 'insert-quote' | 'page-break' | 'first-line-indent'
import type { ImportProgress, ImportWarning, PdfReviewPage } from './import-contract.ts'

export type Opened = { project: Project; section: Section; recovered: boolean }
export type ShelfEntry = Pick<Project, 'id' | 'title' | 'author' | 'updated' | 'chapters'> & {
  damaged?: boolean
}

export interface Desktop {
  startup(): Promise<{ book?: Opened; problem?: boolean }>
  recoveryCopy(id: string): Promise<Opened>
  shelf(): Promise<ShelfEntry[]>
  trashList(): Promise<ShelfEntry[]>
  spellCheck(tokens: SpellToken[]): Promise<boolean[]>
  spellSuggest(token: SpellToken): Promise<string[]>
  moveBook(id: string, restore: boolean): Promise<void>
  deleteTrashedBook(id: string, confirmation: string): Promise<void>
  translation(id: string, chapter: string): Promise<TranslationPage>
  translationModels(): Promise<TranslationModels>
  translateLocal(spec:TranslationRequest): Promise<TranslationRun>
  cancelTranslation(): Promise<boolean>
  onTranslationProgress(listener:(state:TranslationProgress)=>void): () => void
  translationSegments(id: string, chapter: string): Promise<SegmentPage>
  saveTranslationSegment(id: string, chapter: string, key: string, text: string, revision: string, reviewed: boolean): Promise<Record<string, SegmentDraft>>
  exportTranslationChapter(id: string, chapter: string): Promise<boolean>
  saveTranslation(id: string, chapter: string, text: string, revision: string, reviewed: boolean): Promise<TranslationDraft>
  open(id: string): Promise<Opened>
  read(id: string, chapter: string): Promise<Section>
  searchManuscript(id: string, query: string): Promise<ManuscriptResults | undefined>
  cancelManuscriptSearch(): Promise<void>
  illustrations(id:string): Promise<IllustrationResults|undefined>
  cancelIllustrations(): Promise<void>
  contents(id: string): Promise<ChapterContents[]>
  contextMenu(kind: ContextKind, canCopy: boolean, canDelete: boolean, x: number, y: number, details?: ContextDetails): Promise<ContextCommand | undefined>
  copyTitle(text: string): Promise<void>
  setMenuLanguage(lang: 'ar' | 'en'): Promise<void>
  reloadInterface(): Promise<void>
  removeChapter(id: string, chapter: string): Promise<Opened>
  deleted(id: string): Promise<RemovedChapter[]>
  undelete(id: string, token: string): Promise<Opened>
  surahs(): Promise<Surah[]>
  surah(index: number): Promise<SurahText>
  searchQuran(query: string, skip?: number): Promise<QuranMatches>
  sourceSearch(
    kind: SourceKind,
    q: string,
    book?: string,
    skip?: number,
    filter?: SourceFilter,
  ): Promise<SourceResults>
  sourceDetail(kind: SourceKind, id: string): Promise<QuoteHit | undefined>
  shamelaSearch(query: ShamelaQuery): Promise<ShamelaResults>
  shamelaMore(): Promise<ShamelaResults>
  shamelaEdition(token: string, phrase: string): Promise<ShamelaResults>
  shamelaLink(url: string): Promise<ShamelaPage>
  shamelaPage(bookId: number, pageId: number, continuation?: string): Promise<ShamelaPage>
  shamelaQuote(token: string, start: number, end: number): Promise<ShamelaQuote>
  shamelaCancel(): Promise<void>
  addPersonal(entry: unknown): Promise<string>
  importPersonal(textAttribution?: unknown): Promise<number | undefined>
  localEditions(): Promise<LocalEdition[]>
  importLocalBook(attribution: unknown): Promise<{ id: string; count: number; added: boolean } | undefined>
  importBookFolder(): Promise<FolderImport | undefined>
  cancelBookFolder(): Promise<void>
  removeLocalBook(id: string): Promise<boolean>
  exportPersonal(): Promise<boolean>
  sourceLink(
    site: 'tanzil' | 'samt' | 'shamela-bukhari' | 'shamela-muslim' | 'shamela-nasai' | 'shamela-abudawud' | 'shamela-ibnmajah' | 'shamela-adabmufrad' | 'shamela-ibnjarud' | 'shamela-ahmad' | 'shamela-darimi' | 'shamela-tirmidhi' | 'shamela-malik' | 'shamela' | 'din-quran' | 'din-sunna' | 'dorar',
  ): Promise<void>
  save(project: Project, changes: Section[]): Promise<Project>
  clipboardAction(action: 'copy' | 'cut' | 'paste'): Promise<void>
  sample(kind: 'manuscript' | 'performance'): Promise<Opened>
  image(): Promise<Raster | undefined>
  imageData(ref: Raster): Promise<string>
  backup(id: string): Promise<boolean>
  restore(): Promise<Opened | undefined>
  cancelDocumentImport(): Promise<boolean>
  onDocumentImportProgress(handler: (state: ImportProgress) => void): () => void
  importDocument(): Promise<{opened:Opened; warnings:ImportWarning[]; pages?:number; review?:PdfReviewPage[]} | undefined>
  word(id: string, scope?: OutputScope, style?: CitationStyle): Promise<boolean>
  pdf(id: string, scope?: OutputScope, style?: CitationStyle, folios?: boolean): Promise<FolioStatus | undefined>
  pdfVolumes(id: string, style?: CitationStyle, folios?: boolean): Promise<PdfBatch | undefined>
  pageProof(id: string, scope: OutputScope, style?: CitationStyle, folios?: boolean): Promise<ProofPdf>
  saveProofRange(id:string,scope:OutputScope,style:CitationStyle,folios:boolean,range:string,count:number):Promise<PdfRangeSave|undefined>
  onVolumeProgress(handler: (index: number, count: number) => void): void
  print(id: string, scope?: OutputScope, style?: CitationStyle): Promise<boolean>
  onMenu(handler: (action: string) => void): void
  onClose(handler: () => void): void
  closeReady(saved: boolean): Promise<void>
}
declare global {
  interface Window {
    warraq: Desktop
  }
}
