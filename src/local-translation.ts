export const translationLimits = { paragraph:1800, batch:24, batchChars:22_000, terms:600 } as const
export const eligibleArabic = (source: string) => source.length <= translationLimits.paragraph &&
  /(?=\p{L})\p{Script=Arabic}/u.test(source)
export const localModelName = (name:unknown): name is string => typeof name === 'string' &&
  name.length <= 120 && /^(?:[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?::[a-z0-9][a-z0-9._-]*)?$/iu.test(name) &&
  !/(?:^|[/:._-])cloud(?:$|[/:._-])/iu.test(name)

export type TranslationIssue = 'offline'|'cloud'|'protocol'|'model'|'timeout'|'output'|'stale'|'invalid'|'busy'
export type LocalModel = { name:string; size:number }
export type TranslationModels = { models:LocalModel[]; issue?:TranslationIssue }
export type TranslationRequest = { id:string; chapter:string; revision:string; model:string; key?:string; terms?:string; consent:true }
export type TranslationProgress = { done:number; total:number }
export type TranslationRun = TranslationProgress & { state:'ok'|'stopped'|'error'; issue?:TranslationIssue; remaining:number }
