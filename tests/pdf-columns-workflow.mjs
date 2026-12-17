import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {launch,stop} from './launch.mjs'

const right = [
  'هذا السطر الأول في العمود الأيمن.',
  'هذا السطر الثاني وفيه تاريخ 123 ظاهر.',
  'هذا السطر الثالث يختم الفقرة.',
]
const left = [
  'هذا السطر الأول في العمود الأيسر.',
  'هذا السطر الثاني من فقرة المصادر.',
  'هذا السطر الثالث ينهي العرض.',
]
const heading = 'فصل تجريبي في قراءة النص قبل تحرير مصادره.'
const footnote = 'موضع الحاشية الأولى في ذيل الصفحة، الجزء 2 من المسودة.'
const expected = [heading,...right,...left,footnote]
const font = async subset => (await readFile(new URL(
  '../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-' + subset + '-400-normal.woff2',
  import.meta.url,
))).toString('base64')
const root = await mkdtemp(join(tmpdir(),'warraq-arabic-columns-'))
const file = join(root,'Two-column Arabic reference.pdf')
let app
try {
  const run = await launch(join(root,'profile'))
  app=run.app
  const page=run.page
  await page.setViewportSize({width:760,height:560})
  await app.evaluate(async ({BrowserWindow,dialog}, data) => {
    const fs=process.getBuiltinModule('node:fs/promises')
    const proof=new BrowserWindow({show:false})
    try {
      const {right,left,heading,footnote,file,arabic,latin}=data
      const style=`<meta charset=utf-8><style>
        @font-face{font-family:Ar;src:url(data:font/woff2;base64,${arabic}) format('woff2')}
        @font-face{font-family:En;src:url(data:font/woff2;base64,${latin}) format('woff2')}
        body{font:17px/25px Ar,En;margin:25px} h1{font:24px/38px Ar,En; text-align:center}
        .row{display:grid;grid-template-columns:1fr 1fr;gap:64px;direction:rtl}
        .row p{margin:0;white-space:nowrap} footer{font-size:13px;margin-top:52px;text-align:right}
        </style>`
      const html=`<h1 dir=rtl>${heading}</h1>`+right.map((s,i)=>`<div class=row><p>${s}</p><p>${left[i]}</p></div>`).join('')+`<footer dir=rtl>${footnote}</footer>`
      await proof.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(style))
      await proof.webContents.executeJavaScript(`(async()=>{
        document.body.innerHTML=${JSON.stringify(html)}
        const groups=await Promise.all([document.fonts.load('17px Ar','هذا طويل'),document.fonts.load('17px En','123')])
        if(groups.some(g=>!g.length || g.some(f=>f.status!=='loaded'))) throw Error('Fixture fonts failed')
        await document.fonts.ready
      })()`)
      await fs.writeFile(file,await proof.webContents.printToPDF({}))
    } finally {proof.destroy()}
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[data.file]})
  },{file,right,left,heading,footnote,arabic:await font('arabic'),latin:await font('latin')})
  const original=await readFile(file)
  if (process.env.WARRAQ_LAYOUT_TRACE) {
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task=getDocument({data:new Uint8Array(original)})
    try { for (const r of (await (await (await task.promise).getPage(1)).getTextContent({disableNormalization:true})).items)
      if ('str' in r) console.log(JSON.stringify([r.str,r.dir,r.transform[4],r.transform[5],r.width]))
    } finally { await task.destroy() }
  }
  await page.locator('#welcome [data-action=import-document]').click()
  const report=page.locator('dialog.document-import-report[open]')
  await report.waitFor({timeout:45000})
  const text=await report.innerText()
  if(process.env.WARRAQ_LAYOUT_BASELINE==='1') await report.locator('[data-action=close]').last().click()
  else {
    const summary=report.locator('.pdf-review summary')
    const primary=report.locator('.dialog-actions [data-action=close]')
    const inside=el=>{
      const rect=el.getBoundingClientRect(), box=el.closest('dialog').getBoundingClientRect()
      return rect.top>=box.top && rect.bottom<=box.bottom && rect.bottom<=innerHeight
    }
    assert.ok(await summary.evaluate(inside),'flagged-page summary is visible before scrolling')
    assert.ok(await primary.evaluate(inside),'import completion is reachable without scrolling')
    await summary.click()
    assert.ok(await primary.evaluate(inside),'expanded review does not hide Continue editing')
    await report.locator('[data-pdf-review-page="1"]').click()
    await page.locator('#editor .ProseMirror:focus').waitFor()
  }
  const actual=await page.locator('#editor .ProseMirror p').allTextContents()
  if(process.env.WARRAQ_LAYOUT_BASELINE==='1'){
    assert.notDeepEqual(actual,expected)
    console.log('0.10 baseline did not preserve the exact order and text:',JSON.stringify(actual))
  } else {
    assert.match(text,/رُتّبت بعض الصفحات بحسب أعمدتها/u)
    assert.deepEqual(actual,expected)
  }
  assert.deepEqual(await readFile(file),original)
  assert.deepEqual(run.errors,[])
  console.log('✓ Checked two-column Arabic PDF, mixed numerals, header and footer through the desktop import flow')
} finally {
  await stop(app)
  await rm(root,{recursive:true,force:true})
}
