import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { launch, stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-typed-pdf-'))
const out=join(dir,'typed-pages.pdf')
let app
try {
  const run=await launch(join(dir,'profile'));app=run.app
  const p=run.page,loc=s=>p.locator(s),editor=loc('#editor .ProseMirror'), form=loc('dialog[open] form')
  p.setDefaultTimeout(14_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog},target)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath:target})
  },out)
  await loc('#welcome [data-action=new]').click()
  await form.locator('[name=title]').fill('اختبار الحواشي في أوراقها')
  await form.locator('[type=submit]').click()
  await editor.locator('p').last().click()
  await p.keyboard.insertText('AnchorFIRST01. نص عربي في الورقة الأولى.')
  await loc('#tab-references').click()
  const add=async(series,text)=>{
    await loc('#ribbon-references [data-action=new-note]').click()
    await form.locator('[name=series]').selectOption(series)
    await form.locator('[name=text]').fill(text)
    await form.locator('[type=submit]').click()
    await form.waitFor({state:'hidden'})
    await editor.focus()
    await p.keyboard.press('Control+End')
  }
  await add('translator','NoteTFirst01')
  await add('reference','NoteRFirst01')
  await add('explanation','NoteEFirst01')
  await add('','LegacyChapterNoteBottom01')
  await p.keyboard.press('Control+Enter')
  await p.keyboard.insertText('AnchorSECOND02. نص عربي في الورقة التالية.')
  await add('explanation','NoteESecond02')
  await add('translator','NoteTSecond02')
  await loc('#saved[data-status=ok]').waitFor()
  const assertTyped=loc('#editor sup[data-warraq-note]')
  assert.deepEqual(await assertTyped.allTextContents(),['[T1]','[R1]','[E1]','[١]','[E2]','[T2]'])
  await loc('.status-page-proof').click()
  await loc('#page-proof-canvas[data-rendered-page="1"]').waitFor({timeout:40_000})
  await loc('[data-action=proof-next]').click()
  await loc('#page-proof-canvas[data-rendered-page="2"]').waitFor()
  if(process.env.WARRAQ_SCREENSHOTS)
    await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'typed-notes-physical-page-2.png'),animations:'disabled'})
  await p.keyboard.press('Escape')
  await loc('#export-top').click()
  await loc('dialog [data-action=pdf]').click()
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:55_000})
  const bytes=await readFile(out)
  const pdfTask=getDocument({data:new Uint8Array(bytes),verbosity:0})
  try {
    const pdf=await pdfTask.promise
    const physical=[]
    for (let i=1;i<=pdf.numPages;i++) {
      const page=await pdf.getPage(i)
      const items=(await page.getTextContent()).items.filter(n=>n.str)
      physical.push({items,body:items.map(i=>i.str).join(' '),height:page.getViewport({scale:1}).height})
    }
    const first=physical.find(page=>page.body.includes('AnchorFIRST01'))
    const second=physical.find(page=>page.body.includes('AnchorSECOND02'))
    assert.ok(first&&second&&first!==second)
    assert.match(first.body,/NoteEFirst01[\s\S]*NoteTFirst01[\s\S]*NoteRFirst01/u)
    assert.doesNotMatch(first.body,/Note[ET]Second02/u)
    assert.match(second.body,/NoteESecond02[\s\S]*NoteTSecond02/u)
    assert.doesNotMatch(second.body,/Note[ETR]First01/u)
    assert.ok(physical.some((page,i)=>i>=physical.indexOf(second)&&page.body.includes('LegacyChapterNoteBottom01')))
    for (const page of [first,second]) {
      const notes=page.items.filter(i=>/^Note[ETR]/u.test(i.str))
      assert.ok(notes.length>=2&&notes.every(i=>i.transform[5]<page.height*.35),JSON.stringify(notes))
    }
  } finally {await pdfTask.destroy()}
  if(process.env.WARRAQ_SCREENSHOTS) {
    const {writeFile}=await import('node:fs/promises')
    await writeFile(join(process.env.WARRAQ_SCREENSHOTS,'typed-pages.pdf'),bytes)
  }
  await editor.focus()
  await p.keyboard.press('Control+End')
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('مخطوطٌ تجريبي طويل جدًّا. '.repeat(420))
  await add('translator','Do not silently move this note.')
  await loc('.status-page-proof').click()
  await loc('#page-proof-status').filter({hasText:'وتعذّر'}).or(
    loc('#page-proof-status').filter({hasText:'لم تتّسع'})).waitFor({timeout:50_000})
  assert.equal(await loc('#page-proof-canvas').count(),0,'oversized note layout is not a false proof')
  assert.deepEqual(run.errors,[])
  console.log('✓ Real PDF typed E/T/R groups at the foot of their anchor sheets; legacy notes retained and oversized layouts cannot silently move notes.')
} finally {await stop(app);await rm(dir,{recursive:true,force:true})}
