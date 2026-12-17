import { volumes, type Project, type Volume } from './project.ts'
export type Order = Pick<Project,'chapters'|'starts'>
export type ChapterSide = 'before'|'after'
export type VolumeEdge = 'start'|'end'
export type OrderMove =
  | {type:'relative'; id:string; target:string; side:ChapterSide}
  | {type:'chapter-to-volume'; id:string; target:string; edge:VolumeEdge}
  | {type:'volume'; id:string; target:string; side:ChapterSide}

// The introduction remains at the front of the book. Identify a volume by its
// first actual chapter, so moving volume 1 doesn't drag that introduction along.
export const volumeKey = (group:Volume) => (group.chapters.find(c=>c.kind==='chapter')||group.chapters[0]).id
const owns = (group:Volume,id:string) => group.chapters.some(c=>c.id===id)
const sideValid = (side:unknown) => side==='before'||side==='after'

function changedOrder(p:Order,groups:Volume[]):Order|undefined {
  const starts=groups.slice(1).map(g=>g.chapters[0].id), chapters=groups.flatMap(g=>g.chapters)
  if (chapters.every((c,i)=>c.id===p.chapters[i].id)&&starts.every((start,i)=>start===p.starts[i])) return
  return {chapters,starts}
}

export function chapterMovement(p:Order,move:OrderMove):Order|undefined {
  const groups=volumes(p)
  if (move.type==='volume') {
    if (!sideValid(move.side)||move.id===move.target) return
    const from=groups.findIndex(g=>volumeKey(g)===move.id), to=groups.findIndex(g=>volumeKey(g)===move.target)
    if (from<0||to<0) return
    const front=groups[0].chapters[0].kind==='intro'?groups[0].chapters[0]:undefined
    const frontOnly=!!front&&groups[0].chapters.length===1
    // A standalone introduction is front matter, never an empty moved volume.
    if (frontOnly&&(from===0||(to===0&&move.side==='before'))) return
    if (front&&!frontOnly) groups[0].chapters.shift()
    const [entry]=groups.splice(from,1)
    const at=to-Number(from<to)+Number(move.side==='after')
    groups.splice(at,0,entry)
    if (front&&!frontOnly) groups[0].chapters.unshift(front)
    return changedOrder(p,groups)
  }
  const source=groups.find(group=>owns(group,move.id))
  const dest=move.type==='relative'?groups.find(group=>owns(group,move.target)):groups.find(group=>volumeKey(group)===move.target)
  if (!source||!dest||(source!==dest&&source.chapters.length===1)) return
  if (move.type==='relative'&&(move.id===move.target||!sideValid(move.side))) return
  if (move.type==='chapter-to-volume'&&move.edge!=='start'&&move.edge!=='end') return
  const index=source.chapters.findIndex(c=>c.id===move.id)
  if (source.chapters[index].kind==='intro') return
  const [chapter]=source.chapters.splice(index,1)
  const offset=move.type==='relative'?dest.chapters.findIndex(c=>c.id===move.target)+Number(move.side==='after')
    : move.edge==='end'?dest.chapters.length:0
  const at=Math.max(offset,Number(dest.chapters[0]?.kind==='intro'))
  dest.chapters.splice(at,0,chapter)
  return changedOrder(p,groups)
}

export function moveChapter(p:Order,id:string,target:string,side:ChapterSide) {
  return chapterMovement(p,{type:'relative',id,target,side})
}
export function adjacentChapter(p:Order,id:string,dir:-1|1) {
  const i=p.chapters.findIndex(c=>c.id===id)
  if (i<0) return
  const other=p.chapters[i+dir]
  if (other&&moveChapter(p,id,other.id,dir<0?'before':'after')) return other.id
}
export function adjacentVolume(p:Order,id:string,dir:-1|1) {
  const keys=volumes(p).map(volumeKey), i=keys.indexOf(id), target=keys[i+dir]
  if (i>=0&&target&&chapterMovement(p,{type:'volume',id,target,side:dir<0?'before':'after'})) return target
}
export function orderIds(p:Order) { return p.chapters.map(c=>c.id) }
export type ChapterOrderUndo = { book:string; before:string[]; beforeStarts:string[]; after:string[]; afterStarts:string[]; focus:string; focusKind?:'chapter'|'volume' }
export function undoChapterOrder(p:Pick<Project,'id'|'chapters'|'starts'>,saved:ChapterOrderUndo|undefined):Order|undefined {
  if (!saved||p.id!==saved.book||p.chapters.length!==saved.after.length||
      p.starts.length!==saved.afterStarts.length||p.starts.some((id,i)=>id!==saved.afterStarts[i])||
      p.chapters.some((c,i)=>c.id!==saved.after[i])) return
  const now=new Map(p.chapters.map(c=>[c.id,c] as const))
  return {chapters:saved.before.map(id=>now.get(id)!),starts:[...saved.beforeStarts]}
}
