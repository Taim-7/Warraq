import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, copyFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { unzipSync, strFromU8 } from 'fflate'
import { launch, stop } from './launch.mjs'

const root = await mkdtemp(join(tmpdir(), 'warraq-04-'))
const profile = join(root, 'profile')
const out = {
  docx: join(root, 'Warraq04-excerpt.docx'),
  pdf: join(root, 'Warraq04-excerpt.pdf'),
  json: join(root, 'Warraq04-excerpt.warraq.json'),
}
const shots = process.env.WARRAQ_SCREENSHOTS
await mkdir(profile)
if (shots) await mkdir(shots, { recursive: true })
let app, p, errors
const loc = (s) => p.locator(s)
const action = async (s) => {
  const selector = `button[data-action="${s}"]:visible`
  const local = loc('dialog[open] ' + selector).first()
  return (await local.count() ? local : loc(selector).first()).click()
}
const input = (n) => loc(`dialog [name="${n}"]`)
const shot = (n) => shots ? p.screenshot({ path: join(shots, n + '.png') }) : Promise.resolve()
const toast = (s) => loc('#toast').filter({ hasText: s }).waitFor()
const saved = () => loc('#saved[data-status=ok]').waitFor()
async function patchPickers() {
  await app.evaluate(({ dialog, clipboard, Menu }, out) => {
    Menu.prototype.popup = function (opts = {}) {
      const item = this.items.find((i) => i.label === 'خصائص العنصر…')
      item?.click(item, opts.window, {})
      opts.callback?.()
    }
    clipboard.writeText('هذا نص ألصق من الحافظة.')
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [out.json] })
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled: false, filePath: out[opts.filters[0].extensions[0]],
    })
  }, out)
}

