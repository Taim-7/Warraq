import { exactExcerpt, searchKey } from './sources.ts'

/** Find whole matching words but return only offsets into the unaltered source. */
export function quoteMatch(text: string, query: string, after = 0) {
  const key = searchKey(query)
  if (!key || query.length > 180 || text.length > 60_000) return
  const wanted = key.split(' ')
  const words = Array.from(text.matchAll(/[\p{L}\p{M}\p{N}\p{Join_Control}\u0640]+/gu), m =>
    ({ word:searchKey(m[0]), start:m.index, end:m.index + m[0].length })).filter(w => w.word)
  let first: { start:number; end:number } | undefined
  for (let i=0; i+wanted.length<=words.length; i++) {
    if (!wanted.every((word, j) => word === words[i+j].word)) continue
    const start = words[i].start, end = words[i+wanted.length-1].end
    if (!(start === 0 && end === text.length) && !exactExcerpt(text,start,end)) continue
    const match = {start,end}
    first ??= match
    if (start >= after) return match
  }
  return first
}
