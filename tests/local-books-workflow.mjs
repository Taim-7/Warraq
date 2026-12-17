import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { launch, stop } from './launch.mjs'

const dir = await mkdtemp(join(tmpdir(), 'warraq-imported-index-'))
const input = join(dir, 'source.txt'), output = join(dir, 'book.docx')
const exact = 'المَقطعُ يَذكُر الفِهرس للتجربة.'
await writeFile(input, exact + '\n\nالمقطع الثاني.')
let app
try {
  const run = await launch(join(dir, 'profile'))
  app = run.app
  const p = run.page, loc = s => p.locator(s)
  const action = a => loc(`[data-action="${a}"]:visible`).first().click()
  const field = n => loc(`dialog [name="${n}"]`)
  const submit = () => loc('dialog button[type="submit"]:visible').click()
  await app.evaluate(({ dialog, shell }, { input, output }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [input] })
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: output })
    shell.openExternal = async url => { globalThis.localBooksFixtureLink = url }
  }, { input, output })
  await loc('#welcome').waitFor()
  await action('new')
  await field('title').fill('مصادر الاختبار')
  await submit()
  await loc('#title').filter({ hasText: 'مصادر الاختبار' }).waitFor()
  await loc('#tab-insert').click()
  await action('sources')
  await loc('[data-source-tab="local"]').click()
  await loc('#source-results').filter({hasText:'لا كتب هنا بعد'}).waitFor()
  await action('import-local-book')
  await field('author').fill('مؤلف محلي')
  await field('title').fill('كتاب تجريبي')
  await field('edition').fill('الطبعة الأولى')
  await submit()
  await loc('#source-results .source-hit').first().waitFor()
  assert.ok(await field('local-edition').inputValue())
  await field('source-query').fill('الفهرس')
  await loc('#source-count').filter({ hasText: 'نتيجة واحدة' }).waitFor()
  await loc('#source-results .source-hit').click()
  await loc('#source-detail').filter({ hasText: 'الطبعة الأولى' }).waitFor()
  assert.equal(await loc('dialog [name=presentation][value=inline]').isChecked(), true)
  const selectedWords = 'يَذكُر الفِهرس'
  const startOfWords = exact.indexOf(selectedWords)
  const source = loc('#hadith-text')
  assert.equal(await source.inputValue(), exact)
  await source.focus()
  await source.evaluate((el, [start,end]) => {
    el.setSelectionRange(start,end)
    el.dispatchEvent(new Event('select'))
  }, [startOfWords, startOfWords + selectedWords.length])
  assert.ok(await p.evaluate(() => {
    const tray = document.querySelector('.source-insert-tray').getBoundingClientRect()
    const modal = document.querySelector('#modal').getBoundingClientRect()
    const selected = document.querySelector('[name=presentation]:checked').getBoundingClientRect()
    return selected.top >= modal.top && selected.bottom <= tray.bottom && tray.bottom <= modal.bottom + 1
  }), 'format choices remain above the sticky insertion buttons when selecting a source')
  if (process.env.WARRAQ_SCREENSHOTS) {
    await loc('#toast').waitFor({state:'hidden', timeout:5800})
    await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'imported-edition-excerpt.png'),animations:'disabled'})
  }
  await loc('#insert-excerpt').click()
  const quote = loc('#editor [data-warraq-source-quote]')
  await quote.waitFor()
  const payload = JSON.parse(await quote.getAttribute('data-warraq-source-quote'))
  assert.equal(payload.text, selectedWords)
  assert.deepEqual(payload.origin.excerpt, { start:startOfWords, end:startOfWords + selectedWords.length, length:exact.length })
  await loc('#saved[data-status="ok"]').waitFor()
  await loc('#tab-insert').click()
  await action('sources')
  await loc('[data-source-tab="local"]').click()
  await loc('#source-results .source-hit').first().waitFor()
  const local = field('local-edition')
  await local.selectOption({ index: 1 })
  await action('remove-local-book')
  await submit()
  await loc('#source-results').filter({ hasText: 'لا كتب هنا بعد' }).waitFor()
  await p.keyboard.press('Escape')
  assert.deepEqual(JSON.parse(await quote.getAttribute('data-warraq-source-quote')), payload)
  await action('export')
  await action('word-book')
  await loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor()
  const out = unzipSync(await readFile(output))
  assert.match(strFromU8(out['word/footnotes.xml']), /كتاب تجريبي.*الطبعة الأولى.*مقتطف من النص/s)
  await loc('#tab-file').click()
  await loc('#ribbon-file [data-action=settings]').click()
  await field('locale').selectOption('en')
  await loc('dialog button[type=submit]').click({ noWaitAfter: true })
  await p.getByRole('tab', { name: 'Home', exact: true }).waitFor()
  assert.equal(await loc('#editor .ProseMirror').evaluate(el => getComputedStyle(el).direction), 'rtl')
  await loc('#tab-insert').click()
  await action('sources')
  await p.getByRole('button', { name: 'Imported books', exact: true }).click()
  await p.getByRole('button', { name: 'Add a plain-text book…', exact: true }).waitFor()
  await loc('#source-results').filter({ hasText: 'No books here yet' }).waitFor()
  assert.equal(await app.evaluate(() => globalThis.localBooksFixtureLink), undefined)
  assert.deepEqual(run.errors, [])
  console.log('✓ Imported local edition, searched unvocalized Arabic, verified exact inline text in editor and DOCX footnote after de-indexing without opening a browser.')
} finally {
  await stop(app)
  await rm(dir, { recursive: true, force: true })
}
