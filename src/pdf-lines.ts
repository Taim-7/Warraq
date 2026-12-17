import type { ExtractedPage } from './document-import.ts'

export type PdfFragment = { str:string; dir:string; width:number; height:number; transform:number[]; hasEOL:boolean }
type Run = { text:string; x:number; y:number; height:number; width:number; index:number }
const rtlLetter = /(?=[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Nko}])\p{L}/u
const ltrLetter = /\p{L}/u
const firstLetter = (text: string) => text.match(ltrLetter)?.[0]
const grouped = /^(?:\s*[\[\](]\s*)?[0-9٠-٩۰-۹]+(?:\s*[\[\])])?\s*$/
const mirroredNote = /^(\s*)\](\s*)([0-9٠-٩۰-۹]{1,8})(\s*)\[(\s*)$/

function positionedChunk(group: Run[], chunks: Run[][], at: number) {
  const text = group.map((r) => r.text).join('')
  const match = text.match(mirroredNote)
  if (!match) return text
  // An RTL PDF may expose the visual glyphs ]123[ instead of the logical
  // bracket pair. Reconstruct only a complete raised numeric marker, not a
  // literal mirrored pair typed in ordinary prose. Do not reverse its digits.
  const strokes = group.filter((r) => r.text.trim())
  if (!strokes.every((r) => Number.isFinite(r.y) && Number.isFinite(r.height))) return text
  const low = Math.min(...strokes.map(r => r.y)), high = Math.max(...strokes.map(r => r.y))
  const largest = Math.max(...strokes.map(r => r.height))
  function nearby(step: -1 | 1) {
    for (let distance = 1; distance <= 4; distance++) {
      const chunk = chunks[at + step * distance]
      if (!chunk) break
      for (let i = step === 1 ? 0 : chunk.length - 1; i >= 0 && i < chunk.length; i += step)
        if (rtlLetter.test(chunk[i].text)) return chunk[i]
    }
  }
  const elevated = [nearby(-1), nearby(1)].some((body) => {
    if (!body || !Number.isFinite(body.y) || !Number.isFinite(body.height) || body.height <= 0) return false
    const smaller = largest <= body.height * .94
    return high - low <= Math.max(1.5, body.height * .16) &&
      low - body.y >= Math.max(.6, body.height * (smaller ? .10 : .17)) && high - body.y <= body.height * .65
  })
  return elevated ? match[1] + '[' + match[2] + match[3] + match[4] + ']' + match[5] : text
}
// Some PDF fonts expose contextual glyph forms instead of ordinary letters.
const editableArabic = (text: string) => text.replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]/gu, glyph => {
  const letters = glyph.normalize('NFKC')
  return /^[\p{Script=Arabic}\p{M}]+$/u.test(letters) ? letters : glyph
})
const wordOrder = (runs: Run[]) => {
  // PDF stores paint order. Reconstruct simple right-to-left runs from their x
  // positions, but keep an embedded English phrase or number in its own order.
  // Do not apply this to left-to-right body lines or guess at column order.
  const spatial = [...runs].sort((a,b) => a.x - b.x || a.index-b.index)
  const chunks: Run[][] = []
  let current: Run[] = [], mode: 'latin' | 'numeric' | undefined
  const finish = () => { if (current.length) chunks.push(current); current = []; mode = undefined }
  for (let i = 0; i < spatial.length; i++) {
    const run = spatial[i], first = firstLetter(run.text)
    if (!first && /^[\s.:،؛!؟?]+$/.test(run.text) && mode &&
      i + 1 < spatial.length && (mode === 'latin' ? !!firstLetter(spatial[i+1].text) && !rtlLetter.test(firstLetter(spatial[i+1].text)!) : grouped.test(spatial[i+1].text))) {
      current.push(run); continue
    }
    const kind = first && !rtlLetter.test(first) ? 'latin' : grouped.test(run.text) || /^[\s\[\(\)\]]+$/.test(run.text) && run.text.trim() ? 'numeric' : undefined
    if (!kind) { finish(); chunks.push([run]); continue }
    if (kind !== mode) finish()
    mode = kind
    current.push(run)
  }
  finish()
  return chunks.map((group, at) => positionedChunk(group, chunks, at)).reverse().join('')
}

