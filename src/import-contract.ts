export const importLimits = {
  docxBytes: 128 * 1024 * 1024,
  pdfBytes: 96 * 1024 * 1024,
  pdfPages: 1_200,
  pdfFragments: 600_000,
  pdfCharacters: 8_000_000,
  wordPartBytes: 28 * 1024 * 1024,
  wordExpandedBytes: 38 * 1024 * 1024,
  wordElements: 600_000,
  draftCharacters: 9_000_000,
  draftBlocks: 85_000,
} as const
export type ImportStage = 'reading' | 'word-text' | 'pdf-pages' | 'saving'
export type ImportProgress = { stage: ImportStage; done?: number; total?: number }
export type PdfReviewIssue = 'pdf-columns'|'pdf-layout-check'|'pdf-glyph-check'|'pdf-bidi-check'|'pdf-empty-pages'|'pdf-arabic-marks-check'
export type ImportWarning = 'tables' | 'pictures' | 'fields' | 'revisions' | 'endnotes-to-footnotes' | 'custom-note-mark' | 'unsupported-notes' | 'list-format' | 'list-labels-as-text' | 'page-breaks' | 'pdf-text-only' | 'word-chapter-split' | PdfReviewIssue
export type PdfReviewPage = { number:number; issues:PdfReviewIssue[]; chapter?:string; heading?:string }
