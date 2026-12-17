import { randomUUID } from 'node:crypto'
import { lstat, mkdtemp, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileName } from '../src/book.ts'
import { atomicWrite } from '../src/disk.ts'

export async function publishPdfVolumes(
  directory: string,
  title: string,
  volumes: readonly number[],
  render: (volume: number, i: number) => Promise<Buffer>,
) {
  if (volumes.length < 2 || volumes.length > 100 || volumes.some((v, i) => v !== i + 1))
    throw new Error('Invalid volume batch.')
  const staging = await mkdtemp(join(directory, '.warraq-export-'))
  const base = fileName({ title }).replace(/[. ]+$/u, '').slice(0, 52) || 'Warraq'
  const folder = base + ' - PDF volumes - ' + new Date().toISOString().slice(0, 10) + ' (' + randomUUID().slice(0, 10) + ')'
  const target = join(directory, folder)
  try {
    for (let i = 0; i < volumes.length; i++) {
      const number = volumes[i]
      const pdf = await render(number, i)
      if (!Buffer.isBuffer(pdf) || pdf.length < 32 || pdf.subarray(0, 5).toString('ascii') !== '%PDF-')
        throw new Error('Failed to render volume ' + number)
      const leaf = 'Volume-' + String(number).padStart(String(volumes.length).length, '0') + '.pdf'
      await atomicWrite(join(staging, leaf), pdf)
    }
    // Publish as a single new directory, not by overwriting existing PDFs one at a time.
    const exists = await lstat(target).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return false
      throw error
    })
    if (exists) throw new Error('Volume output directory already exists.')
    await rename(staging, target)
    if (process.platform !== 'win32') {
      const handle = await open(directory, 'r').catch(() => undefined)
      if (handle) { await handle.sync().catch(() => {}); await handle.close().catch(() => {}) }
    }
    return { folder, files: volumes.length }
  } finally {
    await rm(staging, { force: true, recursive: true }).catch(() => {})
  }
}
