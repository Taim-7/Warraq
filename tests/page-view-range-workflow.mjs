import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { launch, stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-range-'))
const sliced=join(dir,'range.pdf')
let app
try {
  const active=await launch(join(dir,'profile')); app=active.app
  const p=active.page, loc=s=>p.locator(s)
  const bibliography='Tanzil Project'
  p.setDefaultTimeout(14_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog},file)=>{
    globalThis.fixtureSaveCount=0
    dialog.showSaveDialog=async()=>{
      globalThis.fixtureSaveCount++
      return {canceled:false,filePath:file}
    }
  },sliced)
  await loc('#welcome [data-action=new]').click()
  await loc('dialog [name=title]').fill('كتاب اختبار الأوراق')
  await loc('dialog button[type=submit]').click()
  const prose=loc('#editor .ProseMirror')
  await prose.locator('p').first().click()
  await p.keyboard.insertText('PrintedLeaf01')
  await p.keyboard.press('End')
  await loc('#tab-insert').click()
  await loc('#ribbon-insert [data-action=insert-quran]').click()
  await loc('[data-sura="112"]').click()
  await loc('dialog button[type=submit]').click()
  await prose.locator('[data-warraq-source-quote]').waitFor()
  await p.keyboard.press('Control+End')
  for(let n=2;n<=20;n++){
    await p.keyboard.press('Control+Enter')
    await p.keyboard.insertText('PrintedLeaf'+String(n).padStart(2,'0'))
  }
  await loc('#saved[data-status=ok]').waitFor()
  assert.equal(await prose.locator('[data-warraq-page-break]').count(),19)

  await loc('.status-page-proof').click()
  await loc('#page-proof-scope').selectOption('book')
  await loc('#page-proof-canvas[data-rendered-page="1"]').waitFor({timeout:55_000})
  await loc('#proof-range-credits').waitFor({state:'attached'})
  await loc('#page-proof-status').filter({hasText:'148 × 210 mm'}).waitFor()
  assert.ok(await loc('#page-proof-canvas').evaluate(c=>c.clientHeight>110))
  // Same-size cover and body sheets. The cover bleeds to the physical edge;
  // compare samples away from the outermost antialiased pixel.
  const cover=await loc('#page-proof-canvas').evaluate(canvas=>{
    const ctx=canvas.getContext('2d'), w=canvas.width, h=canvas.height
    return { size:[w,h], colors:[[4,4],[w-5,4],[4,h-5],[w-5,h-5]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data.slice(0,3))) }
  })
  assert.ok(cover.colors.every(([r,g,b])=>r<230&&g<230&&b<230),JSON.stringify(cover))
  await loc('[data-action=proof-next]').click()
  await loc('#page-proof-canvas[data-rendered-page="2"]').waitFor()
  assert.deepEqual(await loc('#page-proof-canvas').evaluate(c=>[c.width,c.height]),cover.size)
  const view=loc('#page-proof-scroll')
  await view.evaluate(el=>{el.scrollTop+=el.firstElementChild.querySelector('[data-proof-sheet="2"]').clientHeight+22})
  await loc('#page-proof-canvas[data-rendered-page="3"]').waitFor()
  assert.ok(await loc('[data-proof-sheet]').count()<=6,'only the nearby real sheets use canvases')
  await p.keyboard.press('Escape')
  await loc('#export-top').click()
  await loc('dialog [data-action=page-range]').click()
  await loc('#page-proof-canvas[data-rendered-page="1"]').waitFor({timeout:55_000})
  assert.equal(await loc('#page-proof-scope').inputValue(),'book')
  assert.equal(await loc('#proof-ranges').getAttribute('open'),'')
  const range=loc('#proof-range-text')
  await range.fill('٩٩')
  await loc('[data-action=proof-range]').click()
  await loc('#proof-range-status').filter({hasText:'أدخل أوراقًا'}).waitFor()
  assert.equal(await app.evaluate(()=>globalThis.fixtureSaveCount),0)
  await range.fill('١٧–١٩')
  await loc('[data-action=proof-range]').click()
  await loc('#proof-range-status').filter({hasText:'حُفظت أوراق PDF'}).waitFor({timeout:75_000})
  const task=getDocument({data:new Uint8Array(await readFile(sliced)),verbosity:0})
  try {
    const pdf=await task.promise
    assert.equal(pdf.numPages,4,'three requested physical pages plus the compulsory acknowledgements')
    for(let i=1;i<=3;i++){
      const page=await pdf.getPage(i)
      const words=(await page.getTextContent()).items.map(item=>item.str||'').join(' ')
      assert.match(words,new RegExp('PrintedLeaf'+(15+i)+'\\b'))
      assert.match(words,new RegExp('\\b'+(16+i)+'\\b'),'folio retains original physical number')
    }
    const text=(await (await pdf.getPage(4)).getTextContent()).items.map(item=>item.str||'').join(' ')
    assert.ok(text.includes(bibliography))
  } finally { await task.destroy() }
  assert.deepEqual(active.errors,[])
  console.log('✓ Scroll actual A5 sheets, full-edge cover, exact physical range 17–19, original folios and required source credits.')
} finally {await stop(app);await rm(dir,{force:true,recursive:true})}
