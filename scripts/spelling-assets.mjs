import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

const ayaCommit = '951bb429a4d846699b02e7adb4fc6fca128c6bae'
const ayaSource = 'https://raw.githubusercontent.com/LibreOffice/dictionaries/' + ayaCommit + '/ar/'
const cache = process.env.WARRAQ_SPELL_CACHE || '.dictionary-cache'
const aya = {
  'ar.dic': [7217161,'2a3e5367f61c1583734db9d66734f5603e6be5c2d227cf5c5cd7e4ca586e34fe'],
  'ar.aff': [86949,'cec30b8621001e49618feb05aec1984c5fcfbf7d2ec309901d5cbf66585217a3'],
  'COPYING.txt': [532,'73480d918cd78d655508e80aa88c022cbd53634524a0f714b5f2519f2cf19124'],
  'README_ar.txt': [420,'5ead684ae5211ccf615686959e24bd21ef6eebbb6195997529fda08b993f615e'],
}
const gb = {
  'aff':[3086,'8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b'],
  'dic':[552106,'869fe17ba4ee4b5401c60a666ee2d6a3dcc237f460b7294435df1cc6a799aa57'],
}
const valid = (bytes, [count,sum]) => bytes.length===count && createHash('sha256').update(bytes).digest('hex')===sum
async function fixedArabic(name, spec) {
  const path = join(cache,name)
  const cached = await readFile(path).catch(error=>{if(error.code!=='ENOENT') throw error})
  if (cached && valid(cached,spec)) return cached
  let failure
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const result = await fetch(ayaSource+name,{redirect:'error',signal:AbortSignal.timeout(45_000)})
      if(!result.ok || !result.body) throw new Error('Unable to obtain pinned AyaSpell source ' + name)
      const reader=result.body.getReader(), parts=[]
      let length=0
      try {
        for(;;) {
          const item=await reader.read()
          if(item.done) break
          length+=item.value.byteLength
          if(length>spec[0]) throw new Error('Unexpected AyaSpell file length.')
          parts.push(item.value)
        }
      } finally { await reader.cancel().catch(()=>{}) }
      const bytes=Buffer.concat(parts,length)
      if(!valid(bytes,spec)) throw new Error('AyaSpell checksum mismatch: '+name)
      await writeFile(path,bytes)
      return bytes
    } catch(error) {failure=error}
  }
  throw failure
}
export async function prepareSpelling(out) {
  await Promise.all([mkdir(cache,{recursive:true}),mkdir(out,{recursive:true})])
  const original=Object.fromEntries(await Promise.all(Object.entries(aya).map(async ([name,spec])=>[name,await fixedArabic(name,spec)])))
  for(const [name,bytes] of Object.entries(original)) await writeFile(join(out,name),bytes)
  for(const [ext,spec] of Object.entries(gb)) {
    const bytes=await readFile('node_modules/dictionary-en-gb/index.'+ext)
    if(!valid(bytes,spec)) throw new Error('English spelling dictionary checksum mismatch.')
    await writeFile(join(out,'en-GB.'+ext),bytes)
  }
  const mpl=await readFile('licenses/MPL-1.1.txt','utf8')
  await writeFile(join(out,'MPL-1.1.txt'),mpl)
  const engineNotice=await readFile('licenses/SPELLING.txt','utf8')
  const notice = engineNotice+'\n\nArabic dictionary licence notice:\n'+original['COPYING.txt'].toString('utf8')+
    '\n\nArabic dictionary README:\n'+original['README_ar.txt'].toString('utf8')+'\n\n'+mpl
  await writeFile(join(out,'NOTICE.txt'),notice)
  return notice
}
