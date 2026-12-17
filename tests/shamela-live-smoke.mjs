import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

// Deliberate public-data check only. CI and the ordinary test scripts never call Shamela.
if (process.env.WARRAQ_LIVE_SHAMELA !== '1') {
  console.log('Set WARRAQ_LIVE_SHAMELA=1 to run the live public Shamela smoke test.')
} else {
  const dir = await mkdtemp(join(tmpdir(), 'warraq-live-shamela-'))
  let app
  try {
    const run = await launch(join(dir,'profile'))
    app = run.app
    const p = run.page, loc = s => p.locator(s)
    p.setDefaultTimeout(30_000)
    await p.setViewportSize({width:760,height:550})
    await loc('#welcome').waitFor()
    await loc('button[data-action=new]:visible').click()
    await loc('dialog [name=title]').fill('تجربة المصادر')
    await loc('dialog button[type=submit]').click()
    await loc('#title').filter({hasText:'تجربة المصادر'}).waitFor()
    await loc('#tab-insert').click()
    await loc('button[data-action=sources]:visible').click()
    await loc('[name=shamela-phrase]').fill('ومن هديه في الصلاة')
    await loc('[name=shamela-title]').fill('زاد المعاد')
    await loc('[name=shamela-author]').fill('ابن القيم')
    await loc('#shamela-search').click()
    const results = loc('[data-shamela-hit]').filter({hasText:'زاد المعاد'})
    await results.first().waitFor()
    const available = [...new Set(await results.locator('strong').allTextContents())]
    const selected = results.first()
    const [bookId,pageId] = (await selected.getAttribute('data-shamela-hit')).split(':').map(Number)
    await selected.click()
    const textarea = loc('#shamela-page-text')
    await textarea.waitFor()
    const opening = await textarea.evaluate(el => {
      const m = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?=[\s.,،؛:!؟])/u.exec(el.value)
      if (!m) throw Error('No word available to quote')
      el.setSelectionRange(m.index,m.index+m[0].length)
      el.dispatchEvent(new Event('select'))
      return m[0]
    })
    await loc('#shamela-insert').click()
    const quote = loc('#editor [data-warraq-source-quote]')
    await quote.waitFor()
    const attrs = JSON.parse(await quote.getAttribute('data-warraq-source-quote'))
    assert.equal(attrs.text,opening)
    assert.equal(attrs.origin.kind,'shamela')
    assert.deepEqual([attrs.origin.bookId,attrs.origin.pageId],[bookId,pageId])
    assert.ok(attrs.origin.printedPage)
    assert.equal(await loc('#editor .quote-box').count(),0)
    await loc('#saved[data-status=ok]').waitFor()
    await loc('button[data-action=sources]:visible').click()
    await loc('.shamela-direct summary').click()
    await loc('[name=shamela-link]').fill('https://shamela.ws/book/21713/459')
    await loc('#shamela-open-link').click()
    await loc('#shamela-digital-page').filter({hasText:'٤٥٩'}).waitFor()
    const longPage = await loc('#shamela-page-text').inputValue()
    assert.ok(longPage.length > 500)
    await loc('#shamela-insert-full').click()
    await quote.nth(1).waitFor()
    const longQuote = JSON.parse(await quote.nth(1).getAttribute('data-warraq-source-quote'))
    assert.equal(longQuote.text,longPage)
    assert.equal(longQuote.origin.printedPage,'١/ ٤٩٣')
    assert.equal(longQuote.origin.pageId,459)
    await loc('#saved[data-status=ok]').waitFor()
    assert.deepEqual(run.errors,[])
    console.log(JSON.stringify({live:true, editionsReturned:available, quotedTitle:attrs.source,
      printedPage:attrs.origin.printedPage, digitalRecord:attrs.origin.pageId, exactInline:true,
      exactFullPublicPageChars:longQuote.text.length}))
  } finally {
    await stop(app)
    await rm(dir,{recursive:true,force:true})
  }
}
