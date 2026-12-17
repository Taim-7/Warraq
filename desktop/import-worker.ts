import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { importWord } from '../src/document-import.ts'
import { importLimits, type ImportProgress } from '../src/import-contract.ts'
import { extractPdf } from './import-pdf.ts'

async function readSelected(path: string, cap: number, ext: string) {
  // Don't wait on a non-regular file before fstat (for example a pipe on POSIX).
  const file = await open(path, constants.O_RDONLY | (process.platform === 'win32' ? 0 : (constants.O_NONBLOCK ?? 0)))
  try {
    const stats = await file.stat()
    if (!stats.isFile()) throw new Error('Choose a regular Word or PDF file.')
    if (stats.size > cap) throw new Error(`${ext === '.pdf' ? 'PDF' : 'Word'} files larger than ${cap / 1024 / 1024} MiB cannot be opened. Try individual volumes or a smaller copy.`)
    // Allocate only the checked size and read from this same descriptor. A file
    // that grows concurrently cannot cause an unbounded readFile allocation.
    const bytes = Buffer.alloc(stats.size)
    let offset = 0
    while (offset < bytes.length) {
      const chunk = await file.read(bytes, offset, Math.min(1024 * 1024, bytes.length - offset), offset)
      if (!chunk.bytesRead) throw new Error('The file changed during import. Close it in other apps and try again.')
      offset += chunk.bytesRead
    }
    const end = await file.stat()
    if (stats.size !== end.size || stats.mtimeMs !== end.mtimeMs)
      throw new Error('The file changed during import. Close it in other apps and try again.')
    return bytes
  } finally { await file.close() }
}

async function run() {
  try {
    const {ext, path} = workerData as {ext: string; path: string}
    const title = basename(path).slice(0, -ext.length).slice(0,140).trim() || 'Imported document'
    const progress = (value: ImportProgress) => parentPort!.postMessage({ progress:value })
    progress({stage:'reading'})
    const bytes = await readSelected(path, ext === '.pdf' ? importLimits.pdfBytes : importLimits.docxBytes, ext)
    if (ext === '.docx') progress({stage:'word-text'})
    const draft = ext === '.pdf' ? await extractPdf(bytes,title,progress) : importWord(bytes,title)
    parentPort!.postMessage({ draft })
  } catch (e) {
    const error = e as Error
    parentPort!.postMessage({ error: error.name === 'PasswordException' ?
      'The PDF is password protected. Use an unencrypted copy.' : error.message })
  }
}
void run()
