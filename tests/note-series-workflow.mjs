import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8,unzipSync } from 'fflate'
import { launch,stop } from './launch.mjs'

const root=await mkdtemp(join(tmpdir(),'warraq-typed-notes-'))
const profile=join(root,'profile'), output=join(root,'Typed author notes.docx')
let app
try {
  const run=await launch(profile); app=run.app
  const p=run.page, loc=s=>p.locator(s), form=loc('dialog[open] form')
  const marks=loc('#editor .ProseMirror sup[data-warraq-note]')
  const editor=loc('#editor .ProseMirror')
  const summaries=loc('#sheet-notes [data-note]')
  const values=()=>marks.evaluateAll(els=>els.map(el=>({mark:el.innerText,...JSON.parse(el.dataset.warraqNote)})))
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog,Menu},target)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath:target})
    Menu.prototype.popup = function(options={}) {
      const selected = this.items.find(item=>item.label==='تعديل الحاشية…')
      selected?.click(selected,options.window,{})
      options.callback?.()
    }
  },output)
  await loc('#welcome [data-action=new]').click()
  await form.locator('[name=title]').fill('ورقة ملاحظات المترجم')
  await form.locator('[type=submit]').click()
  await editor.locator('p').last().click()
  await p.keyboard.insertText('هذا نصٌّ تجريبي.')
  await loc('#tab-references').click()
  const add=async(series,text)=>{
    await loc('#ribbon-references [data-action=new-note]').click()
    await form.locator('[name=series]').selectOption(series)
    await form.locator('[name=text]').fill(text)
    await form.locator('[type=submit]').click()
    await form.waitFor({state:'hidden'})
    await editor.focus()
    await p.keyboard.press('Control+End')
  }
  await add('','Legacy one')
  await add('translator','أنجزتُ هذه الترجمة للاختبار.')
  await add('explanation','إيضاح باقٍ مع موضعه.')
  await add('','Legacy two')
  await add('reference','Reference checked.')
  assert.deepEqual(await marks.allTextContents(),['[١]','[T1]','[E1]','[٢]','[R1]'])
  assert.match(await summaries.nth(1).innerText(),/ملاحظات المترجم/u)

  // Jump-to-note summaries and their separate, keyboard-accessible Edit
  // buttons must identify the same anchors, even when the icon has no text.
  const explanationEdit=loc('#sheet-notes [data-edit-note="2"]')
  assert.match(await explanationEdit.getAttribute('aria-label'),/E1/u)
  await explanationEdit.focus()
  await p.keyboard.press('Enter')
  assert.equal(await form.locator('[name=series]').inputValue(),'explanation')
  assert.equal(await form.locator('[name=text]').inputValue(),'إيضاح باقٍ مع موضعه.')
  await p.keyboard.press('Escape')
  await form.waitFor({state:'hidden'})

  // Editing the category preserves the anchor and renumbers only that series.
  const initial = await values()
  await marks.nth(2).click({button:'right'})
  await form.locator('[name=series]').selectOption('translator')
  await form.locator('[type=submit]').click()
  await form.waitFor({state:'hidden'})
  assert.deepEqual(await marks.allTextContents(),['[١]','[T1]','[T2]','[٢]','[R1]'])
  await editor.focus()
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('#editor sup[data-warraq-note]')).some(el=>el.textContent==='[E1]'))
  assert.deepEqual(await marks.allTextContents(),['[١]','[T1]','[E1]','[٢]','[R1]'])
  assert.equal((await values())[2].text,'إيضاح باقٍ مع موضعه.')
  assert.equal((await values())[2].anchorId,initial[2].anchorId)

  // Select only the final note atom in the actual editor, then copy/paste via
  // the system clipboard. The pasted anchor has its own derived reference.
  await marks.last().evaluate(el=>{
    const sel=getSelection()
    const range=document.createRange()
    range.selectNode(el)
    sel.removeAllRanges()
    sel.addRange(range)
  })
  await editor.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  await p.keyboard.press('Control+c')
  await editor.locator('p').last().evaluate(el=>{
    getSelection().collapse(el,0)
  })
  await editor.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  await p.keyboard.press('Control+v')
  await marks.filter({hasText:/^\[R2\]$/u}).waitFor()
  const pasted = (await values()).filter(note=>note.series==='reference')
  assert.equal(pasted.length,2)
  assert.notEqual(pasted[0].anchorId,initial.at(-1).anchorId)
  assert.equal(pasted[1].anchorId,initial.at(-1).anchorId)
  assert.equal(pasted[0].text,'Reference checked.')
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>document.querySelectorAll('#editor sup[data-warraq-note]').length===5)
  await loc('#saved[data-status=ok]').waitFor()
  const first=await values()
  await loc('#export-top').click()
  await loc('dialog [data-action=word-book]').click()
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:30_000})
  const archive=unzipSync(await readFile(output))
  const native=strFromU8(archive['word/document.xml'])
  assert.equal((native.match(/w:customMarkFollows="1"/g)||[]).length,3)
  assert.match(strFromU8(archive['word/footnotes.xml']),/أنجزتُ هذه الترجمة للاختبار/u)
  assert.deepEqual(run.errors,[])
  await stop(app);app=undefined
  const reopened=await launch(profile); app=reopened.app
  const reopenedNotes = reopened.page.locator('#editor sup[data-warraq-note]')
  await reopenedNotes.first().waitFor()
  assert.deepEqual(await reopenedNotes.evaluateAll(els=>els.map(el=>({mark:el.innerText,...JSON.parse(el.dataset.warraqNote)}))),first)
  assert.deepEqual(reopened.errors,[])
  console.log('✓ Typed Arabic author notes: native insertion, independent marks, edit and undo, rich copy and paste, save/reopen, exact native DOCX anchors.')
} finally { await stop(app); await rm(root,{recursive:true,force:true}) }
