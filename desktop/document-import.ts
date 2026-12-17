import { extname, join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { ImportDraft } from '../src/document-import.ts'
import type { ImportProgress } from '../src/import-contract.ts'

/** The path comes from the native picker, never from the renderer. The main
 * process does not hold or copy the selected file's bytes. */
export async function loadDraft(path: string, signal: AbortSignal, progress: (state: ImportProgress) => void): Promise<ImportDraft | undefined> {
  const ext = extname(path).toLowerCase()
  if (ext !== '.pdf' && ext !== '.docx') throw new Error('Choose a .docx or .pdf file.')
  if (signal.aborted) return
  return new Promise((resolve, reject) => {
    const worker = new Worker(join(__dirname, 'import-worker.cjs'), {
      workerData: { ext, path }, resourceLimits:{maxOldGenerationSizeMb:496,maxYoungGenerationSizeMb:56},
    })
    let stopped = false
    function settle(draft?: ImportDraft, error?: Error) {
      if (stopped) return
      stopped = true
      signal.removeEventListener('abort', cancel)
      clearTimeout(timeout)
      void worker.terminate()
      if (error) reject(error)
      else resolve(draft)
    }
    const cancel = () => settle()
    const timeout = setTimeout(() => settle(undefined,new Error('Import exceeded the two-minute processing limit. Try a simpler copy or individual volumes.')), 120_000)
    signal.addEventListener('abort', cancel, { once:true })
    worker.on('message', (message) => {
      if (stopped) return
      if (message.progress) progress(message.progress)
      else if (message.error) settle(undefined,new Error(message.error))
      else if (message.draft) settle(message.draft)
      else settle(undefined,new Error('No editable draft was created.'))
    })
    worker.once('error', () => settle(undefined,new Error('Import exceeded the worker resources or could not be read. Try a simpler copy or individual volumes.')))
    worker.once('exit', () => settle(undefined,new Error('Import stopped before it finished.')))
  })
}
