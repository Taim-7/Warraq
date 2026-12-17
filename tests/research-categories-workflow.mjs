import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

const dir=await mkdtemp(join(tmpdir(),'warraq-categories-'))
let app
try {
  const run=await launch(dir); app=run.app
  const p=run.page, loc=s=>p.locator(s), field=n=>loc('dialog [name="'+n+'"]')
  const act=a=>loc('button[data-action="'+a+'"]:visible').first().click()
  const trace=()=>app.evaluate(()=>globalThis.WarraqCategoryCalls.filter(c=>c.method==='tools/call'))
  p.setDefaultTimeout(13_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({shell})=>{
    globalThis.WarraqOpenSources=[]
    shell.openExternal=async url=>{globalThis.WarraqOpenSources.push(url)}
    const real=globalThis.fetch
    globalThis.WarraqCategoryCalls=[]
    globalThis.fetch=async (url,opts)=>{
      if(String(url)!=='https://mcp.shamela.ws') return real(url,opts)
      const req=JSON.parse(opts.body)
      globalThis.WarraqCategoryCalls.push(req)
      const send=result=>new Response(JSON.stringify({jsonrpc:'2.0',id:req.id,result}),{headers:{'content-type':'application/json'}})
      if(req.method==='initialize') return send({protocolVersion:'2025-11-25'})
      if(req.method==='notifications/initialized') return new Response(null,{status:202})
      const a=req.params.arguments, wrap=structuredContent=>send({structuredContent})
      if(req.params.name==='shamela_find_scoped') {
        const first=a.category_ids.includes(1), sunnah=a.category_ids.length===1&&a.category_ids[0]===6
        return wrap({results:[{title:sunnah?'اختبار الحديث':first?'اختبار التفسير':'كتاب في اللغة',book_id:sunnah?430:first?8473:9100,page_id:151}]})
      }
      if(req.params.name==='shamela_open')
        return wrap({book_id:a.book_id,page_id:a.page_id,text:'نص عربي تجريبي لاختبار موضع الاقتباس.',
          citation:{markdown:'[المصدر (١/ ٥١)](https://shamela.ws/book/'+a.book_id+'/'+a.page_id+')'},navigation:{}})
      throw new Error('Unexpected research API call')
    }
  })
  await loc('#welcome').waitFor()
  await act('new')
  await field('title').fill('فحص ترتيب المصادر')
  await loc('dialog button[type=submit]').click()
  await loc('#title').filter({hasText:'فحص ترتيب المصادر'}).waitFor()
  await loc('#tab-insert').click()
  await act('insert-quran')
  const surahs=loc('#surah-options [data-sura]')
  await surahs.first().waitFor()
  assert.equal(await surahs.count(),114)
  assert.equal(await loc('dialog [data-source-tab]').count(),0)
  if(process.env.WARRAQ_SCREENSHOTS) await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'quran-browser.png'),animations:'disabled'})
  await field('surah-search').fill('١:٢')
  await field('surah-search').press('ArrowDown')
  const item=loc('[data-sura="1"][data-verse="2"]')
  await item.press('Enter')
  assert.equal(await field('first').inputValue(),'2')
  assert.match(await loc('#ayah-excerpt-text').inputValue(),/حَمْدُ/u)
  assert.equal(await loc('#ayah-excerpt-text').getAttribute('data-source-copy'),'tanzil')
  assert.deepEqual(await trace(),[])
  await p.keyboard.press('Escape')

  await act('sunnah')
  assert.equal(await loc('#hadith-collections [data-collection]').count(),12)
  assert.equal(await loc('dialog [data-source-tab],dialog #surah-options').count(),0)
  if(process.env.WARRAQ_SCREENSHOTS) await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'sunnah-browser.png'),animations:'disabled'})
  await field('source-query').fill('الأعمال بالنيات')
  await loc('#source-results [data-result="bukhari:1"]').waitFor()
  assert.deepEqual(await trace(),[])
  assert.deepEqual(await app.evaluate(()=>globalThis.WarraqOpenSources),[])
  await loc('dialog [data-source-site="dorar"]').click()
  assert.deepEqual(await app.evaluate(()=>globalThis.WarraqOpenSources),['https://dorar.net/hadith'])
  assert.deepEqual(await trace(),[],'Dorar link must not send the local query.')
  await loc('#sunnah-online').click()
  await loc('[data-shamela-hit="430:151"]').waitFor()
  assert.deepEqual((await trace())[0].params.arguments.category_ids,[6])
  await act('sunnah-back')
  for(const [kind,record] of [['abudawud','abudawud:r1'],['ibnmajah','ibnmajah:r1'],['ahmad','ahmad:r1'],['darimi','darimi:r1'],['tirmidhi','tirmidhi:r1'],['adabmufrad','adabmufrad:r1'],['ibnjarud','ibnjarud:r1']]) {
    await field('source-query').fill('')
    await loc('#hadith-collections [data-collection="'+kind+'"]').click()
    await loc('[data-result="'+record+'"]').click()
    await loc('#source-detail textarea').waitFor()
    assert.equal(await field('source-number').isVisible(),false)
    assert.doesNotMatch(await loc('#source-detail').innerText(),/open-hadith-data|CC BY|من طبعة محدّدة/u)
    assert.equal(await loc('#hadith-acknowledgements p').isVisible(),false)
  }
  assert.match(await loc('#source-detail .source-detail-head').innerText(),/المنتقى لابن الجارود.*ج ١ ص ٩/su)
  await loc('#hadith-edition-link').click()
  assert.deepEqual(await app.evaluate(()=>globalThis.WarraqOpenSources),['https://dorar.net/hadith','https://shamela.ws/book/627'])
  await loc('#hadith-acknowledgements summary').click()
  assert.match(await loc('#hadith-acknowledgements p').innerText(),/open-hadith-data.*CC BY 4.0/u)
  await p.keyboard.press('Escape')

  await act('sources')
  assert.deepEqual(await loc('dialog [data-source-tab]').evaluateAll(rows=>rows.map(row=>row.dataset.sourceTab)),['books','local','personal'])
  assert.equal(await loc('dialog :is(.featured-books,#search-device,[name=shamela-topic],#hadith-collections,#surah-options)').count(),0)
  await field('shamela-author').fill('ابن تيمية')
  await field('shamela-title').fill('مجموع الفتاوى')
  assert.equal((await trace()).length,1)
  await loc('#shamela-direct summary, .shamela-direct summary').click()
  await field('shamela-link').fill('https://shamela.ws/book/7289/3')
  await loc('#shamela-open-link').click()
  await loc('#shamela-page-title').filter({hasText:'مجموع الفتاوى'}).waitFor()
  assert.match(await loc('#shamela-page-cite').textContent(),/ابن تيمية/u)
  assert.deepEqual((await trace())[1].params.arguments,{book_id:7289,page_id:3,field:'body',max_chars:6500})
  await field('shamela-phrase').fill('تفسير سورة الفاتحة')
  await loc('#shamela-search').click()
  await loc('[data-shamela-hit="8473:151"]').waitFor()
  await loc('[data-shamela-hit="9100:151"]').waitFor()
  const searches=(await trace()).slice(2).map(item=>item.params.arguments)
  assert.equal(searches.length,2)
  assert.deepEqual(searches.flatMap(args=>args.category_ids).sort((a,b)=>a-b),Array.from({length:40},(_,i)=>i+1).filter(id=>id!==6))
  for(const args of searches) {
    assert.ok(args.category_ids.length<=20)
    assert.deepEqual(args.author_names,['ابن تيمية'])
    assert.deepEqual(args.book_names,['مجموع الفتاوى'])
  }
  assert.equal(await loc('#research-insert-tray').isVisible(),false)
  assert.equal(await loc('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true)
  if(process.env.WARRAQ_SCREENSHOTS) await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'books-only.png'),animations:'disabled'})
  assert.deepEqual(run.errors,[])
  console.log('✓ Independent 114-surah and eleven-collection offline browser/search, explicit online Sunnah, truly book-only Shamela filters and exact direct links.')
} finally {
  await stop(app)
  await rm(dir,{recursive:true,force:true})
}
