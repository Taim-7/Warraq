import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { launch, stop } from './launch.mjs'

const dir = await mkdtemp(join(tmpdir(),'warraq-research-'))
const profile = join(dir,'profile')
const out = {word:join(dir,'cited.docx'),pdf:join(dir,'cited.pdf'),book:join(dir,'local.txt')}
const before = 'قبل الاقتباس: WORKONLYMANUSCRIPT '
const phrase = 'الحمد لله'
const first = 'BEGINWARRAQEXCERPT', last = 'ENDWARRAQEXCERPT'
const selected = [
  first + ' فقرة عربية من صفحة تجريبية. ' + 'كلمات عربية معروفة للتجربة في هذا النص. '.repeat(15),
  'فقرة ثانية تحتوي على عبارات لاختبار بقاء ترتيب الكلمات. '.repeat(17) + last,
].join('\n')
assert.ok(selected.length > 1100)
let app
try {
  await writeFile(out.book, 'نص محلي مستقل. ' + phrase + ' ورد هنا لأجل اختبار البحث.')
  const run = await launch(profile)
  app = run.app
  const p = run.page, loc = s => p.locator(s), field = n => loc(`dialog [name="${n}"]`)
  const act = name => loc(`button[data-action="${name}"]:visible`).first().click()
  const saved = () => loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor({timeout:50_000})
  p.setDefaultTimeout(13_000)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog,Menu}, {out, selected, phrase}) => {
    Menu.prototype.popup = function (options={}) {
      const entry = this.items.find(item=>item.label==='خصائص العنصر…')
      entry?.click(entry, options.window, {})
      options.callback?.()
    }
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[out.book]})
    dialog.showSaveDialog = async (_w,opts) => ({canceled:false,filePath:opts.filters[0].extensions[0] === 'pdf' ? out.pdf : out.word})
    const original = globalThis.fetch
    const trace = globalThis.warraqResearchTrace = []
    globalThis.fetch = async (url, opts) => {
      if (String(url) !== 'https://mcp.shamela.ws') return original(url,opts)
      const request = JSON.parse(opts.body)
      trace.push(request)
      const respond = (result) => new Response(JSON.stringify({jsonrpc:'2.0',id:request.id,result}),{headers:{'content-type':'application/json'}})
      const wrap = (structuredContent) => respond({structuredContent})
      if (request.method === 'initialize') return respond({protocolVersion:'2025-11-25'})
      if (request.method === 'notifications/initialized') return new Response(null,{status:202})
      const arg = request.params.arguments
      switch (request.params.name) {
        case 'shamela_find_scoped':
          if (globalThis.warraqHoldOneFind) {
            globalThis.warraqHoldOneFind = false
            return new Promise((_,reject) => opts.signal.addEventListener('abort',()=>{
              globalThis.warraqFixtureCancelled = true
              reject(opts.signal.reason)
            },{once:true}))
          }
          if (arg.book_ids) return wrap({results:[{book_id:1001,page_id:27,title:'طبعة الاختبار الأولى'},
            {book_id:2001,page_id:27,title:'نص غير مرغوب من طبعة مختلفة'}]})
          if (!arg.category_ids.includes(1)) return wrap({results:[]})
          return wrap({results:[{book_id:1001,page_id:14,title:'طبعة الاختبار الأولى',author:'كاتب المثال',preview:phrase},
            {book_id:2001,page_id:14,title:'طبعة الاختبار الثانية',author:'كاتب آخر'}]})
        case 'shamela_open': {
          const {book_id,page_id} = arg
          return wrap({book_id,page_id,
            citation:{markdown:`[طبعة الاختبار (٢/ ٤٩٣)](https://shamela.ws/book/${book_id}/${page_id})`},
            text: 'من مقدمة المثال. ' + selected + ' نهاية خارج الاقتباس.',
            navigation:{previous_page_id:page_id-1,next_page_id:page_id+1},
          })
        }
        default: throw new Error('unexpected fixture request: ' + request.params.name)
      }
    }
  }, {out,selected,phrase})
  await loc('#welcome').waitFor()
  await act('new')
  await field('title').fill('مخطوط اختبار المصادر')
  await loc('dialog button[type=submit]').click()
  await loc('#title').filter({hasText:'مخطوط اختبار المصادر'}).waitFor()
  const paragraph = loc('#editor .ProseMirror > p').last()
  await paragraph.click()
  await p.keyboard.insertText(before)

  await loc('#tab-insert').click()
  await act('sunnah')
  await loc('[data-collection="malik"]').click()
  await loc('#source-filters summary').click()
  await loc('[data-result="malik:r1"]').waitFor()
  const pending = await field('source-volume').evaluate(el=>{
    el.value='١'
    el.dispatchEvent(new Event('input',{bubbles:true}))
    return {
      oldCards:document.querySelectorAll('#source-results [data-result]').length,
      nextDisabled:document.querySelector('#source-next').disabled,
      status:document.querySelector('#source-count').textContent,
    }
  })
  assert.deepEqual(pending,{oldCards:0,nextDisabled:true,status:'جارٍ البحث…'},'stale results cannot be opened while the new filter is queued')
  await field('source-page').fill('٣')
  await loc('[data-result="malik:r1"]').click()
  await loc('#hadith-text').waitFor()
  assert.equal(await field('source-number').isVisible(),false)
  assert.match(await loc('#source-detail .source-detail-head').innerText(),/موطأ مالك.*وقوت الصلاة.*ج ١ ص ٣/su)
  // Make the queued offline search fire after the author leaves the source
  // surface and opens Books. This used to touch the new dialog's missing DOM.
  assert.equal(await p.evaluate(() => {
    const real = window.setTimeout
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 160) return real.call(window,callback,delay,...args)
      window.warraqReplayClosedLookup = () => callback(...args)
      return 0
    }
    try {
      const page = document.querySelector('[name=source-page]')
      page.value = '٤'
      page.dispatchEvent(new Event('input',{bubbles:true}))
    } finally { window.setTimeout = real }
    return typeof window.warraqReplayClosedLookup === 'function'
  }), true)
  await p.keyboard.press('Escape')
  await act('sources')
  const booksSearch = field('shamela-phrase')
  assert.equal(await booksSearch.evaluate(el=>document.activeElement===el),true)
  await p.evaluate(async() => {
    window.warraqReplayClosedLookup()
    delete window.warraqReplayClosedLookup
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  assert.equal(await booksSearch.evaluate(el=>document.activeElement===el),true)
  assert.deepEqual(run.errors, [],'a delayed local search must not act on a replaced source dialog')
  await loc('button[data-source-tab=local]').click()
  await act('import-local-book')
  await field('title').fill('كتاب اختباري خاص')
  await field('author').fill('المؤلف المحلي الخاص')
  await loc('dialog button[type=submit]').click()
  await loc('dialog [name=local-edition]').waitFor()
  await loc('button[data-source-tab=personal]').click()
  await act('new-personal')
  await field('author').fill('قائل في دفتر الاختبار')
  await field('title').fill('دفتر شخصي')
  await field('text').fill('قال في المثال: ' + phrase + '.')
  await loc('dialog button[type=submit]').click()
  await loc('dialog #hadith-text').waitFor()
  await p.keyboard.press('Escape')
  await act('insert-quran')
  await field('surah-search').fill('١:٢')
  await loc('[data-sura="1"][data-verse="2"]').click()
  const ayah = loc('#ayah-excerpt-text')
  const text = loc('#shamela-page-text')
  await ayah.waitFor()
  assert.match(await ayah.inputValue(),/حَمْدُ/u)
  assert.equal(await ayah.getAttribute('data-source-copy'),'tanzil')
  assert.equal(await ayah.getAttribute('dir'),'rtl')
  await loc('dialog button[type=submit]').click()
  const quote = loc('#editor [data-warraq-source-quote]')
  await quote.first().waitFor()
  const verse = JSON.parse(await quote.first().getAttribute('data-warraq-source-quote'))
  assert.deepEqual(verse.origin,{kind:'tanzil',surah:1,first:2,last:2})
  assert.deepEqual(await app.evaluate(()=>globalThis.warraqResearchTrace),[])

  await act('sources')
  await field('shamela-phrase').fill(phrase)
  await app.evaluate(()=>{globalThis.warraqHoldOneFind=true})
  await loc('#shamela-search').click()
  await loc('#shamela-cancel').waitFor()
  await p.waitForFunction(()=>document.querySelector('#shamela-status')?.textContent.includes('جارٍ البحث'))
  for(let i=0;i<40;i++){
    if(await app.evaluate(()=>globalThis.warraqResearchTrace.some(row=>row.params?.name==='shamela_find_scoped'))) break
    await new Promise(done=>setTimeout(done,25))
  }
  await loc('[data-source-tab=local]').click()
  await field('source-query').fill(phrase)
  await loc('#source-results button').first().click()
  await loc('#hadith-text').waitFor()
  assert.match(await loc('#hadith-text').inputValue(),/نص محلي مستقل/u)
  assert.equal(await loc('#insert-full').isEnabled(),true,'imported books can still be read after cancelling online lookup')
  assert.equal(await app.evaluate(()=>globalThis.warraqFixtureCancelled),true)
  await loc('[data-source-tab=books]').click()
  await field('shamela-phrase').fill(phrase)
  await loc('#shamela-search').click()
  await loc('[data-shamela-hit="1001:14"]').click()
  await text.waitFor()
  assert.match(await loc('#shamela-page-cite').innerText(),/٢\/ ٤٩٣/u)
  assert.match(await loc('#shamela-digital-page').innerText(),/١٤/u)
  await loc('#shamela-scope summary').click()
  await field('shamela-scope-query').fill('عبارة محصورة')
  await loc('#shamela-scope-run').click()
  await loc('[data-shamela-hit="1001:27"]').waitFor()
  assert.equal(await loc('[data-shamela-hit="2001:27"]').count(),0)
  await loc('[data-shamela-hit="1001:27"]').click()
  await loc('#shamela-digital-page').filter({hasText:'٢٧'}).waitFor()
  await loc('#research-find-details summary').click()
  await field('quote-find').fill(first)
  await loc('#research-find').click()
  assert.equal(await text.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),first)
  const selectedOffsets = await text.evaluate((el, phrase) => {
    const start = el.value.indexOf(phrase), end = start + phrase.length
    if (start < 0) throw new Error('Long excerpt fixture not found')
    el.setSelectionRange(start,end)
    el.dispatchEvent(new Event('select'))
    return [start,end,el.value.length]
  }, selected)
  assert.equal(await text.getAttribute('readonly'),'')
  assert.equal(await loc('dialog [name=presentation][value=inline]').isChecked(),true)
  assert.equal(await loc('#shamela-insert').isEnabled(),true)
  assert.ok(await loc('#modal').evaluate(el=>el.scrollWidth <= el.clientWidth + 2),'narrow dialog must not overflow horizontally')
  assert.ok(await loc('#modal').evaluate(el => {
    const bottom = el.querySelector('.modal-header').getBoundingClientRect().bottom
    const title = el.querySelector('#shamela-page-title').getBoundingClientRect()
    const text = el.querySelector('#shamela-page-text').getBoundingClientRect()
    const top = el.querySelector('.source-insert-tray').getBoundingClientRect().top
    return title.top >= bottom - 2 && text.bottom <= top + 2
  }), 'the citation heading and quote field fit together at 760x550')
  if (process.env.WARRAQ_SCREENSHOTS) await p.screenshot({path:join(process.env.WARRAQ_SCREENSHOTS,'research-and-quote-760.png'),animations:'disabled'})
  await loc('#shamela-insert').click()
  await quote.nth(1).waitFor()
  const long = JSON.parse(await quote.nth(1).getAttribute('data-warraq-source-quote'))
  assert.equal(long.text,selected)
  assert.equal(long.origin.bookId,1001)
  assert.equal(long.origin.pageId,27)
  assert.equal(long.origin.printedPage,'٢/ ٤٩٣')
  assert.deepEqual([long.origin.excerpt.start,long.origin.excerpt.end,long.origin.excerpt.length],selectedOffsets)
  assert.equal(await quote.nth(1).evaluate(el=>el.parentElement.tagName),'P')
  await paragraph.filter({hasText:before.trim()}).waitFor()
  await loc('#saved[data-status=ok]').waitFor()

  await quote.nth(1).locator('bdi').click({button:'right'})
  await loc('dialog .reading-only-text').waitFor()
  const afterOpen = await app.evaluate(()=>globalThis.warraqResearchTrace.length)
  await act('show-cited-page')
  await loc('#shamela-digital-page').filter({hasText:'٢٧'}).waitFor()
  assert.equal(await app.evaluate(()=>globalThis.warraqResearchTrace.length),afterOpen + 1)
  await p.keyboard.press('Escape')

  await act('sources')
  await loc('.shamela-direct summary').click()
  await field('shamela-link').fill('https://not-shamela.example/book/3001/6')
  const oldCount = await app.evaluate(()=>globalThis.warraqResearchTrace.length)
  await loc('#shamela-open-link').click()
  assert.equal(await app.evaluate(()=>globalThis.warraqResearchTrace.length),oldCount)
  await field('shamela-link').fill('https://shamela.ws/book/3001/6')
  await field('shamela-link').press('Enter')
  await loc('#shamela-digital-page').filter({hasText:'٦'}).waitFor()
  assert.equal(await loc('#shamela-page-title').innerText(),'طبعة الاختبار')
  await loc('#shamela-next-page').click()
  await loc('#shamela-digital-page').filter({hasText:'٧'}).waitFor()
  await p.keyboard.press('Escape')
  const calls = await app.evaluate(()=>globalThis.warraqResearchTrace.filter(x=>x.method==='tools/call'))
  assert.doesNotMatch(JSON.stringify(calls),/WORKONLYMANUSCRIPT|المؤلف المحلي الخاص|دفتر شخصي/u)
  assert.equal(calls[0].params.arguments.query,phrase)
  assert.deepEqual(calls.find(x=>Array.isArray(x.params.arguments.book_ids)).params.arguments.book_ids,[1001])

  await act('export'); await act('word-book'); await saved()
  const zip = unzipSync(await readFile(out.word)), doc = strFromU8(zip['word/document.xml']), notes = strFromU8(zip['word/footnotes.xml'])
  const xmlText = s => [...s.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/gu)].map(m=>m[1]).join('')
  assert.ok(xmlText(doc).includes(selected.replaceAll('\n','')), 'full exact excerpt must be in the actual Word text')
  assert.match(notes,/كاتب المثال.*طبعة الاختبار الأولى.*٢\/ ٤٩٣/su)
  assert.doesNotMatch(notes,/shamela\.ws|الشاملة|imported from/u)
  assert.match(doc,/روابط للتحقّق من النصوص.*shamela\.ws\/book\/1001\/27.*فهرس المحتويات/su)
  assert.match(notes,/الفاتحة.*الآية ٢/su)

  await act('export'); await act('pdf'); await saved()
  const job = getDocument({data:new Uint8Array(await readFile(out.pdf)),useSystemFonts:false,useWorkerFetch:false,useWasm:false})
  try {
    const pdf = await job.promise
    const print = []
    for(let i=1;i<=pdf.numPages;i++) {
      const p = await pdf.getPage(i)
      print.push((await p.getTextContent()).items.map(x=>x.str||'').join(' '))
    }
    const joined = print.join(' ')
    assert.match(joined,/BEGINWARRAQEXCERPT/u)
    assert.match(joined,/ENDWARRAQEXCERPT/u)
    assert.match(joined,/shamela\.ws\/book\/1001\/27/u)
  } finally { await job.destroy() }

  await stop(app); app = undefined
  const offline = await launch(profile); app = offline.app
  await app.evaluate(() => { globalThis.fetch = async () => { throw new Error('No network during reopen') } })
  const restored = offline.page.locator('#editor [data-warraq-source-quote]').nth(1)
  await restored.waitFor()
  assert.deepEqual(JSON.parse(await restored.getAttribute('data-warraq-source-quote')),long)
  assert.deepEqual(run.errors,[])
  assert.deepEqual(offline.errors,[])
  console.log('✓ Separate local book browse and explicit Shamela search, exact edition and page links, preserved exact long excerpt in Word/PDF and offline.')
} finally {
  await stop(app)
  await rm(dir,{recursive:true,force:true})
}
