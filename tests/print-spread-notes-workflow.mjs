import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {unzipSync,strFromU8} from 'fflate'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {launch,stop} from './launch.mjs'

const root=await mkdtemp(join(tmpdir(),'warraq-spread-notes-')),profile=join(root,'profile'),pdfFile=join(root,'check.pdf'),word=join(root,'check.docx')
const heading='Notes on English Wording'
let app
try{
  const run=await launch(profile);app=run.app
  const p=run.page,loc=s=>p.locator(s), editor=loc('#editor .ProseMirror'), form=loc('dialog[open] form')
  await p.setViewportSize({width:760,height:550})
  p.setDefaultTimeout(15_000)
  await app.evaluate(({dialog},out)=>{
    dialog.showSaveDialog=async(_window,args)=>({canceled:false,filePath:args.filters[0].extensions[0]==='pdf'?out.pdfFile:out.word})
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[out.word]})
  },{pdfFile,word})
  await loc('#welcome [data-action=new]').click()
  await form.locator('[name=title]').fill('اختبار الصفحات المتقابلة')
  await form.locator('[type=submit]').click()
  await editor.locator('p').last().click()
  await p.keyboard.insertText('SHEETONEPROSE. هذه صفحة الاختبار الأولى.')
  const draftZoom=loc('#zoom');await draftZoom.fill('٤٥');await draftZoom.press('Enter')
  assert.equal(await draftZoom.inputValue(),'45')
  assert.equal(await loc('#sheet').evaluate(el=>getComputedStyle(el).zoom),'0.45')
  await draftZoom.fill('100');await draftZoom.press('Enter')
  await loc('#tab-references').click()
  await loc('#ribbon-references [data-action=note-headings]').click()
  await form.locator('[name=note-heading-translator]').fill(heading)
  await form.locator('[type=submit]').click()
  await form.waitFor({state:'hidden'})
  await editor.focus();await p.keyboard.press('Control+End')
  await loc('#ribbon-references [data-action=note-T]').click()
  assert.equal(await form.locator('[name=series]').inputValue(),'translator')
  assert.equal(await loc('#sample-note-marker').textContent(),'[T1]')
  assert.match(await loc('#sample-note-section').textContent(),new RegExp(heading))
  await form.locator('[name=text]').fill('NATIVE-TRANSLATOR-NOTE1')
  await form.locator('[type=submit]').click()
  await form.waitFor({state:'hidden'})
  await loc('[data-action=show-notes]:visible').click()
  await loc('#panel [data-edit-note]').first().click()
  assert.equal(await form.locator('[name=series]').inputValue(),'translator')
  assert.equal(await loc('#sample-note-marker').textContent(),'[T1]')
  await form.locator('[name=text]').fill('NATIVE-TRANSLATOR-NOTE1 revised')
  await form.locator('[type=submit]').click()
  await form.waitFor({state:'hidden'})
  await editor.focus();await p.keyboard.press('Control+End')
  await p.keyboard.press('Control+Enter')
  await p.keyboard.insertText('SHEETTWOPROSE. هذه صفحة الاختبار الثانية.')
  await p.keyboard.press('Control+Enter')
  await p.keyboard.insertText('SHEETTHREEPROSE. هذه صفحة الاختبار الثالثة.')
  const original=(await p.evaluate(async()=> (await window.warraq.startup()).book.project)).id
  await loc('#tab-layout').click()
  for(const display of ['one','two']) {
    const box=await loc('#ribbon-layout [data-action=page-proof-'+display+']').boundingBox()
    assert.ok(box&&box.x>=0&&box.x+box.width<=760,'Layout '+display+' page command is visible at minimum width')
  }
  await loc('#ribbon-layout [data-action=page-proof-two]').click()
  const sheet=n=>loc(`[data-rendered-page="${n}"]`)
  const stage=loc('#page-proof-scroll'), mode=loc('#page-proof-arrangement')
  await sheet(1).waitFor({timeout:45_000});await sheet(2).waitFor()
  assert.equal(await mode.inputValue(),'two')
  const pair=await stage.evaluate(el=>{
    const first=el.querySelector('[data-proof-sheet="1"]').getBoundingClientRect()
    const next=el.querySelector('[data-proof-sheet="2"]').getBoundingClientRect()
    const clip=el.getBoundingClientRect()
    return {sameY:Math.abs(first.y-next.y)<1,sameSize:first.width===next.width&&first.height===next.height,
      rtl:first.x>next.x,fits:next.x>=clip.x&&first.right<=clip.right,fullHeight:first.bottom<=clip.bottom}
  })
  assert.deepEqual(pair,{sameY:true,sameSize:true,rtl:true,fits:true,fullHeight:true})
  await loc('[data-action=proof-next]').click()
  await loc('#page-proof-canvas[data-rendered-page="2"]').waitFor()
  await mode.selectOption('auto')
  await stage.locator('..').locator('#page-proof-zoom').fill('٤٥')
  await loc('#page-proof-zoom').press('Enter')
  assert.equal(await stage.getAttribute('data-columns'),'2','a low zoom in Automatic fits a spread')
  await loc('#page-proof-zoom').fill('١٢٠');await loc('#page-proof-zoom').press('Enter')
  assert.equal(await stage.getAttribute('data-columns'),'1','Automatic returns to one sheet at higher zoom')
  await loc('#page-proof-canvas[data-rendered-page="2"]').waitFor()
  if(process.env.WARRAQ_SCREENSHOTS){
    await loc('#page-proof-fit').selectOption('page');await mode.selectOption('two');await sheet(1).waitFor();await sheet(2).waitFor()
    await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'warraq-14-proof-rtl.png'),animations:'disabled'})
  }
  await p.keyboard.press('Escape')
  await loc('#ribbon-layout [data-action=page-proof-one]').click()
  await loc('#page-proof-canvas[data-rendered-page="1"]').waitFor({timeout:45_000})
  assert.equal(await stage.getAttribute('data-columns'),'1')
  await p.keyboard.press('Escape')
  for (const action of ['pdf','word-book']) {
    await loc('#export-top').click();await loc('dialog [data-action='+action+']').click()
    await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:65_000})
  }
  const source=getDocument({data:new Uint8Array(await readFile(pdfFile)),verbosity:0})
  try{
    const pdf=await source.promise, pages=[]
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i)
      const dims=page.getViewport({scale:1});assert.deepEqual([dims.width,dims.height].map(v=>Math.round(v*25.4/72)),[148,210])
      pages.push((await page.getTextContent()).items.map(i=>i.str||'').join(' ').replace(/\s+/gu,' '))
    }
    assert.match(pages.find(x=>x.includes('SHEETONEPROSE')),/Notes on English Wording.*NATIVE-TRANSLATOR-NOTE1 revised/u)
    assert.doesNotMatch(pages.find(x=>x.includes('SHEETTWOPROSE')),/NATIVE-TRANSLATOR-NOTE1/u)
  }finally{await source.destroy()}
  const publishedWord=await readFile(word)
  const archive=unzipSync(publishedWord)
  assert.match(strFromU8(archive['word/footnotes.xml']),new RegExp('WarraqFootnoteSeriesHeadingT.*'+heading,'u'))
  await loc('#tab-file').click()
  await loc('#ribbon-file [data-action=import-document]').click()
  await loc('dialog.document-import-report').waitFor()
  await loc('dialog.document-import-report .dialog-actions [data-action=close]').click()
  await loc('dialog[open]').waitFor({state:'hidden'})
  const imported=await p.evaluate(async()=> (await window.warraq.startup()).book.project)
  assert.notEqual(imported.id,original)
  assert.deepEqual(imported.noteHeadings,{translator:heading})
  // An exported cover can become the first imported section. Follow the existing
  // outline to the chapter containing the actual native note.
  const withNote=await p.evaluate(async book=>{
    const visit=node=>node.type==='footnote'&&node.attrs?.series==='translator'?node.attrs.text:
      node.content?.map(visit).find(Boolean)
    for(const chapter of book.chapters) {
      const text=visit((await window.warraq.read(book.id,chapter.id)).doc)
      if(text)return {id:chapter.id,text}
    }
  },imported)
  assert.ok(withNote)
  assert.equal(withNote.text,'NATIVE-TRANSLATOR-NOTE1 revised')
  await loc(`[data-select-chapter="${withNote.id}"]`).click()
  assert.match(await editor.locator('sup[data-warraq-note]').first().textContent(),/T1/)
  assert.deepEqual(await readFile(word),publishedWord)
  assert.deepEqual(run.errors,[])
  console.log('✓ Real RTL A5 spread and lower zoom, accessible T1/edit/title, same-leaf PDF print notes and native Word reimport with original untouched.')
} finally {await stop(app);await rm(root,{recursive:true,force:true})}
