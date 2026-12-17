import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publishPdfVolumes } from '../desktop/volume-batch.ts'
import { numberedPdf } from '../desktop/numbered-pdf.ts'
import type { WebContents } from 'electron'
import { publicationBlocks } from '../src/divisions.ts'
import { printHTML, outputPlan } from '../src/proof.ts'
import { newProject, checkSection, type Section } from '../src/project.ts'

test('a failing split publication leaves previous files intact and no published partial PDF folder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'warraq-volume-batch-'))
  try {
    const expected = Buffer.from('%PDF-1.4 complete synthetic test sentinel')
    await writeFile(join(root, 'existing.pdf'), expected)
    await assert.rejects(() => publishPdfVolumes(root, 'Book', [1, 2], async (volume) => {
      if (volume === 2) throw new Error('render unavailable')
      return expected
    }), /render unavailable/)
    assert.deepEqual(await readdir(root), ['existing.pdf'])
    const result = await publishPdfVolumes(root, 'دفتر', [1, 2], async () => expected)
    assert.deepEqual(await readdir(join(root, result.folder)), ['Volume-1.pdf', 'Volume-2.pdf'])
    assert.ok(expected.equals(await readFile(join(root, result.folder, 'Volume-2.pdf'))))
    assert.ok(expected.equals(await readFile(join(root, 'existing.pdf'))))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('folio numbering publishes only when the final PDF has the same physical destination pages', async () => {
  const id = 'chapter-bverified1'
  const original = Buffer.from('first complete PDF')
  const candidate = Buffer.from('candidate numbered PDF')
  let renders = 0, mappings = 0
  const proof = {
    printToPDF: async () => ++renders === 1 ? original : candidate,
    executeJavaScript: async (js: string) => js.includes('dataset.folios =') ? true : [id],
  } as unknown as WebContents
  const worked = await numberedPdf(proof, true, async () => ({ [id]: 18 }))
  assert.deepEqual(worked,{bytes:candidate,folios:'verified'})
  renders = 0
  const stale = await numberedPdf(proof, true, async () => ({ [id]: 18 + mappings++ }))
  assert.deepEqual(stale,{bytes:original,folios:'unverified'})
  renders = 0
  const unreadable = await numberedPdf(proof, true, async () => { throw new Error('unknown destination') })
  assert.deepEqual(unreadable,{bytes:original,folios:'unverified'})
  assert.equal(renders,1)
  renders = 0
  const fast = await numberedPdf(proof, false, async () => { assert.fail('disabled must not parse') })
  assert.deepEqual(fast,{bytes:original,folios:'not-requested'})
  assert.equal(renders,1)
})

test('manual breaks are structural, do not make edge blank leaves, and PDF TOC is last', () => {
  const { project, sections: [section] } = newProject({ title: 'اختبار' })
  const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const node = { type: 'pageBreak' }
  const decoration = { type: 'sceneBreak', attrs: { design: 'stars' } }
  const source: Section = { ...section, doc: { type: 'doc', content: [
    node, paragraph('قبل الفاصل'), node, node, { type: 'paragraph' }, decoration, paragraph('بعد الفاصل'), node,
  ] } }
  const saved = checkSection(source)
  assert.deepEqual(publicationBlocks(saved.doc).map((row) => [row.node.type, row.newPage]),
    [['paragraph', false], ['sceneBreak', true], ['paragraph', false]])
  assert.throws(() => checkSection({ ...source, doc: { type: 'doc', content: [{ type: 'blockquote', content: [node] }] } }))
  assert.throws(() => checkSection({ ...source, doc: {type:'doc', content:[{type:'sceneBreak', attrs:{design:'bogus'}}]} }))
  const html = printHTML(project, outputPlan(project), [saved], () => '', 'standard', '')
  assert.ok(html.indexOf('class="paper-cover') < html.indexOf('قبل الفاصل'))
  assert.ok(html.indexOf('قبل الفاصل') < html.indexOf('class="manual-page-start"'))
  assert.ok(html.indexOf('بعد الفاصل') < html.indexOf('id="book-contents"'))
  assert.equal((html.match(/class="manual-page-start"/g) || []).length, 1)
})
