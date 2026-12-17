import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { getDocument as readTask } from 'pdfjs-dist'
import { importPdfDraft, type ExtractedPage } from '../src/document-import.ts'
import { importLimits, type ImportProgress } from '../src/import-contract.ts'
import { orderPdfPage } from '../src/pdf-layout.ts'
import { PdfLineCollector } from '../src/pdf-lines.ts'

// PDF.js validates a literal trailing slash before passing these native paths to fs.
// A Windows backslash fails the validation even when the directory itself exists.
export function pdfAssetDirectory(directory: string) { return directory + '/' }

export async function extractPdf(bytes: Buffer, title: string, progress?: (state: ImportProgress) => void) {
  if (!bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error('This does not look like a PDF.')
  const installed = join(__dirname, 'pdf-import')
  const url = pathToFileURL(join(installed,'pdf.mjs')).href
  const getDocument: typeof readTask = (await import(url)).getDocument
  const task = getDocument({
    data: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), useWorkerFetch: false,
    cMapUrl: pdfAssetDirectory(join(installed,'cmaps')), cMapPacked: true,
    standardFontDataUrl: pdfAssetDirectory(join(installed,'standard_fonts')),
    disableAutoFetch: true, disableRange: true, disableStream: true,
    useWasm: false, useSystemFonts: false, disableFontFace: true,
    stopAtErrors: true, verbosity: 0,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > importLimits.pdfPages) throw new Error('This PDF exceeds the ' + importLimits.pdfPages + '-page limit. Try individual volumes.')
    progress?.({stage:'pdf-pages',done:0,total:pdf.numPages})
    const pages: ExtractedPage[] = []
    let total = 0, items = 0
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const collector = new PdfLineCollector()
      const source = page.streamTextContent({ disableNormalization:true }).getReader()
      try {
        for (;;) {
          const { value, done } = await source.read()
          if (done) break
          for (const fragment of value.items) {
            if (!('str' in fragment)) continue
            if (++items > importLimits.pdfFragments || (total += fragment.str.length) > importLimits.pdfCharacters)
              throw new Error('This PDF contains more editable text than Warraq can import at once.')
            collector.push(fragment)
          }
        }
        collector.finish()
      } finally {
        source.releaseLock()
        page.cleanup()
      }
      pages.push({number,...orderPdfPage(collector.lines,page.view[0],page.view[2],collector.splitRows,page.rotate)})
      if (number % 10 === 0 || number === pdf.numPages) progress?.({stage:'pdf-pages',done:number,total:pdf.numPages})
    }
    return importPdfDraft(pages,title)
  } finally { await task.destroy() }
}
