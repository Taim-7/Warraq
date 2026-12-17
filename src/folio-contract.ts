/** Publication-only metadata. Never store a proof page number in the manuscript. */
export type FolioStatus = 'verified' | 'not-requested' | 'unverified'
export type ProofPdf = { data: Uint8Array; folios: FolioStatus; hasContents: boolean; hasSourceAcknowledgements?: boolean }
export type PdfBatch = { folder: string; files: number; unverified: number[] }
export const folioLimits = { anchors: 6_000, bytes: 64 * 1024 * 1024, pages: 12_000, deadline: 45_000 }
export const isFolioAnchor = (id: unknown): id is string =>
  typeof id === 'string' && /^(?:chapter-b[a-z0-9]{8,45}|volume-[1-9][0-9]{0,2}|b[a-z0-9]{8,45}-h[0-9]{1,6})$/u.test(id)
export const isTypedProofAnchor = (id:unknown):id is string =>
  typeof id==='string' && /^(?:call|note)-b[a-z0-9]{8,45}-n[1-9][0-9]{0,5}$/u.test(id)
export type PdfRangeSave = { filename:string; pages:number; acknowledgementPages:number }
