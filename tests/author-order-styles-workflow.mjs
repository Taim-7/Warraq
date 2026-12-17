import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { launch, stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-order-styles-')), word=join(dir,'author-styles.docx'), paper=join(dir,'author-styles-a4.pdf')
let app
try {
  const run=await launch(join(dir,'profile'));app=run.app
  const p=run.page,loc=s=>p.locator(s),editor=loc('#editor .ProseMirror')
  p.setDefaultTimeout(15_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog,Menu},path)=>{
    dialog.showSaveDialog=async(_window,options)=>({canceled:false,filePath:options.filters[0].extensions[0]==='pdf'?path.paper:path.word})
    Menu.prototype.popup=function(opts={}){
      const walk=items=>items.flatMap(r=>[r,...(r.submenu?walk(r.submenu.items):[])])
      const selected=walk(this.items).find(item=>item.label===globalThis.warraqTestItem&&item.enabled)
      if(selected)selected.click(selected,opts.window,{})
      opts.callback?.()
    }
  },{word,paper})
  await loc('#welcome [data-action=new]').click()
  await loc('dialog [name=title]').fill('تجربة ترتيب المؤلف')
  await loc('dialog button[type=submit]').click()
  const names=['الأول قابل للنقل','الثاني قابل للنقل','الثالث في المتن']
  for(const [i,name] of names.entries()){
    await loc('#panel [data-action=new-chapter]').click()
    await loc('dialog [name=heading]').fill(name)
    await loc('dialog button[type=submit]').click()
    await editor.locator('h1').filter({hasText:name}).waitFor()
    await editor.locator(':scope > p').last().click()
    await p.keyboard.insertText('AuthorOrderBody'+(i+1))
  }
  const current=await p.evaluate(async()=> (await window.warraq.startup()).book.project)
  const ids=current.chapters.map(c=>c.id)
  const dnd=loc('[data-chapter-grip="'+ids[2]+'"]')
  const third=loc('[data-outline-chapter="'+ids[3]+'"]')
  await third.scrollIntoViewIfNeeded()
  const bounds=await third.boundingBox()
  await dnd.dragTo(third,{targetPosition:{x:40,y:bounds.height-3}})
  const stored=()=>p.evaluate(async()=> (await window.warraq.startup()).book.project)
  const waitForOrder=order=>p.waitForFunction(ids=>[...document.querySelectorAll('#panel .chapter-row')].map(r=>r.dataset.outlineChapter).join(',')===ids.join(','),order)
  const moved=[ids[0],ids[1],ids[3],ids[2]]
  await p.waitForFunction(ids=>[...document.querySelectorAll('#panel .chapter-row')].map(r=>r.dataset.outlineChapter).join(',')===ids.join(','),
    [ids[0],ids[1],ids[3],ids[2]])
  assert.deepEqual((await stored()).chapters.map(c=>c.id),[ids[0],ids[1],ids[3],ids[2]])
  assert.equal((await stored()).active,ids[3])
  assert.equal(await editor.locator('p').last().innerText(),'AuthorOrderBody3')
  await dnd.press('Control+ArrowUp')
  await p.waitForFunction(ids=>[...document.querySelectorAll('#panel .chapter-row')].map(r=>r.dataset.outlineChapter).join(',')===ids.join(','),ids)
  await loc('[data-action=undo-chapter-order]').click()
  await waitForOrder(moved)
  assert.deepEqual((await stored()).chapters.map(c=>c.id),moved)
  await app.evaluate(()=>{globalThis.warraqTestItem='نقل الفصل إلى أعلى'})
  await dnd.click({button:'right'})
  await p.waitForFunction(ids=>[...document.querySelectorAll('#panel .chapter-row')].map(r=>r.dataset.outlineChapter).join(',')===ids.join(','),ids)
  await loc('[data-action=undo-chapter-order]').click()
  await waitForOrder(moved)
  assert.deepEqual((await stored()).chapters.map(c=>c.id),moved)

  const armWrite = () => app.evaluate(({app},id)=>{
    const fs=process.getBuiltinModule('node:fs/promises')
    const {join}=process.getBuiltinModule('node:path')
    const path=join(app.getPath('userData'),'manuscripts-v2','books',id,'manifest.json')
    const write=fs.rename
    const entered=Promise.withResolvers(), release=Promise.withResolvers()
    fs.rename=async (from,to)=>{
      if(to===path) {
        fs.rename=write
        entered.resolve()
        if(await release.promise) throw Error('Fixture: could not replace the manifest')
      }
      return write(from,to)
    }
    globalThis.warraqFixturePageWrite={entered:entered.promise,release:release.resolve}
  },current.id)
  const reachWrite = () => app.evaluate(async()=>{
    let expiry
    try {
      await Promise.race([globalThis.warraqFixturePageWrite.entered,new Promise((_,reject)=>{
        expiry=setTimeout(()=>reject(Error('The real manifest write was not reached')),12000)
      })])
    } finally {clearTimeout(expiry)}
  })
  const releaseWrite = (failed=false) => app.evaluate((_electron,fail)=>globalThis.warraqFixturePageWrite.release(fail),failed)
  const originalHeader=await loc('#running').innerText()
  await loc('#running').dblclick()
  await loc('dialog [name=running-header]').fill('RunningAuditHeader13')
  await armWrite()
  await loc('dialog button[type=submit]').click()
  try {
    await reachWrite()
    assert.equal(await loc('dialog[open].page-furniture').count(),1)
    assert.equal(await loc('#running').innerText(),originalHeader,'the draft must not publish uncommitted page settings')
  } finally {await releaseWrite()}
  await loc('#running').filter({hasText:'RunningAuditHeader13'}).waitFor()
  assert.equal(await loc('dialog[open]').count(),0,'once the committed header appears, the next draft region must already be reachable')
  await loc('#running-footer').press('Enter')
  assert.equal(await loc('dialog [name=running-footer]').evaluate(el=>document.activeElement===el),true)
  await loc('dialog [name=running-footer]').fill('RunningAuditFooter13')
  const originalFooter=await loc('#running-footer').innerText()
  await armWrite()
  await loc('dialog button[type=submit]').click()
  try {
    await reachWrite()
    assert.equal(await loc('dialog form').getAttribute('aria-busy'),'true')
    await p.keyboard.press('Escape')
    assert.equal(await loc('dialog[open].page-furniture').count(),1,'the save does not close or release focus before it resolves')
  } finally {await releaseWrite(true)}
  await loc('#toast').filter({hasText:'تعذّر حفظ إعدادات الصفحة'}).waitFor()
  assert.equal(await loc('#running-footer').innerText(),originalFooter)
  assert.equal((await stored()).footer,undefined,'failure leaves the actual previous manifest intact')
  assert.equal(await loc('dialog [name=running-footer]').inputValue(),'RunningAuditFooter13','failed save keeps the proposed footer available for retry')
  await loc('dialog button[type=submit]:enabled').click()
  await loc('#running-footer').filter({hasText:'RunningAuditFooter13'}).waitFor()
  assert.equal((await stored()).footer,'RunningAuditFooter13')

  await editor.locator('p').last().click()
  await p.keyboard.press('Control+End')
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('وصف تمهيدي للباب')
  await loc('#tab-home').click()
  const styleRestoredTyping=await loc('#block').evaluate(select=>{
    select.focus()
    select.value='subtitle'
    select.dispatchEvent(new Event('change',{bubbles:true}))
    const content=document.querySelector('#editor .ProseMirror')
    return content.contains(document.activeElement)
  })
  assert.equal(styleRestoredTyping,true,'a style change must return focus before the next typing key')
  const subtitle=editor.locator('[data-author-style=subtitle]').filter({hasText:'وصف تمهيدي للباب'})
  await subtitle.waitFor()
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('فرع دقيق للاختبار')
  assert.equal(await subtitle.innerText(),'وصف تمهيدي للباب','Enter after choosing the style starts a separate paragraph')
  await app.evaluate(()=>{globalThis.warraqTestItem='عنوان فرعي ٤'})
  await editor.locator('p').filter({hasText:'فرع دقيق للاختبار'}).click({button:'right'})
  await editor.locator('h4').filter({hasText:'فرع دقيق للاختبار'}).waitFor()
  await editor.locator('h4').click()
  await p.keyboard.press('End')
  await p.keyboard.press('Enter')
  await p.keyboard.insertText('كلام للمؤلف مع إبراز.')
  await loc('#block').selectOption('pull-quote')
  await editor.locator('[data-author-style=pull-quote]').filter({hasText:'كلام للمؤلف مع إبراز.'}).waitFor()
  await loc('#panel [data-action=contents]').click()
  await loc('dialog [name=depth]').selectOption('4')
  await loc('dialog [data-toc-heading]').filter({hasText:'فرع دقيق للاختبار'}).waitFor()
  await loc('dialog button[type=submit]').click()
  await loc('#export-top').click()
  await loc('dialog [data-action=word-book]').click()
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:40_000})
  const archive=unzipSync(await readFile(word))
  const body=strFromU8(archive['word/document.xml'])
  for(const style of ['Heading4','WarraqSubtitle','WarraqPullQuote']) assert.ok(body.includes('w:val="'+style+'"'),style)
  assert.ok(body.indexOf('AuthorOrderBody3')<body.indexOf('AuthorOrderBody2'))
  assert.match(strFromU8(archive['word/header1.xml']),/RunningAuditHeader13/u)
  assert.match(strFromU8(archive['word/footer1.xml']),/RunningAuditFooter13[\s\S]*PAGE/u)
  await loc('#tab-layout').click()
  await loc('#ribbon-paper').selectOption('A4')
  await loc('.status-page-proof').click()
  const physical=loc('#page-proof-canvas[data-rendered-page="1"]')
  await physical.waitFor({timeout:40_000})
  await loc('#page-proof-status').filter({hasText:'210 × 297 mm'}).waitFor()
  const hp=await physical.boundingBox()
  await physical.dblclick({position:{x:hp.width/2,y:hp.height-3}})
  assert.equal(await loc('dialog [name=running-footer]').inputValue(),'RunningAuditFooter13')
  assert.equal(await loc('dialog [name=running-footer]').evaluate(el=>document.activeElement===el),true)
  await loc('dialog [name=running-footer]').fill('RunningProofFooter13')
  await loc('dialog button[type=submit]').click()
  await physical.waitFor({timeout:40_000})
  assert.equal((await stored()).footer,'RunningProofFooter13','saving from a proof reopens the actual layout with the saved footer')
  await p.keyboard.press('Escape')
  await loc('#export-top').click()
  await loc('dialog [data-action=pdf]').click()
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:55_000})
  const task=getDocument({data:new Uint8Array(await readFile(paper)),verbosity:0})
  try {
    const pdf=await task.promise
    const sheet=async n=>{
      const page=await pdf.getPage(n)
      return (await page.getTextContent()).items.map(row=>row.str||'').join(' ').replace(/ +/g,' ')
    }
    assert.doesNotMatch(await sheet(1),/Running(?:AuditHeader|ProofFooter)13/u)
    for(let i=2;i<pdf.numPages;i++) {
      assert.match(await sheet(i),/RunningAuditHeader13/u)
      assert.match(await sheet(i),/RunningProofFooter13/u)
    }
  } finally {await task.destroy()}
  assert.deepEqual(run.errors,[])
  await stop(app);app=undefined
  const next=await launch(join(dir,'profile')); app=next.app
  const reloaded=await next.page.evaluate(async()=> (await window.warraq.startup()).book.project)
  assert.deepEqual(reloaded.chapters.map(c=>c.id),[ids[0],ids[1],ids[3],ids[2]])
  assert.equal(reloaded.footer,'RunningProofFooter13')
  console.log('✓ Chapter pointer/keyboard/context moves, undo, save and actual output order, native header/footer, Heading 4, Subtitle and Pull quote.')
} finally {await stop(app);await rm(dir,{recursive:true,force:true})}
