import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launch, stop } from './launch.mjs'

const profile=await mkdtemp(join(tmpdir(),'warraq-workspace-'))
let app,page
const loc=s=>page.locator(s)
const act=async s=>{
  const selector='button[data-action="'+s+'"]:visible'
  const d=loc('dialog[open] '+selector)
  await (await d.count() ? d : loc(selector)).first().click()
}
async function start() {
  const r=await launch(profile)
  app=r.app;page=r.page
  await page.setViewportSize({width:1160,height:840})
}
async function workspace() {
  await loc('#tab-view').click()
  await act('translate')
  await loc('.translation-columns').waitFor()
  if (await loc('[data-seg-legacy]').count()) await loc('[data-seg-legacy]').click()
}
try {
  await start()
  await loc('#welcome h1').waitFor()
  await act('sample');await act('sample-manuscript')
  await loc('#editor .ProseMirror').waitFor()
  const initial=await page.evaluate(async()=> (await window.warraq.startup()).book)
  await page.evaluate(async()=> { const {project}= (await window.warraq.startup()).book; const data=await window.warraq.translation(project.id,project.active); await window.warraq.saveTranslation(project.id,project.active,"",data.sourceRevision,false) })
  await workspace()
  assert.match(await loc('.translation-source').innerText(), /[\u0600-\u06ff]/)
  const draft=loc('textarea[name=translation-text]')
  const reviewed=loc('button[value=reviewed]')
  await draft.fill('Independent review draft')
  await page.keyboard.press('Escape')
  assert.equal(await loc('dialog[open]').count(),1)
  await reviewed.click()
  await loc('dialog p[aria-live=polite]').filter({hasText:'تمت المراجعة'}).waitFor()
  await loc('[data-translation-copy]').click()
  await loc('#toast').filter({hasText:'نُسخ نص الترجمة'}).waitFor()
  assert.equal(await app.evaluate(({clipboard})=>clipboard.readText()),'Independent review draft')
  if (process.env.WARRAQ_SCREENSHOTS) await page.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'manual-translation.png')})
  await act('close')
  assert.deepEqual(await page.evaluate(async()=> (await window.warraq.startup()).book.section),initial.section)
  const line=loc('#editor .ProseMirror > p').last()
  await line.click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' تغير المصدر')
  await loc('#saved[data-status=ok]').waitFor()
  await workspace()
  await loc('dialog p[aria-live=polite]').filter({hasText:'تغيّر نص المصدر'}).waitFor()
  assert.equal(await draft.inputValue(),'Independent review draft')
  await act('close')
  await loc('#tab-file').click()
  await act('library')
  await loc('[data-trash-book]').click()
  await loc('dialog button[type=submit]').click()
  await loc('#welcome h1').waitFor()
  await act('book-trash')
  await loc('[data-restore-book]').waitFor({state:'attached'})
  assert.equal(await page.evaluate(async()=> (await window.warraq.shelf()).length),0)
  await stop(app);app=undefined
  await start()
  await loc('#welcome h1').waitFor()
  await act('library')
  await act('book-trash')
  await loc('[data-restore-book]').click()
  await loc('dialog.book-trash').filter({hasText:'المحذوفات فارغة'}).waitFor()
  await loc('dialog [data-action=library]').click()
  await loc('dialog [data-open]').click()
  await loc('#editor .ProseMirror').waitFor()
  assert.equal(await page.evaluate(async()=> (await window.warraq.startup()).book.project.id),initial.project.id)
  await workspace()
  assert.equal(await loc("textarea[name=translation-text]").inputValue(),'Independent review draft')
  console.log('✓ Manual translation preserves the source; stale revision and draft survive restart and confirmed trash/restore')
} finally {
  await stop(app).catch(()=>{})
  await rm(profile,{recursive:true,force:true})
}
