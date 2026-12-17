import type { JSONContent } from '@tiptap/core'

export const seriesLabels = {
  translator: { prefix: 'T', ar: 'ملاحظات المترجم', en: 'Translator’s notes' },
  explanation: { prefix: 'E', ar: 'إيضاحات', en: 'Explanations' },
  reference: { prefix: 'R', ar: 'مراجع', en: 'References' },
} as const
export type NoteSeries = keyof typeof seriesLabels
export type NoteHeadings = Partial<Record<NoteSeries,string>>
export const noteHeadingLimit=72
export function cleanNoteHeading(value:unknown):string|undefined {
  if (typeof value!=='string'||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value)) return
  const text=value.normalize('NFC').trim().replace(/ +/gu,' ')
  return text&&text.length<=noteHeadingLimit?text:undefined
}
export function noteHeading(series:NoteSeries, headings?:NoteHeadings, english=false) {
  return headings?.[series]||seriesLabels[series][english?'en':'ar']
}
export const seriesWordStyle = (series:NoteSeries) => 'WarraqFootnoteSeriesHeading'+seriesLabels[series].prefix
export type SeriesMarker = { series?: NoteSeries; label: string; bare: string }

export function noteSeriesOf(value: unknown): NoteSeries | undefined {
  return typeof value === 'string' && Object.hasOwn(seriesLabels, value) ? value as NoteSeries : undefined
}

export function noteMark(note: { series?: unknown }, ordinal: number, typedOrdinal: number): SeriesMarker {
  const series = noteSeriesOf(note.series)
  const bare = series ? seriesLabels[series].prefix + typedOrdinal : String(ordinal)
  const printed = series ? bare : bare.replace(/[0-9]/g, c => '٠١٢٣٤٥٦٧٨٩'[Number(c)])
  return { ...(series ? {series} : {}), label: '[' + printed + ']', bare }
}

export function createNoteNumberer() {
  const counts = { translator: 0, explanation: 0, reference: 0 }
  let ordinary = 0
  return (note: { series?: unknown }): SeriesMarker => {
    const series = noteSeriesOf(note.series)
    return noteMark(note, series ? ordinary : ++ordinary, series ? ++counts[series] : 0)
  }
}

export function chapterNoteMarkers(notes: ReadonlyArray<{ series?: unknown }>): SeriesMarker[] {
  return notes.map(createNoteNumberer())
}

export function hasTypedNotes(doc: JSONContent): boolean {
  return doc.type === 'footnote' && !!noteSeriesOf(doc.attrs?.series) || !!doc.content?.some(hasTypedNotes)
}
