import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { launch, stop } from './launch.mjs'

const profile = await mkdtemp(join(tmpdir(), 'warraq-translation-'))
const output = join(profile, 'translated.docx')
let app, page
const loc = s => page.locator(s)
const action = s => loc('button[data-action="' + s + '"]:visible').first().click()
const btn = s => loc('[data-seg-' + s + ']')
const text = () => loc('textarea[name=segment-text]')
async function open() {
  await loc('#tab-view').click()
  await action('translate')
  await text().waitFor()
}
try {
  ;({app, page} = await launch(profile))
  await page.setViewportSize({width:760,height:550})
  await action('sample'); await action('sample-manuscript')
  await loc('#editor .ProseMirror').waitFor()
  const initial = await page.evaluate(async()=> (await window.warraq.startup()).book)
  await open()
  assert.equal(await text().getAttribute('dir'), 'ltr')
  assert.match(await loc('[data-seg-source]').innerText(), /[\u0600-\u06ff]/)
  assert.ok(await loc('#modal').evaluate(el => {
    const source = el.querySelector('[data-seg-source]').getBoundingClientRect()
    const target = el.querySelector('[name=segment-text]').getBoundingClientRect()
    return el.scrollWidth <= el.clientWidth + 2 && Math.abs(source.top-target.top) < 24 &&
      source.left >= target.right && source.width >= 250 && target.width >= 250
  }), 'the author sees source and target next to each other at 760×550')
  if (process.env.WARRAQ_SCREENSHOTS) await page.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'translate-paragraph-760.png'),animations:'disabled'})
  await text().fill('Independent English draft')
  assert.equal(await btn('next').isDisabled(), true)
  await page.keyboard.press('Escape')
  assert.equal(await loc('dialog[open]').count(), 1)
  await btn('save').click()
  await btn('review').click()
  await loc('[data-seg-status]').filter({hasText:'الفقرة 2'}).waitFor()
  await btn('prev').click()
  assert.equal(await text().inputValue(), 'Independent English draft')
  assert.equal(await btn('export').isDisabled(), true)
  await page.evaluate(async()=> {
    const {project}= (await window.warraq.startup()).book
    const data=await window.warraq.translationSegments(project.id,project.active)
    try { await window.warraq.exportTranslationChapter(project.id,project.active) }
    catch { return }
    throw new Error('Export accepted an unreviewed chapter')
  })
  await btn('next').click()
  while (await btn('export').isDisabled()) {
    const source = await loc('[data-seg-source]').innerText()
    await text().fill('Reviewed English paragraph')
    await btn('review').click()
    await page.waitForFunction(previous => document.querySelector('[data-seg-source]').textContent !== previous ||
      !document.querySelector('[data-seg-export]').disabled, source)
  }
  await app.evaluate(({dialog}, output) => {
    dialog.showSaveDialog = async () => ({canceled:false,filePath:output})
  }, output)
  await btn('export').click()
  await loc('#toast').filter({hasText:'صُدّر الفصل المراجع'}).waitFor()
  const xml = strFromU8(unzipSync(await readFile(output))['word/document.xml'])
  assert.match(xml, /Independent English draft/)
  assert.doesNotMatch(xml, /[\u0600-\u06ff]/)
  await action('close')
  assert.deepEqual(await page.evaluate(async()=> (await window.warraq.startup()).book.section),initial.section)
  const paragraph = loc('#editor .ProseMirror > p').filter({hasText:/[\u0600-\u06ff]/}).last()
  await paragraph.click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' تغير المصدر')
  await page.waitForFunction(async () => {
    const {project}= (await window.warraq.startup()).book
    return (await window.warraq.translationSegments(project.id, project.active)).parts.some(p => p.text.includes('تغير المصدر'))
  })
  await open()
  await loc('details summary').filter({hasText:'مسودات تغيّر نصها'}).waitFor()
  assert.equal(await btn('export').isDisabled(), true)
  await action('close')
  await stop(app);app=undefined
  ;({app, page} = await launch(profile))
  await open()
  const stored = await page.evaluate(async()=> {
    const {project}= (await window.warraq.startup()).book
    return window.warraq.translationSegments(project.id, project.active)
  })
  assert.equal(stored.segments[stored.keys.filter(Boolean)[0]].text,'Independent English draft')
  console.log('✓ Narrow RTL translation UI, retained drafts, source edit review guard and native DOCX export')
} finally {
  await stop(app).catch(()=>{})
  await rm(profile,{recursive:true,force:true})
}