try {
  ;({ app, page: p, errors } = await launch(profile))
  await patchPickers()
  await p.setViewportSize({ width: 1300, height: 870 })
  await loc('#welcome h1').waitFor()
  await action('sample')
  await action('sample-translation')
  await loc('.translation-example [lang=en]').waitFor()
  assert.match(await loc('.translation-example [lang=ar]').innerText(), /سؤالًا واحدًا/)
  assert.equal(await loc('[role=tab]:visible').count(), 0)
  await shot('translation-example')
  await action('sample')
  await action('sample-manuscript')
  await loc('#title').filter({ hasText: 'دفتر الفوائد' }).waitFor({ timeout: 15_000 })
  assert.equal(await loc('[data-outline-chapter]').count(), 13)
  assert.equal(await loc('.vol-label').count(), 3)
  assert.equal(await loc('#editor .call').count(), 1)
  await loc('#panel [data-select-chapter]').filter({ hasText: 'الحديث كاملًا والمقتطف منه' }).click()
  await loc('#editor figure.quote-box').last().waitFor()
  const existing = loc('#editor figure.quote-box')
  assert.equal(await existing.count(), 2)
  assert.match(await existing.first().innerText(), /مقتطف من الحديث[\s\S]*\[…\]/)
  assert.match(await existing.last().innerText(), /صحيح مسلم.*رقم الطبعة ٨/)
  await loc('#tab-layout').click()
  await loc('#ribbon-paper').selectOption('A4')
  await saved()
  assert.match(await loc('#layout-id').innerText(), /A4/)
  await loc('#ribbon-layout [data-action=volumes]').click()
  assert.equal(await loc('.volume-range').count(), 3)
  await shot('three-volume-demo')
  await p.keyboard.press('Escape')

  // Check the layout at the actual allowed minimum and navigate like an Arabic Word user.
  await p.setViewportSize({ width: 760, height: 650 })
  await loc('#tab-file').focus()
  await p.keyboard.press('ArrowLeft')
  assert.equal(await loc('#tab-home').getAttribute('aria-selected'), 'true')
  await p.keyboard.press('F6')
  await loc('#editor .ProseMirror:focus').waitFor()
  await p.keyboard.press('F6')
  assert.equal(await loc('#tab-home:focus').count(), 1)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  for (const id of ['phrase-prayer', 'phrase-prayer-full', 'phrase-mercy', 'phrase-pleased', 'first-line-indent', 'paragraph-indent-more', 'paragraph-indent-less']) {
    const b = await loc(`[data-action="${id}"]`).boundingBox()
    assert.ok(b && b.x >= 0 && b.x + b.width <= 760, id + ' is visible at minimum width')
  }
  await shot('home-ribbon-760')
  await p.setViewportSize({ width: 1300, height: 870 })
  const last = loc('#editor .ProseMirror > p').last()
  await last.click()
  await loc('#ribbon-home [data-action=paste]').focus()
  await p.keyboard.press('Space')
  await last.filter({ hasText: 'هذا نص ألصق من الحافظة.' }).waitFor()
  await last.click()
  await p.keyboard.press('End')
  await p.keyboard.insertText(' ')
  await p.keyboard.insertText('النبي')
  await p.keyboard.press('Shift+Home')
  await action('phrase-prayer')
  assert.match(await last.innerText(), /النبي ﷺ/)
  await p.keyboard.insertText(' قال الباحث')
  await action('phrase-mercy')
  await p.keyboard.insertText(' وقال الصحابي')
  await action('phrase-pleased')
  assert.match(await last.innerText(), /قال الباحث رحمه الله وقال الصحابي رضي الله عنه/)
  await action('undo')
  assert.doesNotMatch(await last.innerText(), /رضي الله عنه$/)
  await action('redo')
  assert.match(await last.innerText(), /رضي الله عنه$/)
  await action('find')
  await loc('#panel [name=find]').fill('الباحث رحمه الله')
  await loc('#find-results button').first().click()
  assert.equal(await p.evaluate(() => window.getSelection().toString()), 'الباحث رحمه الله')
  await action('bold')
  await action('find')
  await loc('#panel [name=find]').fill('قال الباحث رحمه الله')
  await loc('#find-results button').first().click()
  assert.equal(await p.evaluate(() => window.getSelection().toString()), 'قال الباحث رحمه الله')
  await shot('home-ribbon')

  await loc('#tab-insert').click()
  await action('sunnah')
  await loc('[data-collection="muslim"]').click()
  await input('source-query').fill('٨')
  await loc('[data-result="muslim:8"]').waitFor()
  await loc('#source-next').click()
  await loc('#source-count').filter({ hasText: 'عرض ٣٦' }).waitFor()
  const kitab = input('source-book').locator('option').filter({ hasText: /^كتاب الإيمان$/ })
  const value = await kitab.getAttribute('value')
  await input('source-book').selectOption(value)
  await loc('[data-result="muslim:8"]').click()
  assert.ok(await loc('.source-hit').count() < 35)
  const hadith = loc('#hadith-text')
  const canonical = await hadith.inputValue()
  const phrase = 'يسأل عن الإسلام'
  assert.ok(canonical.includes(phrase))
  assert.notEqual(await hadith.getAttribute('readonly'), null)
  assert.ok(await loc('#insert-excerpt').isDisabled())
  assert.match(await loc('#source-detail').innerText(), /رقم الطبعة ٨.*دار الطباعة العامرة/)
  await hadith.focus()
  // Set the starting caret (not the selection), then use the real RTL keyboard selection.
  const at = canonical.indexOf(phrase)
  await hadith.evaluate((el, i) => el.setSelectionRange(i, i), at)
  for (let i = 0; i < phrase.length; i++) await p.keyboard.press('Shift+ArrowLeft')
  assert.deepEqual(await hadith.evaluate((el) => [el.selectionStart, el.selectionEnd]), [at, at + phrase.length])
  await loc('#insert-excerpt:enabled').waitFor()
  assert.equal(await loc('dialog [name=presentation][value=inline]').isChecked(), true)
  await shot('muslim-excerpt')
  await loc('dialog [name=presentation][value=box]').check()
  await loc('#insert-excerpt').click()
  const text = loc('#editor figure.quote-box .quoted-text').filter({ hasText: '[…] ' + phrase + ' […]' })
  await text.waitFor()
  const stored = JSON.parse(await text.locator('..').getAttribute('data-warraq-box'))
  assert.equal(stored.text, phrase, 'ellipsis must not change the quotation')
  assert.equal(stored.origin.kind, 'muslim')
  assert.equal(stored.origin.record, 'muslim:8')
  assert.deepEqual(stored.origin.excerpt, { start: at, end: at + phrase.length, length: canonical.length })
  await text.click()
  assert.equal(await loc('dialog[open]').count(), 0)
  await text.click({ button: 'right' })
  assert.equal(await loc('dialog [name=text]').count(), 0)
  assert.match(await loc('.reading-only-text').innerText(), /\[…\].*يسأل عن الإسلام.*\[…\]/)
  await p.keyboard.press('Escape')
  await saved()

  // A structurally valid but tampered project cannot acquire an incorrect attribution.
  const altered = await p.evaluate(async (marked) => {
    const book = (await window.warraq.startup()).book
    const quote = book.section.doc.content.find((n) => n.attrs?.id === marked)
    quote.attrs.text += ' كلمة'
    try {
      await window.warraq.save(book.project, [book.section])
      return false
    } catch (error) {
      return String(error).includes('Hadith text does not match')
    }
  }, stored.id)
  assert.equal(altered, true)

  // Exercise native clipboard: text generated from an immutable quote includes the omissions.
  await loc('#editor .ProseMirror > p').last().click()
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Control+c')
  let clipboardText = ''
  const copiedExcerpt = /\[…\].*يسأل عن الإسلام.*\[…\]/s
  for (let i = 0; i < 30; i++) {
    clipboardText = await app.evaluate(({ clipboard }) => clipboard.readText())
    if (copiedExcerpt.test(clipboardText)) break
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  assert.match(clipboardText, copiedExcerpt)
  const html = await text.locator('..').getAttribute('data-warraq-box')
  assert.ok(html.includes('"excerpt"'))
  await action('preview')
  await loc('.proof-body .quoted-text').filter({ hasText: '[…] ' + phrase + ' […]' }).waitFor()
  assert.equal(await loc('#ribbon').isVisible(), false)
  await shot('proof-excerpt')
  await action('pdf')
  await toast('حُفظت النسخة')
  assert.equal((await readFile(out.pdf)).subarray(0, 5).toString(), '%PDF-')
  await action('write')
  await action('export')
  await loc('.partial-exports summary').click()
  await action('word-volume')
  await toast('حُفظت النسخة')
  const word = strFromU8(unzipSync(await readFile(out.docx))['word/document.xml'])
  assert.match(word, /\[…\] يسأل عن الإسلام \[…\]/)
  assert.match(word, /المجلد ٢/)
  assert.match(word, /مقتطف من الحديث/)
  assert.match(word, /open-hadith-data/)
  assert.doesNotMatch(word, /اختبر ترتيبك/)
  await action('backup')
  await toast('حُفظت النسخة')
  const backup = await readFile(out.json, 'utf8')
  assert.ok(backup.includes('"excerpt"'))
  assert.ok(backup.includes('open-hadith-data'))
  const bad = JSON.parse(backup)
  const node = bad.sections.flatMap((s) => s.doc.content).find((n) => n.attrs?.id === stored.id)
  node.attrs.origin.excerpt.length++
  await writeFile(out.json, JSON.stringify(bad), 'utf8')
  await loc('#tab-file').click()
  await action('restore')
  await toast('تعذّرت العملية')
  assert.equal(await text.count(), 1)
  await writeFile(out.json, backup, 'utf8')
  await action('restore')
  await toast('فُتحت نسخة مستقلة')
  assert.equal(await text.count(), 1)

  if (shots) {
    await copyFile(out.pdf, join(shots, 'ribbon-proof.pdf'))
    await copyFile(out.docx, join(shots, 'ribbon-reviewed-volume.docx'))
  }
  console.log('✓ Arabic Office-style ribbon, 760 px layout, physical RTL keyboard, phrases, Find, paste, 3-volume manuscript and translation example')
  console.log('✓ Sahih Muslim lookup, exact selected excerpt, locked citation, tampered save/restore rejection and real PDF/Word')
  await stop(app)
  assert.deepEqual(errors, [])
  app = undefined
  ;({ app, page: p, errors } = await launch(profile))
  await patchPickers()
  await loc('#title').filter({ hasText: 'دفتر الفوائد' }).waitFor()
  await loc('#editor .quoted-text').filter({ hasText: '[…] ' + phrase + ' […]' }).waitFor()
  await loc('#tab-view').click()
  await action('sample')
  await action('sample-performance')
  await loc('#title').filter({ hasText: 'كتاب اصطناعي لاختبار الأداء' }).waitFor({ timeout: 30_000 })
  assert.equal(await loc('[data-outline-chapter]').count(), 100)
  assert.equal(await loc('.vol-label').count(), 4)
  const total = await p.evaluate(async () =>
    (await window.warraq.startup()).book.project.chapters.reduce((n, row) => n + row.words, 0),
  )
  assert.ok(total >= 250_000 && total < 260_000, 'actual workload ' + total)
  const mounted = await loc('#editor .ProseMirror > p').count()
  assert.ok(mounted > 70 && mounted < 100, 'only an active chapter is mounted')
  assert.deepEqual(errors, [])
  console.log('✓ Restart preserves the exact selection. The in-app performance example opens 100 chapters / ' + total + ' words, mounting only one chapter.')
} finally {
  await stop(app).catch(() => {})
  await rm(root, { recursive: true, force: true })
}
