import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { getDocument as GetDocument } from 'pdfjs-dist'
import { folioLimits, isFolioAnchor, isTypedProofAnchor } from '../src/folio-contract.ts'

/** Read only named destinations in trusted app-generated output, never text or external files. */
export async function readFolioLocations(bytes: Uint8Array, ids: string[]) {
  if (!ids.length || ids.length > folioLimits.anchors || !ids.every(id=>isFolioAnchor(id)||isTypedProofAnchor(id)) || bytes.length > folioLimits.bytes)
    throw new Error('PDF contents verification exceeds its bounds.')
  const { getDocument } = await import(pathToFileURL(join(__dirname, 'pdf-import', 'pdf.mjs')).href) as { getDocument: typeof GetDocument }
  const task = getDocument({
    data: bytes, useWorkerFetch: false, useSystemFonts: false, useWasm: false, disableFontFace: true,
    stopAtErrors: true, verbosity: 0,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > folioLimits.pages) throw new Error('PDF has too many pages to verify.')
    const pairs: [string, number][] = []
    for (let n = 0; n < ids.length; n += 48) {
      pairs.push(...await Promise.all(ids.slice(n, n + 48).map(async (id): Promise<[string, number]> => {
        const ref: unknown = (await pdf.getDestination(id))?.[0]
        const index = typeof ref === 'number' ? ref :
          ref && typeof ref === 'object' && 'num' in ref && 'gen' in ref && typeof ref.num === 'number' && typeof ref.gen === 'number'
            ? await pdf.getPageIndex({ num: ref.num, gen: ref.gen }) : -1
        if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages)
          throw new Error('One contents destination could not be verified.')
        return [id, index + 1]
      })))
    }
    return Object.fromEntries(pairs)
  } finally { await task.destroy() }
}


/** Only inspect our generated proof. In the existing pipeline acknowledgements
 * are up to two short notices on a dedicated leaf, not manuscript footnotes. */
export async function readProofPageCount(bytes:Uint8Array, acknowledgements:boolean) {
  if (bytes.length > folioLimits.bytes) throw new Error('PDF range exceeds the safe inspection limit.')
  const {getDocument}=await import(pathToFileURL(join(__dirname,'pdf-import','pdf.mjs')).href) as {getDocument:typeof GetDocument}
  const task=getDocument({data:bytes,useWorkerFetch:false,useSystemFonts:false,useWasm:false,disableFontFace:true,stopAtErrors:true,verbosity:0})
  try {
    const pdf=await task.promise
    if (pdf.numPages>folioLimits.pages) throw new Error('PDF has too many pages to inspect.')
    let acknowledgementPage=0
    if (acknowledgements) {
      const find=(rows: Awaited<ReturnType<typeof pdf.getOutline>>):string|unknown[]|null=>{
        for (const row of rows||[]) {
          if (row.title==='إقرار بمصادر النصوص') return row.dest
          const nested=find(row.items)
          if (nested) return nested
        }
        return null
      }
      const hit=find(await pdf.getOutline())
      const dest=typeof hit==='string'?await pdf.getDestination(hit):hit
      const ref=dest?.[0]
      const index=typeof ref==='number'?ref :
        ref&&typeof ref==='object'&&'num' in ref&&typeof ref.num==='number'&&'gen' in ref&&typeof ref.gen==='number'
          ? await pdf.getPageIndex({num:ref.num,gen:ref.gen}) : -1
      if (index<0||index>=pdf.numPages) throw new Error('Required source acknowledgement page could not be verified.')
      acknowledgementPage=index+1
    }
    return { count:pdf.numPages, acknowledgementPage }
  } finally { await task.destroy() }
}
