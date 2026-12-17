import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { launch, stop } from './launch.mjs'

const dir = await mkdtemp(join(tmpdir(), 'warraq-publication-'))
const profile = join(dir, 'profile'), separate = join(dir, 'separate')
await mkdir(profile); await mkdir(separate)
const proof = join(dir, 'combined.pdf'), word = join(dir, 'combined.docx')
const shots = process.env.WARRAQ_SCREENSHOTS
if (shots) await mkdir(shots, { recursive: true })
let app
try {
  const result = await launch(profile)
  app = result.app
  const p = result.page
  p.setDefaultTimeout(12000)
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [paths.separate] })
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled: false, filePath: opts.filters[0].extensions[0] === 'pdf' ? paths.proof : paths.word,
    })
  }, { proof, word, separate })
  const loc = (s) => p.locator(s)
  const act = async (name) => {
    const selector = 'button[data-action="' + name + '"]:visible'
    const choices = loc('dialog[open] ' + selector)
    await (await choices.count() ? choices : loc(selector)).first().click()
  }
  await p.setViewportSize({width: 1360, height: 900})
  await act('sample'); await act('sample-manuscript')
  await loc('#editor .ProseMirror h1').waitFor()
  const line = loc('#editor .ProseMirror > p').last()
  await line.click()
  await p.keyboard.press('End')
  await p.keyboard.insertText(' ALPHAWARRAQ BETAWARRAQ ')
  await p.evaluate(() => {
    const it = document.createTreeWalker(document.querySelector('#editor .ProseMirror'), NodeFilter.SHOW_TEXT)
    while (it.nextNode()) {
      const i = it.currentNode.textContent.indexOf('BETAWARRAQ')
      if (i < 0) continue
      const selection = getSelection()
      selection.collapse(it.currentNode, i)
      document.dispatchEvent(new Event('selectionchange'))
      return
    }
    throw new Error('Expected editable test text')
  })
  await p.keyboard.press('Control+Enter')
  await loc('#editor [data-warraq-page-break]').waitFor()
  assert.equal(await loc('#editor [data-warraq-page-break] + p').filter({ hasText: 'BETAWARRAQ' }).count(), 1)
  await loc('#tab-insert').click()
  await act('scene-divider')
  await loc('dialog [data-design=stars]').click()
  await loc('#editor [data-warraq-scene-break=stars]').waitFor()
  await loc('#saved[data-status=ok]').waitFor()

  await act('page-proof')
  const canvas = loc('#page-proof-canvas')
  await loc('#page-proof-canvas[data-rendered-page="1"]').waitFor({ timeout: 30_000 })
  await loc('#page-proof-status').filter({ hasText: /148 × 210 mm/ }).waitFor()
  const first = async () => canvas.evaluate((c) => c.toDataURL())
  await p.waitForFunction(() => {
    const c = document.getElementById('page-proof-canvas')
    if (!c || c.hidden) return false
    const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    return pixels.some((v, i) => i % 4 === 0 && v < 95)
  })
  const one = await first()
  await loc('dialog [data-action=proof-next]').click()
  await loc('#page-proof-canvas[data-rendered-page="2"]').waitFor({ timeout: 30_000 })
  assert.notEqual(await first(), one)
  if (shots) await p.screenshot({ path: join(shots, 'real-a5-pages.png') })
  await loc('#page-proof-scope').selectOption('book')
  const goContents = loc('dialog [data-action=proof-contents]')
  await p.waitForFunction(() => !document.querySelector('dialog [data-action=proof-contents]')?.disabled)
  await goContents.click()
  await p.waitForFunction(() => Number(document.querySelector('#page-proof-canvas')?.dataset.renderedPage) > 20)
  if (shots) await p.screenshot({ path: join(shots, 'numbered-end-contents-proof.png') })
  await p.keyboard.press('Escape')
  await loc('dialog[open]').waitFor({state:'hidden'})
  console.log('✓ Real A5 page proof (actual PDF canvas, observed physical dimensions and another numbered page); a native page break and decoration preserve prose.')

  await act('export'); await act('pdf-volumes')
  await loc('#toast').filter({hasText:'حُفظت ملفات المجلدات'}).waitFor({timeout:100_000})
  const folders = await readdir(separate)
  assert.equal(folders.length, 1)
  const files = await readdir(join(separate, folders[0]))
  assert.deepEqual(files, ['Volume-1.pdf', 'Volume-2.pdf', 'Volume-3.pdf'])
  await act('export'); await act('pdf')
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:100_000})
  await act('export'); await act('word-book')
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor()
  const content = strFromU8(unzipSync(await readFile(word))['word/document.xml'])
  const a = content.indexOf('ALPHAWARRAQ'), b = content.indexOf('BETAWARRAQ')
  assert.ok(a > 0 && b > a)
  assert.match(content.slice(a, b), /<w:pageBreakBefore\b/)
  assert.ok(content.includes('✦'))
  const docContents = content.lastIndexOf('فهرس المحتويات')
  assert.ok(docContents > b && docContents > content.indexOf('إقرار بمصادر النصوص'))
  assert.match(content.slice(docContents), /PAGEREF/)
  const snapshot = await p.evaluate(async () => (await window.warraq.startup()).book.project)
  async function inspect(file) {
    const task = getDocument({ data: new Uint8Array(await readFile(file)), useSystemFonts: false, useWorkerFetch: false, useWasm: false })
    try {
      const pdf = await task.promise
      const labels = []
      for (const n of [1, pdf.numPages]) {
        const page = await pdf.getPage(n)
        const { items } = await page.getTextContent()
        labels.push(items.map((row) => row.str || '').join(' '))
      }
      const headings = await pdf.getOutline()
      const toc = headings.find((h) => h.title === 'فهرس المحتويات')
      assert.equal(headings.at(-1)?.title, 'فهرس المحتويات')
      assert.ok(toc && Array.isArray(toc.dest))
      const start = 1 + await pdf.getPageIndex(toc.dest[0])
      assert.ok(start > 1 && start <= pdf.numPages)
      const entries = new Map()
      for (let n = start; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n)
        const numbers = (await page.getTextContent()).items.filter((x) => /^\s*[0-9]+\s*$/.test(x.str || ''))
        for (const annotation of await page.getAnnotations()) if (typeof annotation.dest === 'string') {
          const spot = entries.get(annotation.dest) || []
          spot.push({ box: annotation.rect, numbers })
          entries.set(annotation.dest, spot)
        }
      }
      const names = new Set(entries.keys())
      for (const [name, spots] of entries) {
        const destination = await pdf.getDestination(name)
        const physical = destination && 1 + await pdf.getPageIndex(destination[0])
        assert.ok(physical && physical < start, 'TOC destination resolves before contents: ' + name)
        assert.ok(spots.some(({box,numbers}) => numbers.some((n) => n.str.trim() === String(physical) &&
          n.transform[5] >= box[1] - 3 && n.transform[5] <= box[3] + 3)),
        'End-contents row for ' + name + ' has printed physical page ' + physical)
      }
      const leaves = []
      for (let n = 1; n <= Math.min(start - 1, 10); n++) {
        const page = await pdf.getPage(n)
        leaves.push((await page.getTextContent()).items.map((row) => row.str || '').join(' '))
      }
      return { pages: pdf.numPages, labels, names: [...names], leaves }
    } finally { await task.destroy() }
  }
  const inspected = await inspect(proof)
  assert.ok(inspected.names.includes('chapter-' + snapshot.chapters.at(-1).id))
  const mid = snapshot.chapters.findIndex((c) => c.id === snapshot.starts[0])
  const oneVolume = await inspect(join(separate, folders[0], files[0]))
  const nextVolume = await inspect(join(separate, folders[0], files[1]))
  const lastVolume = await inspect(join(separate, folders[0], files[2]))
  for (const output of [inspected, oneVolume, nextVolume, lastVolume]) {
    assert.ok(output.pages > 2)
    assert.ok(output.labels[0].replaceAll(/\s/g,'').includes('دفترالفوائد'))
    assert.ok(output.labels[1].replaceAll(/\s/g,'').length > 50, 'end contents must not be blank')
    assert.ok(output.names.some((key) => key.startsWith('chapter-')))
  }
  const pageBefore = oneVolume.leaves.findIndex((p) => p.includes('ALPHAWARRAQ'))
  const pageAfter = oneVolume.leaves.findIndex((p) => p.includes('BETAWARRAQ'))
  assert.ok(pageBefore > 0 && pageAfter > pageBefore, 'real PDF page break must separate the two halves')
  assert.ok(oneVolume.names.includes('chapter-' + snapshot.chapters[mid - 1].id))
  assert.ok(!oneVolume.names.includes('chapter-' + snapshot.chapters[mid].id))
  assert.ok(nextVolume.names.includes('chapter-' + snapshot.chapters[mid].id))
  assert.ok(lastVolume.names.includes('chapter-' + snapshot.chapters.at(-1).id))
  if (shots) {
    await copyFile(proof, join(shots, 'combined-end-contents.pdf'))
    await copyFile(word, join(shots, 'combined-end-contents.docx'))
    for (const file of files) await copyFile(join(separate, folders[0], file), join(shots, file))
  }
  assert.deepEqual(result.errors, [])
  console.log('✓ Combined PDF and 3 separate volumes have checked physical numbers beside their end-contents links; native DOCX end contents are intact.')
} finally {
  await stop(app).catch(() => {})
  await rm(dir, { recursive: true, force: true })
}
