import type { Node } from '@tiptap/pm/model'

export type ProseRule = 'space-before'|'space-after'|'repeat'|'en-agreement'
export type ProseFinding = {rule:ProseRule; from:number; to:number; original:string; replacement:string; context:string}
const pageFull=Symbol('page full')
const urls=/https?:\/\/|www\.|\S@\S|[\\/]|\.[a-z]{2,}(?:\/|\b)/iu
const letters = /^[\p{L}\p{M}]+$/u

/** Conservative, local suggestions on editable prose only. Offsets refer to
 * the original UTF-16 text. Avoid crossing inline marks, notes, or quote
 * boundaries: agreeing with a rule must never rewrite a protected passage. */
export function reviewProse(doc:Node, from=0) {
  const findings:ProseFinding[]=[]
  let next:number|undefined, walked=0
  const quoteEnd:Record<string,string>={'﴿':'﴾','«':'»','“':'”','‘':'’','"':'"'}
  let quoted=''
  function inspect(value:string, base:number) {
    if (!value || base+value.length<=from || urls.test(value)) return
    const flagged:ProseFinding[]=[], count:Partial<Record<ProseRule,number>>={}
    const push=(rule:ProseRule,offset:number,length:number,replacement:string)=>{
      const start=base+offset
      if(start<from) return true
      const hits=count[rule]??0
      if(hits>=81) return false
      count[rule]=hits+1
      flagged.push({rule,from:start,to:start+length,original:value.slice(offset,offset+length),replacement,
        context:value.slice(Math.max(offset-32,0),offset+length+32).trim()})
      return true
    }
    for (const m of value.matchAll(/\p{L}\p{M}*([ \t]+)(?=[,،;؛؟!?])/gu))
      if(!push('space-before',m.index+m[0].length-m[1].length,m[1].length,'')) break
    for (const m of value.matchAll(/\p{L}\p{M}*[ \t]*([,،;؛؟!?])(?=\p{L})/gu))
      if(!push('space-after',m.index+m[0].length-1,1,m[1]+' ')) break
    for (const m of value.matchAll(/(?<![\p{L}\p{M}'’\-])(\p{L}[\p{L}\p{M}]*)(?=([ \t]+)(\p{L}[\p{L}\p{M}]*)(?![\p{L}\p{M}'’\-]))/gu)) {
      // A repetition may be intentional, especially in dialogue or Arabic
      // emphasis, so this is always a finding, never an automatic change.
      if (m[1]===m[3] && (m[1].length>=2 || m[1]==='I') && letters.test(m[1]) &&
          !push('repeat',m.index+m[1].length,m[2].length+m[3].length,'')) break
    }
    for (const m of value.matchAll(/(?<![\p{L}\p{M}'’\-])(I|[Ww]e|[Yy]ou|[Tt]hey) (is)(?![\p{L}\p{M}'’\-])/gu))
      if(!push('en-agreement',m.index+m[1].length+1,2,m[1]==='I'?'am':'are')) break
    flagged.sort((a,b)=>a.from-b.from || a.to-b.to)
    for (const f of flagged) {
      if (findings.length>=80) {next=f.from;throw pageFull}
      findings.push(f)
    }
  }
  try {
    doc.descendants((node,pos)=>{
      if (node.type.name==='blockquote' || node.type.name==='heading' ||
          (node.type.name==='paragraph' && node.attrs.authorStyle==='pull-quote')) return false
      if (!node.isTextblock) return true
      if (pos>=from && walked++>=400) {next=pos;throw pageFull}
      node.forEach((child,offset)=>{
        if (!child.isText || !child.text || child.marks.some(m=>['code','link'].includes(m.type.name))) return
        const text=child.text, base=pos+1+offset
        let start=0
        for (let i=0;i<text.length;i++){
          const ch=text[i]
          if (quoted) {
            if (ch===quoted) {quoted='';start=i+1}
          } else if (quoteEnd[ch]) {inspect(text.slice(start,i),base+start);quoted=quoteEnd[ch]}
        }
        if (!quoted) inspect(text.slice(start),base+start)
      })
      return false
    })
  } catch(error) {if(error!==pageFull) throw error}
  return {findings,next}
}
