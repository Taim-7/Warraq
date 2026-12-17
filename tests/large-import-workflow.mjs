import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { zipSync, unzipSync } from 'fflate'
import { docxFixture, xmlFixture, sampleNote } from './document-fixture.mjs'
import { launch, stop } from './launch.mjs'

const directory = await mkdtemp(join(tmpdir(),'warraq-long-import-'))
const word = join(directory, 'Long bilingual Word draft.docx')
const pdf = join(directory, 'Long bilingual PDF draft.pdf')
const pages = Number(process.env.WARRAQ_IMPORT_PAGES || '520')
assert.ok(Number.isInteger(pages) && pages >= 520 && pages <= 1200)
const paragraphs = 6000
const phrase = 'هذا نص عربي تجريبي لكتاب طويل، بقي للتدقيق والتصحيح ومراجعة ترتيب الفصول والفقرات. English 123 with notes.'
const heading = 'الفصل الطويل: نص للتحرير'
const tail = 'خاتمة النص — آخر فقرة في الملف 6000.'
const pdfLine = 'هذا سطر عربي للتحرير والتدقيق.'
const cartesian = (p) => `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:bCs/><w:i/></w:rPr><w:t>${phrase} ${p}</w:t></w:r></w:p>`
const sha = async (path) => {
  const hash = createHash('sha256')
  for await (const data of createReadStream(path)) hash.update(data)
  return hash.digest('hex')
}
let app, page
try {
  const accepted = unzipSync(docxFixture(xmlFixture(
    '<w:p><w:pPr><w:pStyle w:val="MyTitle"/></w:pPr><w:r><w:t>' + heading + '</w:t></w:r></w:p>' +
    Array.from({length:paragraphs},(_,i) => cartesian(i+1)).join('') +
    '<w:p><w:r><w:t>' + tail + '</w:t><w:footnoteReference w:id="1"/></w:r></w:p>',
  )))
  // Deliberately ignored asset reaches the old 48 MiB package limit (stored,
  // not expanded during import). Original paragraphs and marks are genuine XML.
  const bytes = zipSync({...accepted,'word/media/ignored-test-attachment.bin':[new Uint8Array(50*1024*1024),{level:0}]},{level:6})
  assert.ok(bytes.length > 48*1024*1024)
  await writeFile(word,bytes)
  const wordDigest = await sha(word)
  const test = await launch(join(directory,'profile'))
  ;({app,page}=test)
  await page.setViewportSize({width:760,height:550})
  const font = async subset => (await readFile(new URL(
    '../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-' + subset + '-400-normal.woff2',
    import.meta.url,
  ))).toString('base64')
  await app.evaluate(async ({BrowserWindow,dialog},{word,pdf,pages,pdfLine,arabic,latin}) => {
    const fs=process.getBuiltinModule('node:fs/promises')
    globalThis.__testChoice = word
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[globalThis.__testChoice]})
    const proof=new BrowserWindow({show:false})
    try {
      const sheet = i => `<section><p dir=rtl>${pdfLine}</p><p dir=ltr>Proof page ${i} of ${pages}.</p></section>`
      const base = `<meta charset=utf-8><style>@font-face{font-family:Arabic;src:url(data:font/woff2;base64,${arabic}) format('woff2')}@font-face{font-family:Latin;src:url(data:font/woff2;base64,${latin}) format('woff2')}body{font:20px Arabic,Latin} section:not(:last-child){break-after:page} section{break-inside:avoid}</style>`
      // Keep Windows data URLs small; insert generated synthetic elements after load.
      await proof.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(base))
      await proof.webContents.executeJavaScript(`(async () => {
        document.body.innerHTML = ${JSON.stringify(Array.from({length:pages},(_,i)=>sheet(i+1)).join(''))}
        const faces = await Promise.all([document.fonts.load('20px Arabic','هذا طويل'),document.fonts.load('20px Latin','123')])
        if (faces.some(group => !group.length || group.some(face => face.status !== 'loaded'))) throw new Error('Synthetic PDF fonts did not load')
        await document.fonts.ready
      })()`)
      await fs.writeFile(pdf,await proof.webContents.printToPDF({}))
    } finally { proof.destroy() }
  }, {word,pdf,pages,pdfLine,arabic:await font('arabic'),latin:await font('latin')})
  const pdfDigest = await sha(pdf)
  const report=page.locator('dialog.document-import-report[open]')
  const startImport=async () => {
    if (await page.locator('#tab-file:visible').count()) await page.locator('#tab-file').click()
    const button = page.locator('button[data-action="import-document"]:visible').first()
    await button.click()
  }
  const waitReport = async title => {
    const failure=page.locator('dialog[open] h2').filter({hasText:'لم يتم الاستيراد'})
    await report.or(failure).first().waitFor({timeout:130_000})
    if (await failure.count()) assert.fail(await page.locator('dialog[open]').innerText())
    assert.equal(await report.locator('h3').innerText(),title)
    await report.locator('.dialog-actions [data-action=close]').click()
  }
  let began=Date.now()
  await startImport()
  await waitReport('Long bilingual Word draft')
  console.log('Word 50 MiB with 6,000 mixed styled paragraphs through UI: ' + (Date.now()-began) + 'ms')
  const library = () => page.evaluate(() => window.warraq.startup())
  const original = (await library()).book
  assert.equal(original.project.chapters.length,4)
  assert.equal(original.project.chapters[0].title,heading)
  assert.equal(original.section.doc.content[1].attrs.dir,'rtl')
  assert.equal(original.section.doc.content[1].content[0].marks[0].type,'bold')
  const last = await page.evaluate(async (p) => window.warraq.read(p.id,p.chapters.at(-1).id),original.project)
  assert.equal(last.doc.content.at(-1).content[0].text,tail)
  assert.equal(last.doc.content.at(-1).content[1].attrs.text,sampleNote)
  assert.equal(await sha(word),wordDigest)
  await app.evaluate((_e,file)=>{ globalThis.__testChoice=file },pdf)

  // A fast ordinary worker may enter the non-cancellable save before the
  // test runner clicks. In this one run pause the actual worker *after* it
  // emits its real first PDF progress event, and then cancel through the UI.
  // The next import uses the original constructor and runs uninterrupted.
  await app.evaluate(() => {
    const threads = process.getBuiltinModule('node:worker_threads')
    const Worker = threads.Worker
    threads.Worker = class PausedImportWorker extends Worker {
      constructor(entry, options) {
        if (options?.workerData?.ext !== '.pdf') { super(entry,options); return }
        threads.Worker = Worker
        const bootstrap = `
          const {parentPort,workerData} = require('node:worker_threads');
          const post = parentPort.postMessage.bind(parentPort);
          parentPort.postMessage = (message, ...other) => {
            post(message, ...other);
            if (message.progress?.stage === 'pdf-pages' && message.progress.done === 0)
              Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30_000);
          };
          require(workerData.fixtureEntry);`
        super(bootstrap,{...options,eval:true,workerData:{...options.workerData,fixtureEntry:entry}})
      }
    }
  })
  await startImport()
  const progress = page.locator('dialog.document-import-progress[open]')
  const bar = progress.locator('progress[value]')
  await bar.waitFor({timeout:30_000})
  assert.equal(await bar.getAttribute('value'),'0')
  assert.equal(await bar.getAttribute('max'),String(pages))
  await page.locator('#import-cancel').click()
  await progress.waitFor({state:'hidden'})
  assert.equal((await library()).book.project.id,original.project.id)
  assert.equal(await page.evaluate(async()=> (await window.warraq.shelf()).length),1)

  began=Date.now()
  await startImport()
  await waitReport('Long bilingual PDF draft')
  console.log('Selectable Arabic/Latin ' + pages + '-page PDF through UI: ' + (Date.now()-began) + 'ms')
  const imported = (await library()).book
  assert.equal(imported.project.chapters.length,Math.ceil(pages/15))
  assert.equal(imported.section.doc.content[1].content[0].text,pdfLine)
  const lastPdf = await page.evaluate(async (b) => window.warraq.read(b.id,b.chapters.at(-1).id),imported.project)
  assert.ok(JSON.stringify(lastPdf.doc).includes('Proof page ' + pages + ' of ' + pages + '.'))
  assert.equal(await sha(pdf),pdfDigest)
  assert.deepEqual(test.errors,[])
  console.log('✓ Electron long import, mixed-script style and exact Word note, final PDF page, non-destructive cancel, and both originals unchanged')
} finally {
  await stop(app)
  await rm(directory,{recursive:true,force:true})
}
