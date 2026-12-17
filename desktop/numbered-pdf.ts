import type { WebContents } from 'electron'
import { folioLimits, isFolioAnchor, type FolioStatus } from '../src/folio-contract.ts'

export type PublishedPdf = { bytes: Buffer; folios: FolioStatus }
export const pdfBytes = (proof: WebContents, pageRanges?:string) => proof.printToPDF({
  ...(pageRanges ? {pageRanges} : {}),
  preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true, generateDocumentOutline: true,
})
export async function numberedPdf(
  proof: WebContents,
  requested: boolean,
  readLocations: (pdf: Buffer, ids: string[]) => Promise<Record<string, number>>,
): Promise<PublishedPdf> {
  // This file was generated locally; no incoming manuscript markup or script
  // executes in the sandboxed print window. Only update our own span nodes.
  const original = await pdfBytes(proof)
  if (!requested) return { bytes: original, folios: 'not-requested' }
  const fallback: PublishedPdf = { bytes: original, folios: 'unverified' }
  let provisional = false, verified = false
  try {
    const found: unknown = await proof.executeJavaScript(`
      Array.from(document.querySelectorAll('a[data-proof-toc-target]'), node => node.dataset.proofTocTarget)
    `)
    if (Array.isArray(found) && !found.length) return { bytes: original, folios: 'not-requested' }
    if (!Array.isArray(found) || found.length > folioLimits.anchors || !found.every(isFolioAnchor) ||
      original.length > folioLimits.bytes) return fallback
    const ids = [...new Set(found)]
    const locations = await readLocations(original, ids)
    if (!ids.every((id) => Number.isSafeInteger(locations[id]) && locations[id] > 0)) return fallback
    provisional=true
    await proof.executeJavaScript(`
      (() => {
        const folios = ${JSON.stringify(locations)};
        for (const a of document.querySelectorAll('a[data-proof-toc-target]'))
          a.querySelector('.toc-folio').textContent = String(folios[a.dataset.proofTocTarget]);
        document.querySelector('.print-toc').dataset.folios = 'yes';
        return true;
      })()
    `)
    const candidate = await pdfBytes(proof)
    if (candidate.length > folioLimits.bytes) return fallback
    const final = await readLocations(candidate, ids)
    if (!ids.every((id) => final[id] === locations[id])) return fallback
    verified=true
    return { bytes: candidate, folios: 'verified' }
  } catch {
    // A complete link-only PDF is already available. Never publish a guessed
    // or stale page column, and let the caller tell the author.
    return fallback
  } finally {
    // A range re-renders this exact DOM. Do not leave disputed page numbers in it.
    if (provisional&&!verified) await proof.executeJavaScript(`
      (() => {
        for (const a of document.querySelectorAll('.toc-folio')) a.textContent='';
        document.querySelector('.print-toc')?.removeAttribute('data-folios');
      })()
    `)
  }
}
