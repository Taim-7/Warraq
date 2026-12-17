import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {importPdfDraft} from '../src/document-import.ts'
import {launch,stop} from './launch.mjs'

const pages = Array.from({length:17}, (_,i) => ({
  number:i+1,
  lines: i === 0 || i === 16 ? [{text:'نص عربي',dir:'rtl'}] : [],
}))
const draft = importPdfDraft(pages,'Draft')
assert.deepEqual(draft.bundle.project.chapters.map(ch => ch.title), ['Draft · 1','Draft · 17'])
assert.ok(draft.warnings.includes('pdf-empty-pages'))

const dir = await mkdtemp(join(tmpdir(),'warraq-pdf-reflow-'))
const file = join(dir,'Arabic wrapped passage.pdf')
const lines = ['هذا سطر عربي طويل في اختبار الفقرات القابلة للتحرير في وراق','وتابعنا الفقرة نفسها مع رقم 123 ونص مختلط.','فقرة مستقلة بعد فراغ.']
// Embed the same pinned OFL family on both operating systems. Platform
// fallback fonts can map identical-looking Arabic/Urdu glyphs differently.
const font = async subset => (await readFile(new URL(
  '../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-' + subset + '-400-normal.woff2',
  import.meta.url,
))).toString('base64')
const arabic = await font('arabic'), latin = await font('latin')
let app
try {
  const run=await launch(join(dir,'profile'))
  app=run.app
  const p=run.page
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(async ({BrowserWindow,dialog}, {file,lines,arabic,latin}) => {
    const fs=process.getBuiltinModule('node:fs/promises')
    const proof=new BrowserWindow({show:false})
    try {
      await proof.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`<meta charset=utf-8><style>@font-face{font-family:FixtureArabic;src:url(data:font/woff2;base64,${arabic}) format('woff2')}@font-face{font-family:FixtureLatin;src:url(data:font/woff2;base64,${latin}) format('woff2')}body{direction:rtl;font:20px/28px FixtureArabic,FixtureLatin} div{white-space:nowrap} .new{margin-top:30px}</style><div>${lines[0]}</div><div>${lines[1]}</div><div class=new>${lines[2]}</div>`))
      await proof.webContents.executeJavaScript(`(async () => {
        const faces = await Promise.all([
          document.fonts.load('20px FixtureArabic', 'هذا طويل'),
          document.fonts.load('20px FixtureLatin', '123'),
        ])
        if (faces.some(group => !group.length || group.some(face => face.status !== 'loaded')))
          throw new Error('Synthetic PDF fonts did not load')
        await document.fonts.ready
      })()`)
      await fs.writeFile(file,await proof.webContents.printToPDF({}))
    } finally { proof.destroy() }
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})
  }, {file,lines,arabic,latin})
  const original=await readFile(file)
  if (process.env.WARRAQ_PDF_GEOMETRY) {
    const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const {PdfLineCollector} = await import('../src/pdf-lines.ts')
    const task = getDocument({data:new Uint8Array(original)})
    try {
      const doc=await task.promise
      const {items}=await (await doc.getPage(1)).getTextContent({disableNormalization:true})
      const collector=new PdfLineCollector()
      for (const item of items) if ('str' in item) collector.push(item)
      collector.finish()
      console.log(collector.lines)
    } finally { await task.destroy() }
  }
  await p.locator('#welcome [data-action=import-document]').click()
  const report=p.locator('dialog.document-import-report[open]')
  await report.waitFor({timeout:45_000})
  assert.match(await report.innerText(),/تُستورد حواشي PDF كنصّ عادي غير مرتبط/)
  await report.locator('.dialog-actions [data-action=close]').click()
  const paragraphs=p.locator('#editor .ProseMirror p')
  assert.deepEqual(await paragraphs.allTextContents(),[lines[0]+' '+lines[1],lines[2]])
  assert.equal(await paragraphs.first().getAttribute('dir'),'rtl')
  assert.deepEqual(await readFile(file),original)
  await p.setViewportSize({width:1360,height:850})
  await p.locator('#tab-file').click()
  await p.locator('#ribbon-file [data-action=settings]').click()
  await p.locator('dialog [name=locale]').selectOption('en')
  await p.locator('dialog button[type=submit]').click({noWaitAfter:true})
  await p.getByRole('tab',{name:'Home',exact:true}).waitFor()
  await p.locator('#tab-file').click()
  await p.locator('#ribbon-file [data-action=import-document]').click()
  await report.waitFor({timeout:45_000})
  assert.match(await report.innerText(),/PDF footnotes are plain text, not linked notes/)
  assert.deepEqual(await paragraphs.allTextContents(),[lines[0]+' '+lines[1],lines[2]])
  assert.deepEqual(run.errors,[])
  console.log('✓ Actual desktop PDF import joins wrapped Arabic text, preserves a separated paragraph and original file, and reports flattened PDF notes.')
} finally {
  await stop(app)
  await rm(dir,{recursive:true,force:true})
}
