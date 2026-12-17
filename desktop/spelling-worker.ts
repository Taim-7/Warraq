import { parentPort } from 'node:worker_threads'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadModule } from 'hunspell-asm'
import type { SpellLanguage, SpellToken } from '../src/spelling.ts'

const dictionaries = new Map<SpellLanguage, Promise<{spell(word:string):boolean;suggest(word:string):string[]}>>()
let loaded: ReturnType<typeof loadModule> | undefined
async function getDictionary(language: SpellLanguage) {
  let dictionary = dictionaries.get(language)
  if (!dictionary) {
    dictionary = (async () => {
      const engine = await (loaded ??= loadModule({timeout:5000}))
      const prefix = language === 'ar' ? 'ar' : 'en-GB'
      const aff = engine.mountBuffer(await readFile(join(__dirname,'spelling',prefix+'.aff')),prefix+'.aff')
      const dic = engine.mountBuffer(await readFile(join(__dirname,'spelling',prefix+'.dic')),prefix+'.dic')
      try { return engine.create(aff,dic) }
      finally { engine.unmount(aff); engine.unmount(dic) }
    })()
    dictionaries.set(language,dictionary)
  }
  return dictionary
}
parentPort!.on('message',async ({tokens, suggest}:{tokens:SpellToken[];suggest:boolean})=>{
  try {
    if (suggest) {
      const token = tokens[0]
      const dictionary = await getDictionary(token.language)
      parentPort!.postMessage({suggestions:dictionary.suggest(token.word).filter(value=>value.length<=92).slice(0,7)})
      return
    }
    const dicts = new Map(await Promise.all([...new Set(tokens.map(token=>token.language))].map(async language=>[language,await getDictionary(language)] as const)))
    parentPort!.postMessage({missing:tokens.map(token=>!dicts.get(token.language)!.spell(token.word))})
  } catch { parentPort!.postMessage({error:true}) }
})
