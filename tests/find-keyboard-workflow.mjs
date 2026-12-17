import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

for (const lang of ['ar', 'en']) {
  const profile = await mkdtemp(join(tmpdir(), 'warraq-find-keyboard-'))
  let app
  try {
    const opened = await launch(profile)
    const p = opened.page
    app = opened.app
    await p.setViewportSize({width:760,height:820})
    const l = (s) => p.locator(s)
    if (lang === 'en') {
      await l('[data-action=settings]:visible').first().click()
      await l('dialog [name=locale]').selectOption('en')
      await l('dialog button[type=submit]').click({noWaitAfter:true})
      await p.waitForFunction(() => document.documentElement.lang === 'en')
    }
    await l('#welcome [data-action=sample]').click()
    await l('dialog [data-action=sample-manuscript]').click()
    await l('#editor .ProseMirror').waitFor()
    await p.keyboard.press('Control+f')
    const input = l('#panel input[name=find]')
    await input.waitFor()
    const fillAndEnter = (text, composing = false, thenText = '') => input.evaluate((el, args) => {
      el.focus()
      el.value = args.text
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: args.composing, bubbles: true, cancelable: true }))
      if (args.thenText) {
        el.value = args.thenText
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }, { text, composing, thenText })
    const target = 'تقسيمه والترجمة'
    await fillAndEnter('هذا كتاب تجريبي', true)
    await l('#find-results mark').filter({hasText:'هذا كتاب تجريبي'}).waitFor()
    assert.equal(await input.evaluate(el => document.activeElement === el), true)
    assert.equal(await p.evaluate(() => getSelection().toString()), '')
    await fillAndEnter('هذا كتاب تجريبي', false, target)
    await l('#find-results mark').filter({hasText:target}).waitFor()
    assert.equal(await input.evaluate(el => document.activeElement === el), true)
    assert.equal(await p.evaluate(() => getSelection().toString()), '')
    await fillAndEnter(target)
    await p.waitForFunction(expected => getSelection().toString() === expected, target)
    // Keyboard users can format a found range and immediately reopen Find.
    // Delay paint callbacks to expose a focus restore that would race that action.
    await p.evaluate(() => {
      const native = window.requestAnimationFrame.bind(window)
      window.findFixtureNativeFrame = native
      window.requestAnimationFrame = callback => native(time => setTimeout(() => callback(time), 340))
    })
    await l('#ribbon-home [data-action=bold]').focus()
    await p.keyboard.press('Enter')
    await p.keyboard.press('Control+f')
    await input.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())))
    await p.evaluate(() => { window.requestAnimationFrame = window.findFixtureNativeFrame })
    assert.equal(await input.evaluate(el => document.activeElement === el), true,
      'opening Find wins over a pending formatting focus')
    await l('#editor .ProseMirror strong').filter({hasText:target}).waitFor()
    await fillAndEnter(target)
    await p.waitForFunction(expected => getSelection().toString() === expected, target)
    assert.equal(await l('#editor .ProseMirror').evaluate(el => getComputedStyle(el).direction), 'rtl')
    const editor = l('#editor .ProseMirror')
    // Closing Find by keyboard or pointer must not leave focus on <body>.
    // Resume at the selected words, not another paragraph or chapter.
    await p.keyboard.press('Control+f')
    await input.press('Escape')
    await input.waitFor({state:'detached'})
    assert.equal(await editor.evaluate(el=>document.activeElement===el), true)
    assert.equal(await p.evaluate(()=>getSelection().toString()),target)
    await p.keyboard.press('Control+f')
    await l('#find-close').click()
    assert.equal(await editor.evaluate(el=>document.activeElement===el), true)
    assert.equal(await p.evaluate(()=>getSelection().toString()),target)
    await p.keyboard.press('Control+f')
    await input.fill(target)
    await l('#find-results button').first().focus()
    await p.keyboard.press('Escape')
    assert.equal(await editor.evaluate(el=>document.activeElement===el), true)
    assert.equal(await p.evaluate(()=>getSelection().toString()),target)
    assert.deepEqual(opened.errors, [])
    console.log('✓ ' + lang + ' 760px: early Enter selects the current query only; IME stays put and dismissing Find returns focus to the selected passage.')
  } finally {
    await stop(app).catch(() => {})
    await rm(profile, { recursive:true, force:true })
  }
}
