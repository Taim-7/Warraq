import assert from 'node:assert/strict'
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { strFromU8, unzipSync } from 'fflate'
import { launch, stop } from './launch.mjs'

const testRoot = await mkdtemp(join(tmpdir(), 'warraq-desktop-test-'))
const profile = join(testRoot, 'test-profile')
const fixture = join(testRoot, 'رسم.png')
await mkdir(profile)
await copyFile('dist/app/icon.png', fixture)
const out = {
  docx: join(testRoot, 'طبعة.docx'),
  pdf: join(testRoot, 'قراءة.pdf'),
  json: join(testRoot, 'نسخة.warraq.json'),
}
const shots = process.env.WARRAQ_SCREENSHOTS
if (shots) await mkdir(shots, { recursive: true })
let app, p, errors
function loc(selector) {
  return p.locator(selector)
}
async function act(name) {
  if (name === 'insert') return loc('#tab-insert').click()
  const command = loc(`button[data-action="${name}"]:visible`).first()
  if (!(await command.count())) {
    const tab = { undo: 'home', ltr: 'home', new: 'file', 'new-chapter': 'insert', 'split-chapter': 'layout' }[name]
    if (tab) await loc('#tab-' + tab).click()
  }
  return command.click()
}
const field = (name) => loc(`dialog form [name="${name}"]`)
const submit = () => loc('dialog button[type=submit]').click()
const waitSave = () => loc('#saved[data-status=ok]').waitFor()
const shot = (name) => (shots ? p.screenshot({ path: join(shots, name + '.png') }) : Promise.resolve())
async function paths() {
  await app.evaluate(
    ({ dialog, Menu }, { fixture, out }) => {
      Menu.prototype.popup = function (opts = {}) {
        const item = this.items.find((i) => i.label === 'خصائص العنصر…')
        item?.click(item, opts.window, {})
        opts.callback?.()
      }
      // Headless dialog automation has no OS picker. Inject just the chosen paths through
      // Electron's main process. IPC, file validation, storage, workers and PDF remain real.
      dialog.showOpenDialog = async (_window, options) => {
        const files = options.filters?.[0].extensions.includes('json') ? [out.json] : [fixture]
        return { canceled: false, filePaths: files }
      }
      dialog.showSaveDialog = async (_window, options) => ({
        canceled: false,
        filePath: out[options.filters[0].extensions[0]],
      })
    },
    { fixture, out },
  )
}
function openRecent() {
  return loc('#title').filter({ hasText: 'الكتاب التجريبي' }).waitFor()
}
try {
  ;({ app, page: p, errors } = await launch(profile))
  await paths()
  await p.setViewportSize({ width: 1360, height: 920 })
  await loc('#welcome h1').waitFor()
  assert.equal(await p.evaluate(() => typeof window.require), 'undefined')
  assert.equal(await p.evaluate(() => typeof window.process), 'undefined')
  assert.ok(
    await app.evaluate(({ BrowserWindow }) => {
      const prefs = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
      return prefs.contextIsolation && !prefs.nodeIntegration && prefs.sandbox
    }),
  )
  await p.evaluate(() => document.fonts.ready)
  await shot('desktop-welcome')
  await act('new')
  await loc('[data-cover-template=study]').click()
  await field('title').fill('الكتاب التجريبي')
  await field('author').fill('أسامة')
  await field('subtitle').fill('مقدمة وثلاثة أصول')
  await loc('[data-cover-color="#632e39"]').click()
  assert.equal(await loc('#cover-preview .cover-name').innerText(), 'الكتاب التجريبي')
  await act('choose-cover')
  await loc('#cover-preview .user-cover img[data-ready=yes]').waitFor()
  await act('clear-cover')
  assert.equal(await loc('#cover-preview .user-cover').count(), 0)
  await shot('desktop-setup')
  await submit()
  await openRecent()
  await loc('#editor .ProseMirror:focus').waitFor()
  assert.equal(await loc('#editor h1').innerText(), 'المقدمة')
  await p.keyboard.insertText('هذه مقدمة في القراءة. ')
  await loc('#editor p').filter({ hasText: 'هذه مقدمة' }).waitFor()
  await loc('#tab-insert').click()
  await act('insert-quran')
  await act('manual-quran')
  await field('source').fill('طه')
  await field('locator').fill('١١٤')
  await field('text').fill('وَقُلْ رَبِّ زِدْنِي عِلْمًا')
  await loc('dialog [name=presentation][value=box]').check()
  await field('align').selectOption('end')
  await submit()
  await loc('#editor .quran[data-align=end]').waitFor()
  assert.match(await loc('#editor .quran figcaption').innerText(), /سورة طه.*١١٤/)
  await loc('#editor .quran').click({ button: 'right' })
  assert.equal(await field('text').inputValue(), 'وَقُلْ رَبِّ زِدْنِي عِلْمًا')
  await field('align').selectOption('center')
  await submit()
  await loc('#editor .quran[data-align=center]').waitFor()
  await loc('#editor .quran').click({ button: 'right' })
  await loc('[data-move="-1"]').click()
  assert.equal(
    await loc('#editor .ProseMirror > *')
      .nth(1)
      .evaluate((el) => el.classList.contains('quran')),
    true,
  )
  await act('undo')
  assert.equal(
    await loc('#editor .ProseMirror > *')
      .nth(2)
      .evaluate((el) => el.classList.contains('quran')),
    true,
  )
  console.log(
    '✓ Desktop setup creates an introduction; cover customization/import and editable, movable Quran box',
  )
  await loc('#editor p').first().click()
  await p.keyboard.press('End')
  await p.keyboard.press('Control+Alt+f')
  await field('kind').selectOption('book')
  await field('source').fill('كتاب القراءة')
  await field('page').fill('23')
  await submit()
  assert.equal(await loc('#editor .call').innerText(), '[١]')
  await act('insert')
  await act('insert-quote')
  await field('text').fill('نصّ منقول في مثال الاختبار.')
  await field('source').fill('المصدر المحرّر')
  await field('locator').fill('ص ٢٤')
  await loc('dialog [name=presentation][value=box]').check()
  await field('place').selectOption('end')
  await submit()
  await loc('#editor .quote-box.quote').waitFor()
  await act('insert')
  await act('insert-picture')
  await act('select-picture')
  await loc('#picture-mini img[data-ready=yes]').waitFor()
  await field('caption').fill('رسم يرافق النص')
  await field('alt').fill('رسم كتاب')
  await field('width').selectOption('45')
  await field('place').selectOption('end')
  await submit()
  await loc('#editor .picture[data-width="45"] img[data-ready=yes]').waitFor()
  assert.equal(await loc('#editor .picture img').getAttribute('alt'), 'رسم كتاب')
  await loc('#editor p').last().click()
  await act('ltr')
  await loc('#editor .ProseMirror:focus').waitFor()
  await p.keyboard.insertText('English beside Arabic')
  await loc('#editor p[dir=ltr]').filter({ hasText: 'English beside Arabic' }).waitFor()
  await loc('[data-tab=quotes]').click()
  assert.equal(await loc('.quote-row').count(), 2)
  await loc('.quote-row').first().click()
  await loc('#editor figure:focus').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await shot('desktop-writing')
  await loc('#tab-layout').click()
  await act('page-margins')
  await loc('[data-property=trim]').selectOption('A4')
  await loc('[data-property=margin]').fill('24')
  await waitSave()
  await loc('[data-tab=outline]').click()
  await act('new-chapter')
  await field('heading').fill('الفصل الثاني')
  await submit()
  await loc('#editor h1').filter({ hasText: 'الفصل الثاني' }).waitFor()
  await loc('#editor .ProseMirror:focus').waitFor()
  await p.keyboard.insertText('نص مستقل للنشر في مجلد منفصل.')
  await waitSave()
  await act('new-chapter')
  await field('heading').fill('الفصل الثالث')
  await submit()
  await loc('#editor h1').filter({ hasText: 'الفصل الثالث' }).waitFor()
  await loc('#editor .ProseMirror:focus').waitFor()
  await p.keyboard.insertText('... وجملة أخرى في الفصل الأخير.')
  await waitSave()
  await act('volumes')
  await field('count').fill('2')
  await loc('#suggest-volumes').click()
  assert.equal(await loc('.volume-range').count(), 2)
  await loc('dialog [data-action=close]').first().click()
  assert.equal(await loc('.vol-label').count(), 0)
  await act('volumes')
  await loc('[data-boundary]').nth(1).check()
  await shot('desktop-volumes')
  await submit()
  await loc('.vol-label').first().waitFor()
  assert.equal(await loc('.vol-label').count(), 2)
  assert.equal(await loc('#editor h1').count(), 1)
  console.log(
    '✓ Quotations, local images, native note shortcut, explicit LTR, layout and reversible volume suggestion',
  )
  await loc('[data-select-chapter]').filter({ hasText: 'المقدمة' }).click()
  await loc('#editor .quran').waitFor()
  await act('preview')
  await loc('.proof-body .quran').waitFor()
  assert.equal(await loc('#workbench').isVisible(), false)
  assert.equal(await loc('.proof-body .picture img').getAttribute('alt'), 'رسم كتاب')
  await loc('.proof-body img[data-ready=yes]').waitFor()
  assert.match(await loc('.paper-volume').first().innerText(), /المجلد ١/)
  await shot('desktop-reader')
  await act('pdf')
  await loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor()
  const pdf = await readFile(out.pdf)
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  assert.ok(pdf.length > 13000)
  await act('write')
  await act('export')
  await loc('.partial-exports summary').click()
  await act('word-volume')
  await loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor()
  const vol = unzipSync(await readFile(out.docx))
  const xml = strFromU8(vol['word/document.xml'])
  assert.match(xml, /وَقُلْ رَبِّ زِدْنِي عِلْمًا/)
  assert.match(xml, /المجلد ١/)
  assert.match(xml, /English beside Arabic/)
  assert.match(xml, /<w:footnoteReference\b/)
  assert.match(xml, /رسم كتاب/)
  assert.doesNotMatch(xml, /نص مستقل للنشر/)
  const notes = strFromU8(vol['word/footnotes.xml'])
  assert.match(notes, /كتاب القراءة، ص ٢٣/)
  await act('export')
  await act('word-book')
  await loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor()
  const full = unzipSync(await readFile(out.docx))
  assert.match(strFromU8(full['word/document.xml']), /نص مستقل للنشر/)
  console.log(
    '✓ Reader separates reading and editing; real desktop PDF and selected-volume/full-book Word exports',
  )
  await loc('[data-tab=outline]').click()
  await loc('#editor p').first().click()
  await act('split-chapter')
  await field('split-title').fill('بقية المقدمة')
  await submit()
  await loc('#editor h1').filter({ hasText: 'بقية المقدمة' }).waitFor()
  await loc('#editor .quran').waitFor()
  assert.equal(await loc('#editor .picture').count(), 1)
  assert.equal(await loc('#editor .call').count(), 0)
  await act('backup')
  await loc('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor()
  const backup = JSON.parse(await readFile(out.json, 'utf8'))
  assert.equal(backup.sections.length, 4)
  assert.match(JSON.stringify(backup.sections[0]), /كتاب القراءة/)
  assert.equal(backup.project.chapters[1].title, 'بقية المقدمة')
  assert.equal(backup.project.layout.margin, 24)
  assert.equal(backup.project.starts.length, 1)
  assert.equal(backup.images.length, 1)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(830, 685))
  await p.setViewportSize({ width: 830, height: 685 })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot('desktop-narrow')
  const folder = join(profile, 'manuscripts-v2', 'books')
  assert.equal((await readdir(folder)).length, 1)
  const oldErrors = errors
  await stop(app)
  app = undefined
  assert.deepEqual(oldErrors, [])
  ;({ app, page: p, errors } = await launch(profile))
  await paths()
  await openRecent()
  assert.match(await loc('#editor .quran').innerText(), /زِدْنِي/)
  await loc('#editor .picture img[data-ready=yes]').waitFor()
  await act('library')
  await act('restore')
  await loc('#toast').filter({ hasText: 'فُتحت نسخة مستقلة' }).waitFor()
  assert.equal((await readdir(folder)).length, 2)
  assert.equal(await loc('#editor .quran').count(), 1)
  assert.deepEqual(errors, [])
  if (shots) {
    await copyFile(out.pdf, join(shots, 'test-reading.pdf'))
    await copyFile(out.docx, join(shots, 'test-export.docx'))
  }
  console.log(
    '✓ Tight window layout, successful close/restart, unchanged original and independent backup restore',
  )
} finally {
  await stop(app).catch(() => {})
  await rm(testRoot, { recursive: true, force: true })
}
