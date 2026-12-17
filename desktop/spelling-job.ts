import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { spellBatch,spellToken,type SpellToken } from '../src/spelling.ts'

function validate(raw:unknown):SpellToken {
  if (!raw || typeof raw !== 'object' || !('word' in raw) || !('language' in raw)) throw new Error('Invalid spelling token.')
  const token = spellToken(raw.word)
  if (!token || token.word !== raw.word || token.language !== raw.language) throw new Error('Invalid spelling token.')
  return token
}
type ReviewResult = {missing:boolean[]}
type SuggestResult = {suggestions:string[]}
export class LocalSpelling {
  private worker?:Worker
  private running = false
  private idle?:NodeJS.Timeout
  private start() {
    const worker = new Worker(join(__dirname,'spelling-worker.cjs'),{
      resourceLimits:{maxOldGenerationSizeMb:140,maxYoungGenerationSizeMb:22},
    })
    // Ignore late, idle worker failures, but stop using that worker.
    worker.on('error',()=>{ if(this.worker===worker) this.worker=undefined })
    worker.once('exit',()=>{ if(this.worker===worker) this.worker=undefined })
    this.worker=worker
    return worker
  }
  close() {
    clearTimeout(this.idle)
    const worker = this.worker
    this.worker=undefined
    void worker?.terminate().catch(()=>{})
  }
  private async run(tokens:SpellToken[],suggest:boolean) {
    if (this.running) throw new Error('Spelling review is already running.')
    clearTimeout(this.idle)
    this.running=true
    try {
      const worker=this.worker ?? this.start()
      return await new Promise<ReviewResult|SuggestResult>((resolve,reject)=>{
        const recover = () => {
          if (this.worker === worker) this.close()
          done()
          reject(new Error('Could not open the spelling dictionary.'))
        }
        const done = () => {
          clearTimeout(timeout)
          worker.off('error',recover)
          worker.off('exit',recover)
          worker.off('message',finish)
        }
        const finish = (reply:Record<string,unknown>) => {
          done()
          if (reply?.error) recover()
          else if (suggest && Array.isArray(reply?.suggestions) && reply.suggestions.every(word=>typeof word==='string'))
            resolve({suggestions:reply.suggestions})
          else if (!suggest && Array.isArray(reply?.missing) && reply.missing.length===tokens.length &&
              reply.missing.every(flag=>typeof flag==='boolean')) resolve({missing:reply.missing})
          else recover()
        }
        const timeout=setTimeout(recover,11_000)
        worker.once('error',recover)
        worker.once('exit',recover)
        worker.once('message',finish)
        try { worker.postMessage({tokens,suggest}) }
        catch { recover() }
      })
    } finally {
      this.running = false
      if (this.worker) { this.idle = setTimeout(()=>this.close(),120_000); this.idle.unref() }
    }
  }
  async check(value:unknown) {
    if (!Array.isArray(value) || value.length>spellBatch) throw new Error('Too many words to check at once.')
    const {missing}=await this.run(value.map(validate),false) as ReviewResult
    return missing
  }
  async suggest(value:unknown) {
    const {suggestions}=await this.run([validate(value)],true) as SuggestResult
    return suggestions
  }
}
