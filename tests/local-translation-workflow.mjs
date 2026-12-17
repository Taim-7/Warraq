import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

const live = process.env.WARRAQ_LIVE_TRANSLATION === '1'
const model = live ? (process.env.WARRAQ_TRANSLATION_MODEL || 'qwen3:4b-instruct-2507-q4_K_M') : 'fixture:1b'
const profile=await mkdtemp(join(tmpdir(),'warraq-local-translation-'))
const original=['قرأت هند صفحتين في المكتبة، ولم تُعِر الكتاب لأحد.',
  'وصل القطار في الساعة السابعة، لكنّ يوسف لم يركبه.',
  'هذه فقرة كتبتها لاختبار الترجمة الآلية.',
  'حرر المؤلف هذه العبارة قبل مراجعة الفصل.']
const paths=[], prompts=[]
let app, p, server, cloud=true, malformedStatus=false, redirect=false, failOutput=false, cancelSecond=false, delayed=0, cancelled=0, queued
const hit=s=>p.locator(s)
const act=name=>hit('button[data-action="' + name + '"]:visible').first().click()
const click=name=>hit('[data-ai-' + name + ']').click()
const source=()=>hit('[data-seg-source]')
const target=()=>hit('[name=segment-text]')
const loaded=()=>p.evaluate(async()=>{
  const loaded=await window.warraq.startup()
  return {manifest:loaded.book, draft:await window.warraq.translationSegments(loaded.book.project.id,loaded.book.project.active)}
})
const attempt=timeout=>new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('The test service was not reached.')),timeout);t.unref()})
try {
  if (!live) {
    const details={format:'gguf'}
    const row=(name,extra={})=>({name,size:900_000_000,digest:'d'.repeat(64),details,...extra})
    server=createServer(async (req,res)=>{
      assert.equal(req.headers.host,'127.0.0.1:11434')
      assert.equal(req.headers.authorization,undefined)
      let body=''
      for await(const bytes of req) body+=bytes
      paths.push(req.url)
      const json=result=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(result))
      if(req.url==='/api/status') return redirect
        ? res.writeHead(302,{location:'http://127.0.0.1:11434/redirect-sink'}).end()
        : json({cloud:{disabled:malformedStatus ? 'true' : !cloud}})
      if(req.url==='/api/tags') return json({models:[row(model),row('suspicious:latest',{remote_host:'https://example.invalid'}),row('cloud-model:latest'),row('embed-only:latest',{capabilities:['embedding']})]})
      if(req.url==='/api/show') { assert.equal(JSON.parse(body).model,model); return json({details,capabilities:['completion']}) }
      assert.equal(req.url,'/api/generate')
      const args=JSON.parse(body)
      assert.equal(args.model,model); assert.equal(args.stream,false)
      prompts.push(args.prompt)
      const exact=JSON.parse(args.prompt.split('\n').at(-1))
      assert.ok(original.includes(exact),'send only the deliberately requested saved paragraph, not chapter metadata')
      if(cancelSecond && exact===original[2]){
        delayed++
        res.on('close',()=>{cancelled++})
        queued?.()
        return
      }
      return json({model,done:true,done_reason:failOutput?'length':'stop',response:'Draft translation for paragraph ' + (original.indexOf(exact)+1) + '.'})
    })
    await new Promise((resolve,reject)=>server.listen(11434,'127.0.0.1',resolve).on('error',reject))
  }
  const active=await launch(profile)
  app=active.app;p=active.page
  await p.setViewportSize({width:760,height:550})
  await act('new')
  await hit('dialog [name=title]').fill('عنوان لا ينبغي إرساله')
  await hit('dialog button[type=submit]').click()
  await hit('#title').filter({hasText:'عنوان لا ينبغي إرساله'}).waitFor()
  const editor=hit('#editor .ProseMirror')
  await editor.locator('p').first().click()
  for (const [i,text] of original.entries()) {
    await p.keyboard.insertText(text)
    if (i+1<original.length) await p.keyboard.press('Enter')
  }
  await hit('#tab-view').click()
  await act('translate')
  await source().waitFor()
  const before=await loaded()
  assert.ok(before.draft.parts.some(row=>row.text===original[0]))
  if (!live) {
    assert.equal(paths.length,0,'opening workspace must not contact even a local service')
    const strict=await p.evaluate(async ({model,id,chapter,revision})=>{
      const args={model,id,chapter,revision,consent:false}
      const noConsent=await window.warraq.translateLocal(args)
      const stale=await window.warraq.translateLocal({...args,consent:true,revision:'f'.repeat(64)})
      return [noConsent.issue,stale.issue]
    }, {model,id:before.manifest.project.id,chapter:before.manifest.project.active,revision:before.draft.sourceRevision})
    assert.deepEqual(strict,['invalid','stale'])
    assert.equal(paths.length,0,'native guard declines stale source and unapproved requests before network')
  }
  // Keep the opening heading manually reviewed; avoid sending it.
  await target().fill('My introduction')
  await hit('[data-seg-review]').click()
  await source().filter({hasText:original[0]}).waitFor()
  // Author-supplied translation for the last paragraph must survive both jobs.
  const jump=hit('[data-seg-jump]')
  assert.match(await jump.locator('option[value="0"]').innerText(),/مراجَعة/u)
  await hit('[data-seg-expand]').click()
  assert.equal(await hit('[data-seg-expand]').getAttribute('aria-pressed'),'true')
  assert.ok(await source().evaluate(el=>el.closest('dialog').classList.contains('translation-expanded')))
  await hit('[data-seg-expand]').click()
  await jump.selectOption('4')
  await source().filter({hasText:original[3]}).waitFor()
  await target().fill('Existing author draft')
  assert.ok(await jump.isDisabled(),'unsaved text cannot be replaced by a paragraph jump')
  await hit('[data-seg-save]').click()
  await hit('[data-seg-prev]').isEnabled().then(async enabled=>{
    if(!enabled) await p.waitForFunction(()=>!document.querySelector('[data-seg-prev]').disabled)
  })
  assert.match(await jump.locator('option[value="4"]').innerText(),/مسودة/u)
  await jump.selectOption('1')
  await source().filter({hasText:original[0]}).waitFor()
  await click('toggle')
  assert.ok(await hit('[data-ai-one]').isDisabled())
  if (!live) {
    await hit('[data-ai-status]').filter({hasText:'OLLAMA_NO_CLOUD'}).waitFor()
    assert.equal(await hit('[data-ai-setup]').getAttribute('open'),'')
    assert.match(await hit('[data-ai-setup]').innerText(), /OLLAMA_NO_CLOUD.*= 1/u)
    await hit('[data-ai-model] option').filter({hasText:model}).waitFor({state:'attached'})
    assert.deepEqual(paths,['/api/tags','/api/status'])
    await hit('.translation-recommendations summary').click()
    for (const [choice,command] of [['quality','ollama pull qwen3.5:9b-q4_K_M'],['light','ollama pull qwen3:4b-instruct-2507-q4_K_M']]) {
      await hit('[data-ai-copy="' + choice + '"]').click()
      await hit('#toast').filter({hasText:'لم يُشغَّل شيء'}).waitFor()
      assert.equal(await app.evaluate(({clipboard})=>clipboard.readText()),command)
    }
    assert.deepEqual(paths,['/api/tags','/api/status'],'copying an install command never calls Ollama')
    await hit('.translation-recommendations summary').click()
    await hit('[data-ai-consent]').check()
    assert.ok(await hit('[data-ai-one]').isDisabled(),'models remain visible while generation is blocked')
    const refused=await p.evaluate(({model,id,chapter,revision})=>
      window.warraq.translateLocal({model,id,chapter,revision,consent:true}),
      {model,id:before.manifest.project.id,chapter:before.manifest.project.active,revision:before.draft.sourceRevision})
    assert.equal(refused.issue,'cloud')
    assert.deepEqual(paths,['/api/tags','/api/status','/api/status'])
    await hit('[data-ai-consent]').uncheck()
    cloud=false; redirect=true
    await click('detect')
    await hit('[data-ai-status]').filter({hasText:'حدّث Ollama'}).waitFor()
    assert.ok(!paths.includes('/redirect-sink'))
    redirect=false
    malformedStatus=true
    await click('detect')
    await hit('[data-ai-status]').filter({hasText:'حدّث Ollama'}).waitFor()
    assert.equal(await hit('[data-ai-consent]').isChecked(),false)
    assert.ok(await hit('[data-ai-one]').isDisabled())
    malformedStatus=false
  }
  if (!live) await click('detect')
  await hit('[data-ai-model] option').filter({hasText:model}).waitFor({timeout:20_000,state:'attached'})
  await hit('[data-ai-model]').selectOption(model)
  await hit('[data-ai-alias]').fill('مترجم المراجعة')
  if(!live) assert.equal(await hit('[data-ai-model] option:not([value=""])').count(),1)
  assert.ok(await hit('[data-ai-one]').isDisabled(),'detection does not approve sending passages')
  await hit('[data-ai-consent]').check()
  if(!live) {
    const calls = prompts.length
    cloud=true
    await click('one')
    await hit('[data-ai-status]').filter({hasText:'السحابة مفعّلة'}).waitFor()
    assert.equal(prompts.length,calls,'no manuscript is sent when the service switches back to cloud-enabled')
    assert.equal(await hit('[data-ai-consent]').isChecked(),false)
    assert.ok(await hit('[data-ai-one]').isDisabled())
    assert.equal(await target().inputValue(),'')
    cloud=false
    await click('detect')
    await hit('[data-ai-status]').filter({hasText:'الوضع المحلي مؤكّد'}).waitFor()
    assert.ok(await hit('[data-ai-one]').isDisabled(),'recheck requires new permission')
    await hit('[data-ai-consent]').check()
    failOutput=true
    await click('one')
    await hit('[data-ai-status]').filter({hasText:'لم تُحفظ الفقرة'}).waitFor()
    assert.equal(await target().inputValue(),'')
    failOutput=false
  }
  await hit('[data-ai-terms-help] summary').click()
  await hit('[data-ai-terms]').fill('أعار، تُعِر = lend (a book). هند = Hind; Hind is the subject of both verbs: she read, and she did not lend the book.')
  await click('one')
  await hit('[data-ai-status]').filter({hasText:'المسودات الجديدة'}).waitFor({timeout:130_000})
  assert.match(await hit('[data-seg-status]').innerText(),/مسودة آلية/u,await hit('[data-ai-status]').innerText())
  assert.ok((await hit('[data-seg-status]').innerText()).includes('مترجم المراجعة (' + model + ')'))
  const generated=await target().inputValue()
  if(live) {
    assert.match(generated,/\bHind (?:has )?read/i)
    assert.match(generated,/two pages/i)
    assert.match(generated,/librar/i)
    assert.match(generated,/(?:not|never|n’t|n't).{0,38}(?:lend|lent|loan|give|gave)/i)
  } else assert.equal(generated,'Draft translation for paragraph 1.')
  assert.ok(await hit('[data-seg-export]').isDisabled(),'AI drafts must not be auto-reviewed')
  assert.deepEqual((await loaded()).manifest.section,before.manifest.section)
  if (!live) assert.match(prompts.at(-1),/تُعِر = lend/)
  await hit('[data-ai-terms]').fill('')
  let batch
  if (live) {
    const authorRevision='Hind read two pages at the library and did not lend the book to anybody.'
    await target().fill(authorRevision)
    await hit('[data-seg-save]').click()
    await p.waitForFunction(() => !document.querySelector('[data-seg-next]')?.disabled)
    const saved=(await loaded()).draft
    assert.equal(Object.values(saved.segments).find(row=>row.source===original[0])?.text,authorRevision)
    await click('chapter')
    await hit('[data-ai-status]').filter({hasText:'المسودات الجديدة: ٢'}).waitFor({timeout:240_000})
    const {draft,manifest} = await loaded()
    assert.deepEqual(manifest.section,before.manifest.section)
    const bySource=Object.fromEntries(Object.values(draft.segments).map(v=>[v.source,v]))
    assert.equal(bySource[original[0]].text,authorRevision)
    assert.equal(bySource[original[0]].reviewed,false)
    assert.equal(bySource[original[3]].text,'Existing author draft')
    assert.equal(bySource[original[1]].generatedBy,model)
    assert.match(bySource[original[1]].text,/(?:seven|7)/i)
    assert.match(bySource[original[1]].text,/Yusuf.{0,45}(?:not|n’t|n't|never).{0,55}(?:board|ride|take|get on)/i)
    batch=bySource[original[1]].text
  } else {
    cancelSecond=true
    const waiting=new Promise(resolve=>{queued=resolve})
    await click('chapter')
    await Promise.race([waiting,attempt(16000)])
    await click('stop')
    await hit('[data-ai-status]').filter({hasText:'أُوقفت الترجمة'}).waitFor()
    const {draft}=await loaded()
    const bySource=Object.fromEntries(Object.values(draft.segments).map(v=>[v.source,v]))
    assert.equal(bySource[original[0]].text,generated)
    assert.equal(bySource[original[1]].generatedBy,model)
    assert.equal(bySource[original[2]],undefined)
    assert.equal(bySource[original[3]].text,'Existing author draft')
    assert.equal(bySource[original[3]].generatedBy,undefined)
    assert.equal(bySource[original[1]].reviewed,false)
    assert.equal(delayed,1);assert.equal(cancelled,1)
    assert.doesNotMatch(prompts.at(-1),/تُعِر = lend/)
    cancelSecond=false
    await click('chapter')
    await hit('[data-ai-status]').filter({hasText:'راجع المسودات'}).waitFor()
    const retried=(await loaded()).draft
    assert.equal(Object.values(retried.segments).filter(v=>v.generatedBy===model).length,3)
    assert.deepEqual((await loaded()).manifest.section,before.manifest.section)
    await p.keyboard.press('Escape')
    await stop(app);app=undefined
    const next=await launch(profile); app=next.app;p=next.page
    const reopened=await loaded()
    assert.deepEqual(reopened.draft.segments,retried.segments)
    await hit('#tab-view').click()
    await act('translate')
    await source().waitFor()
    await click('toggle')
    await hit('[data-ai-status]').filter({hasText:'الوضع المحلي مؤكّد'}).waitFor()
    assert.equal(await hit('[data-ai-alias]').inputValue(),'مترجم المراجعة')
    assert.deepEqual(next.errors,[])
  }
  assert.deepEqual(active.errors,[])
  console.log(live ? JSON.stringify({model,original:original[0],draft:generated,batch,authorEditsPreserved:true,manuscriptUnchanged:true})
    : '✓ Electron local model list opens via Auto translate, discovers even when cloud blocks generation and redirects, requires consent, rejects truncated output, saves/cancels/resumes drafts and preserves authors’ text.')
} finally {
  await stop(app)
  if(server) await new Promise(resolve=>{server.close(resolve); server.closeAllConnections()})
  await rm(profile,{recursive:true,force:true})
}
