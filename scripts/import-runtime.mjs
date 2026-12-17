import { cp, mkdir } from 'node:fs/promises'

const base = 'node_modules/pdfjs-dist/'
export async function copyImportRuntime() {
  const target = 'dist/app/pdf-import/'
  await mkdir(target,{recursive:true})
  await Promise.all([
    ...['pdf.mjs','pdf.worker.mjs'].map(file => cp(base + 'legacy/build/' + file,target + file)),
    ...['cmaps','standard_fonts'].map(dir => cp(base + dir,target + dir,{ recursive:true })),
  ])
}
