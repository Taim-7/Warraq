import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {launch,stop} from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-volume-order-')), profile=join(dir,'profile')
let app
const layout=p=>{
  const groups=[]
  for (const c of p.chapters) {
    if (!groups.length||p.starts.includes(c.id)) groups.push([])
    groups.at(-1).push(c.id)
  }
  return groups
}
try{
  const view=await launch(profile);app=view.app
  const p=view.page,loc=s=>p.locator(s), row=id=>loc(`[data-outline-volume="${id}"]`)
  const grip=id=>loc(`[data-chapter-grip="${id}"]`), vg=id=>loc(`[data-volume-grip="${id}"]`)
  const stored=()=>p.evaluate(async()=> (await window.warraq.startup()).book.project)
  const waitFor=groups=>p.waitForFunction(expected=>{
    const rows=[...document.querySelectorAll('.volume-outline')]
    return JSON.stringify(rows.map(v=>[...v.querySelectorAll('[data-outline-chapter]')].map(c=>c.dataset.outlineChapter)))===JSON.stringify(expected)
  },groups)
  await p.setViewportSize({width:760,height:550})
  p.setDefaultTimeout(14_000)
  await app.evaluate(({Menu})=>{
    Menu.prototype.popup=function(opts={}){
      const item=this.items.find(v=>v.label===globalThis.orderCommand&&v.enabled)
      item?.click(item,opts.window,{})
      opts.callback?.()
    }
  })
  await loc('#welcome [data-action=sample]').click()
  await loc('dialog [data-action=sample-manuscript]').click()
  await loc('#editor .ProseMirror').waitFor()
  const original=await stored(), [v1,v2,v3]=layout(original), intro=v1[0], d=v2[1];
  const work=await p.evaluate(async ({id,d})=>await window.warraq.read(id,d),{id:original.id,d})
  await row(v1[1]).locator('[data-outline-toggle=volume]').click()
  await grip(d).press('Enter')
  await loc('dialog [name=order-volume]').selectOption(v1[1])
  await loc('dialog [name=order-place]').selectOption('start')
  await loc('dialog button[type=submit]').click()
  const movedFirst=[[intro,d,...v1.slice(1)],v2.filter(c=>c!==d),v3]
  await waitFor(movedFirst)
  assert.deepEqual(layout(await stored()),movedFirst)
  assert.equal(await grip(d).isVisible(),true,'destination expands so the moved chapter remains reachable')
  assert.equal(await grip(d).evaluate(el=>document.activeElement===el),true)
  await app.evaluate(()=>{globalThis.orderCommand='نقل الفصل…'})
  await grip(d).click({button:'right'})
  await loc('dialog [name=order-place]').selectOption('after')
  await loc('dialog [name=order-chapter]').selectOption(v1[2])
  await loc('dialog button[type=submit]').click()
  const sibling=[[intro,v1[1],v1[2],d,...v1.slice(3)],movedFirst[1],v3]
  await waitFor(sibling)
  assert.deepEqual(layout(await stored()),sibling)
  const upper=row(v1[1]);await upper.scrollIntoViewIfNeeded()
  // Collapse the chapter bodies so both volume-level drop targets are in view.
  for(const id of [v1[1],v2[0]]) {
    const toggle=row(id).locator('[data-outline-toggle=volume]')
    if(await toggle.getAttribute('aria-expanded')==='true') await toggle.click()
  }
  await p.evaluate(()=>{
    window.warraqDragTrace=[]
    for(const type of ['pointerdown','pointerup','dragstart','dragenter','dragover','drop','dragend']) document.addEventListener(type,ev=>{
      if(window.warraqDragTrace.length>45)return
      const row=ev.target.closest('[data-outline-volume],[data-outline-chapter]')
      window.warraqDragTrace.push({type,element:ev.target.tagName,record:row?.dataset.outlineVolume||row?.dataset.outlineChapter,
        y:ev.clientY,top:row?.getBoundingClientRect().top,types:[...(ev.dataTransfer?.types||[])]})
    },true)
  })
  const handle=vg(v2[0]);await handle.scrollIntoViewIfNeeded()
  const from=await handle.boundingBox(), to=await upper.boundingBox()
  assert.ok(from&&to)
  const origins=await p.evaluate(x=>x.map(([a,b])=>document.elementFromPoint(a,b)?.closest('[data-outline-volume]')?.dataset.outlineVolume),
    [[from.x+from.width/2,from.y+from.height/2],[to.x+40,to.y+6]])
  assert.deepEqual(origins,[v2[0],v1[1]],'volume grips and both drop targets are unobstructed at minimum window size')
  await p.mouse.move(from.x+from.width/2,from.y+from.height/2)
  await p.mouse.down()
  await p.mouse.move(to.x+40,to.y+6,{steps:12})
  await p.mouse.move(to.x+43,to.y+7,{steps:3})
  await p.mouse.up()
  const swapped=[[intro,...sibling[1]],sibling[0].slice(1),v3]
  try {await waitFor(swapped)} catch(error) {
    console.error('Synthetic volume drag trace',JSON.stringify({wanted:swapped,stored:layout(await stored()),from,to,origins,events:await p.evaluate(()=>window.warraqDragTrace)}))
    throw error
  }
  assert.equal((await stored()).active,original.active,'volume moves do not change the writing cursor chapter')
  assert.deepEqual(layout(await stored()),swapped)
  await loc('[data-action=undo-chapter-order]').click()
  await waitFor(sibling)
  await vg(v1[1]).click()
  await loc('dialog [name=order-volume]').selectOption(v3[0])
  await loc('dialog [name=order-place]').selectOption('after')
  await loc('dialog button[type=submit]').click()
  const last=[[intro,...sibling[1]],v3,sibling[0].slice(1)]
  await waitFor(last)
  assert.deepEqual(layout(await stored()),last)
  assert.deepEqual(await p.evaluate(async ({id,d})=>await window.warraq.read(id,d),{id:original.id,d}),work)
  assert.deepEqual(view.errors,[])
  await stop(app);app=undefined
  const reopened=await launch(profile);app=reopened.app
  assert.deepEqual(layout(await reopened.page.evaluate(async()=> (await window.warraq.startup()).book.project)),last)
  console.log('✓ Draft: explicit cross-volume Start, exact After sibling, whole volume drag and placement, undo, immutable chapters and saved hierarchy.')
} finally {await stop(app);await rm(dir,{recursive:true,force:true})}
