import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { strFromU8, unzipSync } from 'fflate'
import { launch, stop } from './launch.mjs'

const root = await mkdtemp(join(tmpdir(), 'warraq-whole-book-'))
const profile = join(root, 'profile')
await mkdir(profile)
const shots = process.env.WARRAQ_SCREENSHOTS
if (shots) await mkdir(shots, { recursive: true })
const stress = process.env.WARRAQ_FULL_PDF_STRESS === '1'
const out = {
  pdf: join(root, 'book.pdf'),
  docx: join(root, 'book.docx'),
  part: join(root, 'chapter.pdf'),
}
let app
try {
  const launchResult = await launch(profile)
  app = launchResult.app
  const p = launchResult.page
  const loc = (s) => p.locator(s)
  const act = async (name) => {
    const selector = `button[data-action="${name}"]:visible`
    const inDialog = loc('dialog[open] ' + selector)
    return (await inDialog.count() ? inDialog : loc(selector)).first().click()
  }
  const screenshot = (file) => shots ? p.screenshot({ path: join(shots, file + '.png') }) : Promise.resolve()
  const saved = () => loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor({ timeout: 160_000 })
  await app.evaluate(({ dialog, Menu }, out) => {
    globalThis.__printTarget = out.pdf
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled: false, filePath: opts.filters[0].extensions[0] === 'pdf' ? globalThis.__printTarget : out.docx,
    })
    Menu.prototype.popup = function (opts = {}) {
      globalThis.__menuLabels = this.items.map((i) => i.label)
      const chosen = this.items.find((i) => i.label === globalThis.__menuChoice)
      globalThis.__menuChoice = ''
      chosen?.click(chosen, opts.window, {})
      opts.callback?.()
    }
  }, out)
  await p.setViewportSize({ width: 1360, height: 900 })
  await loc('#welcome h1').waitFor()
  await act('sample')
  await act(stress ? 'sample-performance' : 'sample-manuscript')
  const expected = stress ? 100 : 13
  await loc('#editor h1').waitFor({ timeout: 25_000 })
  assert.equal(await loc('#panel [data-outline-chapter]').count(), expected)
  const snapshot = await p.evaluate(async () => (await window.warraq.startup()).book.project)
  const ids = snapshot.chapters.map((c) => c.id)
  const last = ids.at(-1)
  const nearEnd = ids.at(-2)
  const slot = (id) => loc(`[data-reader-slot="${id}"]`)
  assert.equal(await loc('dialog[open]').count(), 0)

  await act('preview')
  const book = loc('#print .continuous-book')
  await book.waitFor()
  assert.equal(await loc('.reader-hierarchy details').count(), stress ? 4 : 3)
  assert.equal(await loc('[data-reader-slot]').count(), expected)
  await slot(ids[0]).locator('.proof-body').waitFor()
  assert.ok(await loc('.reader-slot .proof-body').count() < expected)
  assert.equal(await slot(last).locator('.proof-body').count(), 0, 'final chapter must be lazy')
  await screenshot('whole-book-reader')

  // Directly scroll (not a chapter button); the next chapter must appear in the same document.
  await loc('#print').evaluate((view, id) => {
    const next = document.getElementById('chapter-' + id)
    view.scrollBy(0, next.getBoundingClientRect().top - 100)
  }, ids[1])
  await slot(ids[1]).locator('.proof-body').waitFor()
  await loc('.reader-hierarchy details').last().locator('summary').click()
  await loc(`.reader-hierarchy [data-reader-jump="${nearEnd}"]`).click()
  await slot(nearEnd).locator('.proof-body').waitFor()
  await loc('#print').evaluate((view, id) => {
    const target = document.getElementById('chapter-' + id)
    view.scrollBy(0, target.getBoundingClientRect().top - 100)
  }, last)
  await slot(last).locator('.proof-body').waitFor()
  assert.ok(await p.evaluate(() => {
    const host = document.querySelector('#print')
    const s = host.querySelector('[data-reader-slot]:last-child').getBoundingClientRect()
    return s.bottom > host.getBoundingClientRect().top + 60 && s.top < innerHeight
  }))
  assert.equal(await p.evaluate(async () => (await window.warraq.startup()).book.project.active), ids[0],
    'scrolling never runs the writing editor or changes its active chapter')
  console.log('✓ Continuous reader scrolls across volumes and loads on demand; editor stays on its original chapter')

  // Export while scrolled to the final chapter, which must not change the default whole-book scope.
  await act('export')
  const pdfStart = performance.now()
  await act('pdf')
  await saved()
  const elapsed = Math.round(performance.now() - pdfStart)
  const full = await readFile(out.pdf)
  assert.equal(full.subarray(0, 5).toString(), '%PDF-')
  const pages = (full.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length
  assert.ok(pages >= expected + (stress ? 4 : 3), 'expected at least one page per chapter and volume cover; actual ' + pages)

  if (stress) {
    console.log('✓ Synthetic 100-chapter PDF:', pages, 'pages;', full.length, 'bytes;', elapsed, 'ms')
    if (shots) await copyFile(out.pdf, join(shots, 'stress-output.pdf'))
  } else {
  await act('export')
  await act('word-book')
  await saved()
  const w = unzipSync(await readFile(out.docx))
  const xml = strFromU8(w['word/document.xml'])
  assert.equal((xml.match(/<w:sectPr>/g) || []).length, 3)
  assert.match(xml, /المجلد ١[\s\S]+المجلد ٢[\s\S]+المجلد ٣/)
  assert.match(xml, /المراجعة والنسخة المحفوظة/)
  assert.match(xml, /كتاب الإيمان.*باب بيان الصلوات/)
  assert.match(xml, /<w:footnoteReference\b/)
  assert.ok(w['word/footnotes.xml'])
  const ack = xml.indexOf('إقرار بمصادر النصوص')
  assert.ok(ack > 0)
  assert.doesNotMatch(xml.slice(0, ack), /Tanzil Project|open-hadith-data/)
  assert.match(xml.slice(ack), /Tanzil Project/)
  assert.match(xml.slice(ack), /open-hadith-data/)
  console.log('✓ Whole-book PDF and DOCX contain all three volumes, chapters, notes and separate source acknowledgements')
  if (shots) {
    await copyFile(out.pdf, join(shots, 'whole-book.pdf'))
    await copyFile(out.docx, join(shots, 'whole-book.docx'))
  }

  await app.evaluate((_e, target) => { globalThis.__printTarget = target }, out.part)
  await act('export')
  await loc('.partial-exports summary').click()
  await act('pdf-chapter')
  await saved()
  const small = await readFile(out.part)
  const smallPages = (small.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length
  assert.ok(smallPages > 0 && smallPages < pages, 'partial export should only be produced on explicit request')
  assert.ok((await stat(out.part)).size < full.length)
  await act('write')
  await loc('#tab-file').click()
  await act('settings')
  await loc('dialog [name=citation-style]').selectOption('page')
  await loc('dialog button[type=submit]').click({ noWaitAfter: true })
  await loc('#tab-home[aria-selected=true]').waitFor()
  await loc('#panel [data-select-chapter]').filter({ hasText: 'الحديث كاملًا والمقتطف منه' }).click()
  const q = loc('#editor .quote-box.quote').first()
  await q.waitFor()
  const caption = await q.locator('figcaption').innerText()
  assert.match(caption, /ج ١ ص ٦/)
  assert.doesNotMatch(caption, /صحيح البخاري|حديث رقم|Tanzil Project|open-hadith-data/)
  await q.click()
  assert.equal(await loc('dialog[open]').count(), 0)
  await app.evaluate(() => { globalThis.__menuLabels = []; globalThis.__menuChoice = 'خصائص العنصر…' })
  await q.click({ button: 'right' })
  await loc('dialog .reading-only-text').waitFor()
  await p.keyboard.press('Escape')

  await act('preview')
  const proofQuote = loc('.proof-body .paper-quote .quoted-text').first()
  await proofQuote.waitFor()
  await proofQuote.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const s = window.getSelection()
    s.removeAllRanges()
    s.addRange(range)
  })
  await p.keyboard.press('Control+c')
  let copied = ''
  for (let i = 0; i < 30; i++) {
    copied = await app.evaluate(({ clipboard }) => clipboard.readText())
    if (copied.includes('open-hadith-data')) break
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  assert.match(copied, /إقرار بمصادر النصوص[\s\S]*open-hadith-data/)
  assert.match(copied, /\[…\]/)
  await act('source-ack')
  await loc('dialog a[href="https://tanzil.net/"]').waitFor()
  await p.keyboard.press('Escape')
  assert.deepEqual(launchResult.errors, [])
  console.log('✓ Citation options persist, Quran/date and hadith licence stay out of inline quotes, and left click never opens properties')
  }
} finally {
  await stop(app).catch(() => {})
  await rm(root, { recursive: true, force: true })
}
