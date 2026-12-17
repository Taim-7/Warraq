export type TranslationDraft = {
  version: 1
  sourceRevision: string
  status: 'draft' | 'reviewed'
  text: string
}
export type TranslationPage = {
  parts: { text: string; sourceKind?: string; runs?: { text: string; sourceKind?: string }[] }[]
  clipped: boolean
  sourceRevision: string
  draft?: TranslationDraft
}

export type SegmentDraft = { text: string; reviewed: boolean; source: string; sourceKinds?: string[]; generatedBy?: string }
export type SegmentPage = TranslationPage & {
  keys: string[]
  segments: Record<string, SegmentDraft>
}
