import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

for (const [lang, width] of [['ar', 760], ['en', 1360]]) {
  const dir = await mkdtemp(join(tmpdir(), 'warraq-dialog-focus-'))
  let app
  try {
    const run = await launch(dir)
    app = run.app
    const p = run.page, l = (s) => p.locator(s)
    await p.setViewportSize({width,height:820})
    if (lang === 'en') {
      await l('[data-action=settings]:visible').first().click()
      await l('dialog [name=locale]').selectOption('en')
      await l('dialog button[type=submit]').click({noWaitAfter:true})
      await p.waitForFunction(() => document.documentElement.lang === 'en')
    }
    const sample = l('#welcome [data-action=sample]')
    await sample.focus()
    await p.keyboard.press('Enter')
    const openExample = l('dialog [data-action=sample-translation]')
    await openExample.focus()
    await p.keyboard.press('Enter')
    await l('dialog.translation-example, dialog .translation-example').waitFor()
    const focusInside = () => p.evaluate(() => document.querySelector('#modal').contains(document.activeElement))
    assert.equal(await focusInside(), true, 'focus stays inside the replacement dialog')
    await l('dialog [data-action=sample]').focus()
    await p.keyboard.press('Enter')
    await openExample.waitFor()
    assert.equal(await focusInside(), true, 'focus stays inside when returning to examples')
    await p.keyboard.press('Escape')
    await l('#modal').waitFor({state:'hidden'})
    assert.equal(await sample.evaluate(el => document.activeElement === el), true, 'dismissal returns to the original opener')
    assert.deepEqual(run.errors, [])
    console.log('✓ ' + lang + ' ' + width + ' px: keyboard focus survives dialog replacement and Escape returns to original opener')
  } finally {
    await stop(app).catch(() => {})
    await rm(dir, {recursive:true, force:true})
  }
}
