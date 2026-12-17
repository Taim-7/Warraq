import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { docxFixture, sampleNaskh, sampleEnglish, sampleSecond, sampleNote, scanFixture, numberedWordFixture } from './document-fixture.mjs'
import { launch, stop } from './launch.mjs'

const directory = await mkdtemp(join(tmpdir(),'warraq-import-'))
const input = join(directory,'Arabic sample.docx')
const pdf = join(directory,'Arabic proof.pdf')
const wrong = join(directory,'Incomplete.docx')
const numbered = join(directory,'Numbered evidence.docx')
const numberedOriginal=numberedWordFixture()
const scan = join(directory,'Scan.pdf')
await writeFile(input, docxFixture())
await writeFile(numbered,numberedOriginal)
await writeFile(wrong, 'not an archive')
await writeFile(scan,scanFixture())
const original = await readFile(input)
let app, p
try {
  ;({app,page:p} = await launch(join(directory,'profile')))
  await app.evaluate(({dialog},cfg) => {
    globalThis.__openDocument = cfg.input
    dialog.showOpenDialog = async (_win,options) => {
      if (!options.filters[0]?.extensions.includes('docx')) throw new Error('Wrong file picker')
      if (globalThis.__openDocument === null) return {canceled:true,filePaths:[]}
      return {canceled:false,filePaths:[globalThis.__openDocument]}
    }
    dialog.showSaveDialog = async () => ({canceled:false,filePath:cfg.pdf})
  },{input,pdf})
  const loc = (s) => p.locator(s)
  const act = async (a) => {
    const s = `button[data-action="${a}"]:visible`, d = loc('dialog[open] ' + s)
    return ((await d.count()) ? d : loc(s)).first().click()
  }
  const waitForImport = async (title) => {
    const report = loc('dialog.document-import-report[open] h3')
    const failure = loc('dialog[open] h2').filter({hasText:'لم يتم الاستيراد'})
    // The app may return a failure dialog before its 45-second worker deadline.
    // Never wait out that result while checking only for the success selector.
    await report.or(failure).first().waitFor({timeout:55_000})
    if (await failure.isVisible()) assert.fail(title + ': ' + await loc('dialog[open]').innerText())
    assert.equal(await report.innerText(), title)
  }
  await loc('#welcome').waitFor()
  await act('import-document')
  await waitForImport('Arabic sample')
  await act('close')
  const arabic = loc('#editor p').filter({hasText:sampleNaskh})
  await arabic.waitFor()
  assert.equal(await arabic.getAttribute('dir'),'rtl')
  assert.equal(await loc('#editor h2').filter({hasText:sampleEnglish}).getAttribute('dir'),'ltr')
  assert.equal(await loc('#editor .call').count(),1)
  assert.deepEqual(await readFile(input),original)
  const snap = () => p.evaluate(async () => (await window.warraq.startup()).book)
  const fromWord = await snap()
  assert.deepEqual(fromWord.project.chapters.map(chapter => chapter.title), ['الفصل الأول',sampleSecond])
  assert.match(JSON.stringify(fromWord.section),new RegExp(sampleNote))
  await arabic.click()
  await p.keyboard.press('End')
  await p.keyboard.insertText(' هنا تعديل.')
  await loc('#saved[data-status=ok]').waitFor()
  await act('export')
  await act('pdf')
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:30_000})
  const savedPdf = await readFile(pdf)
  assert.equal(savedPdf.subarray(0,4).toString(),'%PDF')
  assert.equal((savedPdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length,3, 'two chapters and an end contents page, with no extra blank leaf')
  await app.evaluate((_e,file) => { globalThis.__openDocument=file },pdf)
  await loc('#tab-file').click()
  await act('import-document')
  await waitForImport('Arabic proof')
  await act('close')
  const fromPdf = await snap()
  assert.notEqual(fromPdf.project.id,fromWord.project.id)
  await loc('#editor .ProseMirror p[dir=rtl]').first().waitFor()
  const doc = JSON.stringify(fromPdf)
  const exactArabic = /قبل التوثيق نقرأ النص بعناية\. \[١\] هنا تعديل\./
  if (!exactArabic.test(doc)) {
    // On a failure, record only positions from this test's generated fixture.
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = getDocument({ data: new Uint8Array(savedPdf), useWorkerFetch: false, verbosity: 0 })
    try {
      const fixture = await task.promise
      for (let page = 1; page <= fixture.numPages; page++) {
        const { items } = await (await fixture.getPage(page)).getTextContent({disableNormalization:true})
        if (!items.some(r => 'str' in r && /التوثيق|تعديل/.test(r.str))) continue
        console.error('Synthetic PDF text geometry, page ' + page, JSON.stringify(items.filter(r => 'str' in r).map(r => ({s:r.str,x:r.transform[4],y:r.transform[5],h:r.height,d:r.dir,e:r.hasEOL}))))
      }
    } catch (e) { console.error('Could not read synthetic PDF geometry:', e.message) }
    finally { await task.destroy() }
  }
  assert.match(doc,exactArabic)
  assert.match(doc,/Mixed title/)
  assert.deepEqual(await readFile(pdf),savedPdf)
  await app.evaluate((_e,file) => { globalThis.__openDocument=file },wrong)
  await loc('#tab-file').click()
  await act('import-document')
  await loc('dialog h2').filter({hasText:'لم يتم الاستيراد'}).waitFor()
  assert.equal((await snap()).project.id,fromPdf.project.id)
  await act('close')
  await app.evaluate((_e,file) => { globalThis.__openDocument=file },scan)
  await loc('#tab-file').click()
  await act('import-document')
  await loc('dialog[open] p').filter({hasText:'تحتاج صفحات PDF المصوّرة إلى OCR'}).waitFor()
  assert.equal((await snap()).project.id,fromPdf.project.id)
  await act('close')
  await app.evaluate(() => { globalThis.__openDocument=null })
  await loc('#tab-file').click()
  await act('import-document')
  await loc('#toast').filter({hasText:'لم يُستورد أي ملف'}).waitFor()
  assert.equal(await loc('dialog[open]').count(),0)
  assert.equal((await snap()).project.id,fromPdf.project.id)
  assert.equal(await p.evaluate(async () => (await window.warraq.shelf()).length),2)
  await app.evaluate((_e,file)=>{globalThis.__openDocument=file},numbered)
  await loc('#tab-file').click()
  await act('import-document')
  await waitForImport('Numbered evidence')
  await loc('dialog[open]').filter({hasText:'أصبحت علامات القوائم المدعومة نصًا قابلًا للتحرير'}).waitFor()
  await loc('dialog[open]').filter({hasText:'تعذّر استعادة بعض علامات القوائم'}).waitFor()
  await act('close')
  const evidence=loc('#editor p').filter({hasText:'الدليل الأول'})
  assert.equal(await evidence.textContent(),'1. الدليل الأول')
  assert.equal(await evidence.getAttribute('dir'),'rtl')
  assert.equal(await loc('#editor p').filter({hasText:'The second detail'}).textContent(),'1.b) The second detail')
  assert.deepEqual(await readFile(numbered),Buffer.from(numberedOriginal))
  assert.equal(await p.evaluate(async () => (await window.warraq.shelf()).length),3)
  console.log('✓ Actual desktop DOCX and PDF import create independent editable Arabic drafts; Word footnote, H1/H2, exact original files, no-blank-chapter, failed import, scan help and cancellation isolated; native list labels remain editable with disclosure.')
} finally {
  await stop(app).catch(() => {})
  await rm(directory,{recursive:true,force:true})
}
