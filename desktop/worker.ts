import { parentPort, workerData } from 'node:worker_threads'
import { Packer } from 'docx'
import { toWord } from '../src/word.ts'
import { volumeWordBook, type ByteImage, type Project, type Section } from '../src/project.ts'
import { outputLimits, printHTML, type OutputGroup } from '../src/proof.ts'
import type { CitationStyle } from '../src/citation-format.ts'
import { readFolioLocations, readProofPageCount } from './folio-worker.ts'

async function run() {
  try {
    let bytes: Buffer
    if (workerData.kind === 'backup') bytes = Buffer.from(JSON.stringify(workerData.payload))
    else if (workerData.kind === 'folios') bytes = Buffer.from(JSON.stringify(await readFolioLocations(workerData.payload.pdf, workerData.payload.ids)))
    else if (workerData.kind === 'proof-pages') bytes = Buffer.from(JSON.stringify(await readProofPageCount(workerData.payload.pdf, workerData.payload.acknowledgements)))
    else {
      const { project, sections, images, groups, style, css } = workerData.payload as {
        project: Project; sections: Section[]; images: ByteImage[]; groups: OutputGroup[]; style: CitationStyle; css: string
      }
      if (workerData.kind === 'word') {
        const byId = new Map(sections.map((s) => [s.id, s.doc]))
        const segments = groups.map((g) => ({ number: g.number, docs: g.chapters.map((c) => {
          const d = byId.get(c.id)
          if (!d) throw new Error('Incomplete book snapshot.')
          return d
        }) }))
        const book = volumeWordBook(project, sections)
        bytes = await Packer.toBuffer(toWord(book, { cover: project.cover, images, groups: segments, style,noteHeadings:project.noteHeadings }))
      } else if (workerData.kind === 'proof') {
        const byId = new Map(images.map((a) => [a.id, a]))
        let expandedImages = 0
        const attribute = (r: { id: string }) => {
          const a = byId.get(r.id)
          if (!a) throw new Error('An illustration is missing.')
          expandedImages += a.data.length
          if (expandedImages > outputLimits.htmlBytes - 12 * 1024 * 1024)
            throw new Error('Export size limit. Choose individual volumes explicitly.')
          return 'src="data:' + a.mime + ';base64,' + a.data + '"'
        }
        bytes = Buffer.from(printHTML(project, groups, sections, attribute, style, css))
      } else throw new Error('Unknown export.')
    }
    parentPort!.postMessage({ bytes })
  } catch (error) {
    parentPort!.postMessage({ error: (error as Error).message })
  }
}
void run()
