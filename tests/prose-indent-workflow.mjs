import assert from 'node:assert/strict'
import { mkdtemp,readFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync,strFromU8 } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { importWord } from '../src/document-import.ts'
import { launch,stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-prose-indent-')), word=join(dir,'proof.docx'), pdf=join(dir,'proof.pdf')
let app
try {
  const run=await launch(join(dir,'profile'));app=run.app
  const p=run.page, q=s=>p.locator(s), action=name=>q('button[data-action="'+name+'"]:visible').first().click()
  await p.setViewportSize({width:900,height:650})
  p.setDefaultTimeout(16_000)
  await app.evaluate(({dialog},out)=>{
    globalThis.fetch=async ()=>{throw Error('Offline review must not use network')}
    dialog.showSaveDialog=async (_win,opts)=>({canceled:false,filePath:opts.filters[0].extensions[0]==='pdf'?out.pdf:out.word})
  },{word,pdf})
  await q('#welcome').waitFor()
  await action('new')
  await q('dialog [name=title]').fill('تجربة إزاحة الفقرة')
  await q('dialog button[type=submit]').click()
  const editor=q('#editor .ProseMirror')
  const arabic=editor.locator('p').first()
  await arabic.click()
  await p.keyboard.insertText('العلم ،مفيد. ﴿ محفوظ ،للتجربة ﴾')
  await p.keyboard.press('End')
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('IndentedMarkerAlpha. They is ready.')
  const english=editor.locator('p').filter({hasText:'IndentedMarkerAlpha'})
  await q('#tab-home').click()
  await action('ltr')
  assert.equal(await english.getAttribute('dir'),'ltr')
  await p.waitForFunction(()=>document.querySelector('#editor .ProseMirror').contains(document.activeElement))
  await p.keyboard.press('Control+a')
  await p.waitForFunction(()=>/العلم[\s\S]+IndentedMarkerAlpha/u.test(getSelection().toString()))
  await action('paragraph-indent-more')
  assert.equal(await editor.locator('p[data-body-indent-twips="340"]').count(),2)
  assert.equal(await editor.locator('h1[data-body-indent-twips]').count(),0)
  assert.ok(Math.abs(await arabic.evaluate(el=>parseFloat(getComputedStyle(el).marginRight))-22.667)<.05)
  assert.ok(Math.abs(await english.evaluate(el=>parseFloat(getComputedStyle(el).marginLeft))-22.667)<.05)
  await action('paragraph-indent-more')
  assert.equal(await editor.locator('p[data-body-indent-twips="680"]').count(),2)
  await action('paragraph-indent-less')
  assert.equal(await editor.locator('p[data-body-indent-twips="340"]').count(),2)
  await english.click()
  await p.keyboard.press('Control+End')
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('FlatMarkerBeta.')
  const flat=editor.locator('p').filter({hasText:'FlatMarkerBeta'})
  await action('paragraph-indent-less')
  assert.equal(await flat.getAttribute('data-body-indent-twips'),null)
  await arabic.click()
  await action('first-line-indent')
  assert.equal(await arabic.getAttribute('data-first-line'),'true')
  assert.equal(await arabic.getAttribute('data-body-indent-twips'),'340')

  await q('#tab-review').click()
  await action('prose-review')
  assert.equal(await q('.prose-finding').count(),3)
  assert.ok((await arabic.innerText()).includes('العلم ،مفيد'),'opening review makes no automatic edits')
  await q('.prose-finding [data-prose-apply]').first().click()
  await q('.prose-finding [data-prose-apply]').first().click()
  await q('.prose-finding [data-prose-apply]').first().click()
  assert.ok((await arabic.innerText()).includes('العلم، مفيد. ﴿ محفوظ ،للتجربة ﴾'))
  assert.match(await english.innerText(),/They are ready/)
  await q('dialog .modal-header [data-action=close]').click()
  await action('preview')
  const printed=q('#print p').filter({hasText:'IndentedMarkerAlpha'})
  await printed.waitFor()
  assert.ok(Math.abs(await printed.evaluate(el=>parseFloat(getComputedStyle(el).marginLeft))-22.667)<.05)
  await action('write')
  await action('export')
  await action('word-book')
  await q('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:30_000})
  const bytes=await readFile(word)
  const xml=strFromU8(unzipSync(new Uint8Array(bytes))['word/document.xml'])
  assert.equal((xml.match(/w:start="340"/g)||[]).length,2)
  const imported=importWord(bytes,'Round trip')
  const paragraphs=imported.bundle.sections.flatMap(s=>s.doc.content).filter(n=>n.type==='paragraph')
  assert.deepEqual(paragraphs.filter(n=>n.attrs.bodyIndent===340).map(n=>n.attrs.dir),['rtl','ltr'])
  assert.equal(paragraphs.find(n=>n.attrs.dir==='rtl'&&n.attrs.bodyIndent===340).attrs.firstLineDistance,340)
  await action('export')
  await q('dialog [data-action=pdf]').click()
  await q('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:30_000})
  const task=getDocument({data:new Uint8Array(await readFile(pdf)),useWorkerFetch:false,verbosity:0})
  try {
    const out=await task.promise
    let coordinates
    for(let i=1;i<=out.numPages;i++) {
      const rows=(await (await out.getPage(i)).getTextContent()).items
      const a=rows.find(r=>r.str?.startsWith('IndentedMarkerAlpha'))
      const b=rows.find(r=>r.str?.startsWith('FlatMarkerBeta'))
      if(a&&b){coordinates=[a.transform[4],b.transform[4]];break}
    }
    assert.ok(coordinates&&Math.abs(coordinates[0]-coordinates[1]-17)<.6,'real PDF positions differ by one body-indent step')
  } finally {await task.destroy()}
  assert.deepEqual(run.errors,[])
  console.log('✓ Offline review suggestions, protected verse text, multiselect RTL/LTR logical indentation, native Word import round trip, PDF geometry.')
} finally {await stop(app);await rm(dir,{recursive:true,force:true})}
