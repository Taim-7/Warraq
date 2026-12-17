import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

for (const [lang, width] of [['ar',760],['en',1360]]) {
  const profile = await mkdtemp(join(tmpdir(),'warraq-reader-return-'))
  let app
  try {
    const opened = await launch(profile)
    const p = opened.page
    app = opened.app
    await p.setViewportSize({width,height:820})
    const l = (s) => p.locator(s)
    if (lang === 'en') {
      await l('[data-action=settings]:visible').first().click()
      await l('dialog [name=locale]').selectOption('en')
      await l('dialog button[type=submit]').click({noWaitAfter:true})
      await p.waitForFunction(()=>document.documentElement.lang === 'en')
    }
    await l('#welcome [data-action=sample]').click()
    await l('dialog [data-action=sample-manuscript]').click()
    await l('#editor .ProseMirror').waitFor()
    const original = await l('#editor h1').innerText()
    const first = l('#editor .ProseMirror > p').first()
    await first.click()
    await p.keyboard.insertText('readerReturnAnchor')
    await l('#saved[data-status=ok]').waitFor()
    await l('#top-quick [data-action=preview]').click()
    const volumes = l('.reader-hierarchy details')
    await volumes.last().locator('summary').click()
    const target = volumes.last().locator('[data-reader-jump]').first()
    const id = await target.getAttribute('data-reader-jump')
    const title = (await target.innerText()).trim()
    await target.click()
    await l('[data-reader-jump][aria-current=location][data-reader-jump="'+id+'"]').waitFor()
    const slot = l('[data-reader-slot="'+id+'"]')
    await slot.locator('h1').waitFor()
    await l('.reader-hierarchy details summary').first().click()
    const firstOpen = await volumes.first().evaluate(el => el.open)
    await p.evaluate(() => { document.querySelector('#print').scrollTop += 114 })
    await p.evaluate(() => new Promise(requestAnimationFrame))
    const before = await slot.evaluate(el => el.getBoundingClientRect().top)
    const covers = l('#preview-cover')
    await covers.focus()
    await p.keyboard.press('Space')
    assert.equal(await covers.evaluate(el => document.activeElement === el),true)
    assert.equal(await volumes.first().evaluate(el => el.open),firstOpen)
    assert.equal(await l('.continuous-book > .paper-cover:visible').count(),0)
    assert.ok(Math.abs(await slot.evaluate(el => el.getBoundingClientRect().top) - before) < 4)
    await p.keyboard.press('Space')
    assert.ok(await l('.continuous-book > .paper-cover:visible').count() > 0)
    if (lang === 'ar') await p.keyboard.press('Escape')
    else await l('#print [data-action=write]').click()
    await l('#editor .ProseMirror').waitFor()
    assert.equal(await l('#editor h1').innerText(),original)
    assert.ok((await l('#editor .ProseMirror').innerText()).includes('readerReturnAnchor'))
    await l('#top-quick [data-action=preview]').click()
    await volumes.last().locator('summary').click()
    await target.click()
    await l('[data-reader-jump][aria-current=location][data-reader-jump="'+id+'"]').waitFor()
    await l('#print [data-action=reader-edit-chapter]').click()
    await l('#editor h1').filter({hasText:title}).waitFor()
    assert.equal(await l('#editor .ProseMirror').count(),1)
    assert.equal(await l('#editor .ProseMirror').evaluate(el=>getComputedStyle(el).direction),'rtl')
    assert.deepEqual(opened.errors,[])
    console.log('✓ '+lang+' '+width+'px: cover toggle preserves scroll and focus; write and edit shown chapter remain distinct')
  } finally {
    await stop(app).catch(()=>{})
    await rm(profile,{recursive:true,force:true})
  }
}
