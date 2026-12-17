import { asciiDigits } from './sources.ts'

export type PageSpan = { first: number; last: number }
export class PageRangeError extends Error {}
/** Explicit 1-based physical sheet ranges, not printed footer numbers. */
export function pageSpans(value: unknown, total: number): PageSpan[] {
  if (typeof value !== 'string' || !value.trim() || value.length > 200 || !Number.isInteger(total) || total < 1)
    throw new PageRangeError('Enter the physical page numbers to keep.')
  const spans = asciiDigits(value).trim().split(/[,،]/u).map(part => {
    const match = /^\s*([0-9]{1,5})(?:\s*[-–—]\s*([0-9]{1,5}))?\s*$/u.exec(part)
    if (!match) throw new PageRangeError('Use page numbers or a range such as 17–19.')
    const first = Number(match[1]), last = Number(match[2] ?? match[1])
    if (first < 1 || last < first || last > total)
      throw new PageRangeError('The range is outside this proof.')
    return { first, last }
  })
  if (spans.length > 25) throw new PageRangeError('Use no more than 25 separate ranges.')
  return unionSpans(spans)
}
export function unionSpans(spans: PageSpan[]) {
  const merged: PageSpan[] = []
  for (const span of [...spans].sort((a,b)=>a.first-b.first || a.last-b.last)) {
    const prior = merged.at(-1)
    if (prior && span.first <= prior.last+1) prior.last=Math.max(prior.last,span.last)
    else merged.push({...span})
  }
  return merged
}
export const rangeText = (spans: PageSpan[]) => spans.map(s=>s.first === s.last ? s.first : s.first + '-' + s.last).join(', ')
export const rangeLength = (spans:PageSpan[]) => spans.reduce((sum,{first,last})=>sum+last-first+1,0)
