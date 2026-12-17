import type { JSONContent } from '@tiptap/core'
import { checkDataBlock } from './figures.ts'
import { checkPicture } from './project.ts'

export type Illustration = {
  id:string; kind:'picture'|'table'|'bars'; title:string; missingCaption?:boolean; missingAlt?:boolean
}
export type IllustrationHit = Illustration & { chapter:string; chapterTitle:string; volume:number }
export type IllustrationResults = { rows:IllustrationHit[]; more:boolean }

export function* illustrationsOf(doc:JSONContent): Generator<Illustration> {
  if (doc.type === 'picture') {
    const b = checkPicture(doc.attrs)
    yield {id:b.id,kind:'picture',title:b.caption || b.alt,missingCaption:!b.caption.trim(),missingAlt:!b.alt.trim()}
  } else if (doc.type === 'dataBlock') {
    const b = checkDataBlock(doc.attrs || {})
    yield {id:b.id,kind:b.mode,title:b.title}
  }
  for (const child of doc.content || []) yield* illustrationsOf(child)
}
