import type { Node as ProseNode } from '@tiptap/pm/model'
export type SpellLanguage = 'ar' | 'en'
export type SpellToken = { language: SpellLanguage; word: string }
export type SpellWord = SpellToken & { start:number; end:number; original:string; context:string }
export const spellBatch = 1200
export const dictionaryLimit = 1600

/** Only affects what the dictionary sees; manuscript characters never change. */
export function spellToken(value: unknown): SpellToken | undefined {
  if (typeof value !== 'string' || value.length > 72 || value.length < 2) return
  const word = value.normalize('NFC')
  if (/^[\p{Script=Arabic}\p{M}\u0640]+$/u.test(word)) {
    const plain = word.replace(/[\p{M}\u0640]/gu,'')
    if (plain.length >= 2 && /^\p{Script=Arabic}+$/u.test(plain) && Array.from(plain).every(ch=>/\p{L}/u.test(ch))) return { language:'ar', word:plain }
    return
  }
  if (/^[a-z]+(?:['’\-][a-z]+)*$/iu.test(word) && !/^[A-Z]{2,}$/u.test(word))
    return {language:'en',word:word.replace(/’/gu,"'")}
}
export const spellKey = ({language,word}:SpellToken) => language + ':' + (language === 'ar' ? word : word.toLowerCase())
const pattern = /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu
const stop = Symbol('page full')

/** Positions are UTF-16, just like ProseMirror. Combine adjacent runs before
 * tokenizing so formatting in the middle of an Arabic word doesn't split it.
 * Read only editable prose, never the contents of immutable source atoms. */
export function spellWords(doc: ProseNode, from = 0, limit = spellBatch): {words: SpellWord[]; next?:number} {
  const words:SpellWord[] = []
  let next:number|undefined, quoted=''
  const endings:Record<string,string>={'﴿':'﴾','«':'»','“':'”','‘':'’','"':'"'}
  try {
    doc.descendants((node,pos)=>{
      if (node.type.name === 'blockquote' || node.attrs.authorStyle === 'pull-quote') return false
      if (!node.isTextblock) return true
      let run = '', base = pos+1
      const collect = () => {
        let p = 0
        for (const chunk of run.split(/([﴿﴾«»“”‘"]|(?<![a-z])’|’(?![a-z]))/iu)) {
          if (chunk===quoted && quoted) { quoted='';p++;continue }
          if (!quoted && endings[chunk]) { quoted=endings[chunk];p++;continue }
          // A curly apostrophe inside ordinary English is part of the word.
          if (!quoted) {
            for (const hit of chunk.matchAll(pattern)) {
              const start = base + p + hit.index, original = hit[0]
              if (start < from) continue
              const before = chunk[hit.index-1] || '', after = chunk[hit.index+original.length] || ''
              if (/\p{N}/u.test(before) || /\p{N}/u.test(after)) continue
              const token = spellToken(original)
              if (!token) continue
              if (words.length >= limit) { next = start; throw stop }
              words.push({...token,start,end:start+original.length,original,
                context:chunk.slice(Math.max(0,hit.index-30),hit.index+original.length+30).trim()})
            }
          }
          p += chunk.length
        }
        run = ''
      }
      node.forEach((child,offset)=>{
        if (child.isText && child.text) {
          if (!run) base = pos+1+offset
          run += child.text
        } else collect()
      })
      collect()
      return false
    })
  } catch(error) { if (error !== stop) throw error }
  return {words,next}
}
