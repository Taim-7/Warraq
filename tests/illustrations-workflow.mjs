import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { strFromU8, unzipSync } from 'fflate'
import { launch, stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-objects-'))
const out={image:join(dir,'picture.png'),pdf:join(dir,'figures.pdf'),docx:join(dir,'figures.docx')}
let app
try {
  await copyFile('dist/app/icon.png',out.image)
  const run=await launch(join(dir,'profile')); app=run.app
  const p=run.page, loc=s=>p.locator(s), field=n=>loc('dialog [name="'+n+'"]')
  const act=a=>loc('button[data-action="'+a+'"]:visible').first().click()
  const submit=()=>loc('dialog button[type=submit]').click()
  const saved=()=>loc('#saved[data-status=ok]').waitFor()
  const flushed=()=>loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:70_000})
  p.setDefaultTimeout(13_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog},files)=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[files.image]})
    dialog.showSaveDialog=async(_w,opts)=>({canceled:false,filePath:files[opts.filters[0].extensions[0]]})
  },out)
  await loc('#welcome').waitFor()
  await act('new')
  await field('title').fill('مخطوط فحص الرسوم')
  await submit()
  await loc('#title').filter({hasText:'مخطوط فحص الرسوم'}).waitFor()
  await loc('#tab-insert').click()
  await act('insert-picture')
  await act('select-picture')
  await loc('#picture-mini img[src^="data:"]').waitFor()
  await field('alt').fill('الرسمة في المقدمة')
  await submit()
  const picture=loc('#editor [data-warraq-picture]')
  await picture.waitFor()
  await saved()

  await act('new-chapter')
  await field('heading').fill('فصل الجدول الطويل')
  await submit()
  await loc('#editor h1').filter({hasText:'فصل الجدول الطويل'}).waitFor()
  await loc('#tab-insert').click()
  await act('insert-data')
  await field('title').fill('جدول مراجعة المواضع')
  await field('label').fill('WARRAQROWLABEL')
  await field('metric').fill('UNITS')
  const length=18
  const arabic='مقطع طويل للقراءة والفحص في الصفحة حتى يظهر رأس الجدول على جميع صفحاته المطبوعة. '
  for(let i=0;i<length;i++) {
    if(i>=2) await loc('#data-add').click()
    await field('name').nth(i).fill('WARRAQROW'+String(i+1).padStart(2,'0')+' '+arabic+'وصف موضع في الفهرس وبيانات قابلة للتحرير.')
    await field('value').nth(i).fill(String(i+1))
  }
  await submit()
  await loc('#editor [data-warraq-data]').waitFor()
  await saved()
  await loc('#tab-view').click()
  await act('illustrations')
  await loc('[data-illustration]').first().waitFor()
  assert.equal(await loc('[data-illustration]').count(),2)
  await field('illustration-missing').check()
  assert.equal(await loc('[data-illustration]').count(),1)
  assert.match(await loc('[data-illustration]').innerText(),/بلا تعليق/u)
  await loc('[data-illustration]').press('Enter')
  await loc('#editor [data-warraq-picture].ProseMirror-selectednode').waitFor()
  assert.equal(await picture.locator('img').getAttribute('alt'),'الرسمة في المقدمة')
  await act('illustrations')
  await field('illustration-query').fill('مراجعة المواضع')
  await loc('[data-illustration]').click()
  await loc('#editor [data-warraq-data].ProseMirror-selectednode').waitFor()
  assert.equal(await loc('#editor .ProseMirror').count(),1)

  await act('export')
  await act('word-book')
  await flushed()
  const xml=strFromU8(unzipSync(await readFile(out.docx))['word/document.xml'])
  assert.match(xml,/<w:tblHeader\b/u)
  assert.ok((xml.match(/<w:cantSplit\b/gu)||[]).length>=length+1)
  await act('export')
  await act('pdf')
  await flushed()
  if(process.env.WARRAQ_SCREENSHOTS) await copyFile(out.pdf,join(process.env.WARRAQ_SCREENSHOTS,'multipage-tables.pdf'))
  const task=getDocument({data:new Uint8Array(await readFile(out.pdf)),useSystemFonts:false,useWorkerFetch:false,useWasm:false})
  try {
    const doc=await task.promise, tablePages=[]
    for(let n=1;n<=doc.numPages;n++) {
      const leaf=await doc.getPage(n)
      const words=(await leaf.getTextContent()).items.map(item=>item.str||'').join(' ')
      if(/WARRAQROW\d\d/u.test(words)) tablePages.push(words)
    }
    assert.ok(tablePages.length>=2,'fixture must span multiple PDF pages')
    assert.ok(tablePages.every(words=>/\bUNITS\b/u.test(words) && words.includes('WARRAQROWLABEL')), 'every physical table page must repeat the header')
    const all=tablePages.join('\n')
    for(let i=1;i<=length;i++) assert.equal(all.split('WARRAQROW'+String(i).padStart(2,'0')).length,2)
  } finally { await task.destroy() }
  assert.deepEqual(run.errors,[])
  console.log('✓ Find and select figures in other or current chapters; flag missing alt/captions and repeat native headers on real PDF/Word tables.')
} finally {
  await stop(app)
  await rm(dir,{recursive:true,force:true})
}