export class PdfLineCollector {
  private runs: Run[] = []
  private baseline?: number
  private fontHeight = 0
  private explicitBreak = false
  private chars = 0
  splitRows = false
  readonly lines: ExtractedPage['lines'] = []
  push(part: PdfFragment) {
    if (!part.str) { if (part.hasEOL) this.explicitBreak = true; return }
    const x = part.transform[4], y = part.transform[5]
    const height = Math.max(Math.abs(part.height),Math.abs(part.transform[3]))
    const near = this.baseline !== undefined && Number.isFinite(y) &&
      Math.abs(this.baseline-y) <= Math.max(1.5,.46 * Math.max(this.fontHeight,height))
    if (!near && this.runs.length &&
      (this.explicitBreak || this.baseline === undefined || !Number.isFinite(y) || Math.abs(this.baseline-y) > 10)) this.finish()
    if (!this.runs.length) this.baseline = y
    this.fontHeight = Math.max(this.fontHeight,height)
    this.chars += part.str.length
    if (this.chars > 150000) throw new Error('A PDF line is too long to import as editable text.')
    this.runs.push({text:part.str,x,y,height,width:part.width,index:this.runs.length})
    this.explicitBreak = part.hasEOL
  }
  finish() {
    if (this.runs.length) {
      const spatial = [...this.runs].sort((a,b) => a.x-b.x || a.index-b.index)
      const groups: Run[][] = [[]]
      const gap = Math.max(28,this.fontHeight * 2.9)
      let edge = -Infinity
      const ends:number[] = []
      for (const item of spatial) {
        if (!item.text.trim() || !Number.isFinite(item.x + item.width)) continue
        const active = groups.at(-1)!
        if (active.length && item.x-edge > gap) {
          ends.push(edge)
          groups.push([])
          if (groups.length > 8) break
        }
        groups.at(-1)!.push(item)
        edge = Math.max(edge,item.x + Math.max(item.width,0))
      }
      // Split only between actual textual runs. Reattach all whitespace to
      // the nearest group; never discard a non-spatial text or guess its side.
      if (groups.length > 1) this.splitRows = true
      if (groups.length > 1 && groups.length <= 8 && this.runs.every(r => Number.isFinite(r.x+r.width))) {
        const cuts = groups.slice(1).map((next,i) => (next[0].x + ends[i])/2)
        const byIndex: Run[][] = groups.map(()=>[])
        for (const run of this.runs) {
          const i = cuts.findIndex(x=>run.x<x)
          byIndex[i < 0 ? byIndex.length-1 : i].push(run)
        }
        byIndex.sort((a,b)=>a[0].index-b[0].index)
        for (const group of byIndex) this.emit(group)
      } else this.emit(this.runs)
    }
    this.runs = []; this.baseline = undefined; this.fontHeight = 0; this.chars = 0; this.explicitBreak = false
  }
  private emit(runs: Run[]) {
    const text = runs.map(x => x.text).join('')
    let ar = 0, en = 0
    for (const c of text) { if (rtlLetter.test(c)) ar++; else if (ltrLetter.test(c)) en++ }
    const dir = ar > en ? 'rtl' : 'ltr'
    const result = editableArabic(dir === 'rtl' && runs.every((r) => Number.isFinite(r.x)) ? wordOrder(runs) : text)
    if (result.trim()) {
      const measured = runs.filter(r => r.text.trim())
      const canMeasure = measured.length && this.baseline !== undefined &&
        Number.isFinite(this.baseline) && this.fontHeight > 0 &&
        measured.every(r => Number.isFinite(r.x+r.y+r.width+r.height) && r.width >= 0 && r.height > 0)
      const geometry = canMeasure ? {
        left: measured.reduce((edge,r) => Math.min(edge,r.x), Infinity),
        right: measured.reduce((edge,r) => Math.max(edge,r.x+r.width), -Infinity),
        baseline: measured.reduce((y,r)=>Math.min(y,r.y),Infinity),
        height: measured.reduce((h,r)=>Math.max(h,r.height),0),
      } : undefined
      this.lines.push(geometry ? {text:result,dir,geometry} : {text:result,dir})
    }
  }
}
