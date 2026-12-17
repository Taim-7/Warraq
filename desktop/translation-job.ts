import { safeId } from '../src/book.ts'
import type { Shelf } from '../src/disk.ts'
import { eligibleArabic, localModelName, translationLimits, type TranslationModels, type TranslationProgress,
  type TranslationRequest, type TranslationRun } from '../src/local-translation.ts'
import { openLocalTranslator, TranslationError, translationModels } from './ollama-translation.ts'

const issue = (error: unknown, otherwise:'offline'|'stale'='offline') => error instanceof TranslationError ? error.issue : otherwise
const keyPattern = /^[a-f0-9]{64}-[1-9][0-9]{0,5}$/u
export class TranslationJobs {
  private active?: AbortController
  constructor(private shelf:Shelf) {}
  async models():Promise<TranslationModels> {
    try { return await translationModels(AbortSignal.timeout(12_000)) }
    catch(e) { return {models:[],issue:issue(e)} }
  }
  cancel() { this.active?.abort(); return !!this.active }
  async run(spec:TranslationRequest, progress:(state:TranslationProgress)=>void):Promise<TranslationRun> {
    let done=0, total=0, remaining=0
    if (this.active) return {state:'error',issue:'busy',done,total,remaining}
    if (!spec || spec.consent !== true || !safeId(spec.id) || !safeId(spec.chapter) ||
        typeof spec.revision !== 'string' || !/^[a-f0-9]{64}$/u.test(spec.revision) || !localModelName(spec.model) ||
        (spec.terms !== undefined && (typeof spec.terms !== 'string' || spec.terms.length > translationLimits.terms ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(spec.terms))) ||
        (spec.key !== undefined && (typeof spec.key !== 'string' || !keyPattern.test(spec.key))))
      return {state:'error',issue:'invalid',done,total,remaining}
    const controller = this.active = new AbortController()
    const time = AbortSignal.timeout(720_000)
    const signal = AbortSignal.any([controller.signal,time])
    try {
      const chapter = await this.shelf.locked(()=>this.shelf.translationSegments(spec.id,spec.chapter))
      if (chapter.sourceRevision !== spec.revision) throw new TranslationError('stale')
      const available = chapter.keys.flatMap((key,i)=> key && !chapter.segments[key] && eligibleArabic(chapter.parts[i].text) &&
        (!spec.key || key === spec.key) ? [{key,text:chapter.parts[i].text}] : [])
      const selected: typeof available = []
      let chars = 0
      for (const entry of available) {
        if (selected.length >= translationLimits.batch || chars + entry.text.length > translationLimits.batchChars) break
        selected.push(entry)
        chars += entry.text.length
      }
      total=selected.length; remaining=available.length
      progress({done,total})
      if (!total) return {state:'ok',done,total,remaining}
      const translate = await openLocalTranslator(spec.model,signal,spec.terms?.trim())
      for (const entry of selected) {
        signal.throwIfAborted()
        const draft = await translate(entry.text)
        await this.shelf.locked(async()=>{
          try {
            await this.shelf.saveTranslationSegment(spec.id,spec.chapter,entry.key,draft,spec.revision,false,{model:spec.model,signal})
          } catch { throw new TranslationError('stale') }
        })
        done++; remaining--
        progress({done,total})
      }
      return {state:'ok',done,total,remaining}
    } catch(e) {
      if (controller.signal.aborted) return {state:'stopped',done,total,remaining}
      return {state:'error',issue:time.aborted ? 'timeout' : issue(e,'stale'),done,total,remaining}
    } finally { this.active=undefined }
  }
}
