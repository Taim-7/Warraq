import type { ExtractedLine, ExtractedPage } from './document-import.ts'

type Measured = ExtractedLine & {geometry:NonNullable<ExtractedLine['geometry']>}
const hasGeometry = (line:ExtractedLine): line is Measured => !!line.geometry
const sortable = (a:Measured,b:Measured) => b.geometry.baseline-a.geometry.baseline
const separate = (lines:ExtractedLine[]) => lines.length ? [{...lines[0],boundary:true},...lines.slice(1)] : lines
type Layout = Pick<ExtractedPage,'lines'|'layout'>

/** Bounded inference: require two substantial parallel columns, a repeated
 * vertical overlap, an empty gutter, and the same dominant reading direction.
 * Never drop lines, and never infer text from the geometry. */
export function orderPdfPage(lines:ExtractedLine[], left:number, right:number, splitRows:boolean, rotation=0): Layout {
  const original: Layout = {lines,...(splitRows || (rotation%360!==0 && lines.length>3) ? {layout:'check' as const} : {})}
  if (rotation%360 !== 0 || lines.length < 6 || !Number.isFinite(right-left) || right-left < 140 ||
      !lines.every(hasGeometry)) return original
  const width = right-left
  const meaningful = lines.filter(l=>l.text.trim().length >= 7 && /\p{L}/u.test(l.text) &&
    l.geometry.right-l.geometry.left >= 5*l.geometry.height)
  if (meaningful.length < 6) return original
  let chosen: {point:number; dir:ExtractedLine['dir']; score:number} | undefined
  let uncertain = false
  const gutter = Math.max(9,width*.015)
  for (let i=0;i<=16;i++) {
    const point = left + width*(.30+i*.025)
    const a:Measured[] = [], b:Measured[] = []
    let crossing = 0
    for (const line of meaningful) {
      if (line.geometry.right <= point-gutter) a.push(line)
      else if (line.geometry.left >= point+gutter) b.push(line)
      else crossing++
    }
    if (a.length < 3 || b.length < 3 || crossing > Math.max(2,Math.min(a.length,b.length)*.25)) continue
    a.sort(sortable); b.sort(sortable)
    let j=0, overlap=0
    for (const line of a) {
      const y = line.geometry.baseline, slack = line.geometry.height*.8
      while (j < b.length && b[j].geometry.baseline > y+slack) j++
      if (j < b.length && Math.abs(b[j].geometry.baseline-y) <= slack) {overlap++;j++}
    }
    if (overlap < 3 || overlap < .5*Math.min(a.length,b.length)) continue
    const rtl = (rows:Measured[])=>rows.filter(row=>row.dir==='rtl').length/rows.length
    const p=rtl(a),q=rtl(b), dir = p>=.7 && q>=.7 ? 'rtl' : p<=.3 && q<=.3 ? 'ltr' : undefined
    if (!dir) {uncertain=true;continue}
    const score = overlap*10 - crossing*3 - Math.abs(point-(left+right)/2)/width
    if (!chosen || score>chosen.score) chosen={point,dir,score}
  }
  if (!chosen) return uncertain ? {...original,layout:'check'} : original
  const {point,dir}=chosen, ordered:ExtractedLine[]=[]
  const a:Measured[]=[], b:Measured[]=[]
  const bodyHeights=meaningful.filter(l=>l.geometry.right<=point || l.geometry.left>=point).map(l=>l.geometry.height).sort((a,b)=>a-b)
  const bodyHeight=bodyHeights[Math.floor(bodyHeights.length/2)] || 12
  const bodyFloor=meaningful.reduce((y,line)=>line.geometry.height>=bodyHeight*.90 ? Math.min(y,line.geometry.baseline) : y,Infinity)
  const flush = () => {
    ordered.push(...separate(dir==='rtl' ? b : a),...separate(dir==='rtl' ? a : b))
    a.length=b.length=0
  }
  for (const line of [...lines].sort(sortable)) {
    const { geometry:g }=line
    // A line sitting below the body in smaller type is kept after both
    // columns: it could be a footer, footnote, or another marginal item.
    if ((g.left < point && g.right > point) || (g.height < bodyHeight*.82 && g.baseline < bodyFloor-bodyHeight*.5)) {
      flush(); ordered.push({...line,boundary:true})
    } else if (g.right<=point) a.push(line)
    else b.push(line)
  }
  flush()
  return {lines:ordered,layout:'columns'}
}
