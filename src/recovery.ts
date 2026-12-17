import type { ChapterIndex, Project, Section } from './project.ts'
import { safeId } from './book.ts'

export type RemovedChapter = {
  id: string
  title: string
  kind: ChapterIndex['kind']
  after?: string
  removedAt: number
}
export type ChapterRecovery = RemovedChapter & { section: Section }

export function chapterRemoval(p: Project, chapterId: string) {
  const at = p.chapters.findIndex((c) => c.id === chapterId)
  if (at < 0 || p.chapters.length <= 1 || !safeId(chapterId)) throw new Error('Cannot remove this chapter.')
  const copy = structuredClone(p)
  const [chapter] = copy.chapters.splice(at, 1)
  const next = p.chapters[at + 1]?.id
  if (copy.active === chapterId) copy.active = copy.chapters[Math.min(at, copy.chapters.length - 1)].id
  const isStart = copy.starts.includes(chapterId)
  copy.starts = copy.starts.filter((id) => id !== chapterId)
  if (isStart && next && !copy.starts.includes(next) && next !== copy.chapters[0].id) copy.starts.push(next)
  // A new first chapter cannot also be a boundary.
  copy.starts = copy.starts.filter((id) => id !== copy.chapters[0].id)
  return { copy, chapter, after: p.chapters[at - 1]?.id }
}
