import test from 'node:test'
import assert from 'node:assert/strict'
import { Corpora } from '../src/corpus.ts'
import { locationOnlyHadith, QURAN_NOTICE } from '../src/sources.ts'
import { quoteCitation } from '../src/citation-format.ts'
import { copyCreditKinds } from '../src/proof.ts'

test('numeric and chapter filters select the actual Muslim edition record', async () => {
  const corpus = new Corpora(process.env.WARRAQ_SOURCE_TEST_ASSETS || 'dist/app/corpus', '.')
  const matches = await corpus.search('muslim', '', '', 0, { number: '٨', volume: 1, page: 32 })
  const match = matches.results.find(x => x.id === 'muslim:8')
  assert.ok(match)
  const work = (await corpus.search('muslim', '')).books.find(x => x.includes('الإيمان'))!
  const chapter = (await corpus.search('muslim', '', work)).chapters?.find(x => x.includes('الصلوات'))
  assert.ok(chapter)
  const scoped = await corpus.search('muslim', '', work, 0, { chapter, number: '٨' })
  assert.ok(scoped.results.some(x => x.id === 'muslim:8'))
  const record = await corpus.detail('muslim', 'muslim:8')
  assert.ok(record)
  const section = (origin: object) => ({
    id: 'bregression1',
    doc: { type: 'doc', content: [{
      type: 'quoteBox', attrs: { ...record, id: 'bregression2', align: 'start', scope: 'quote', origin },
    }] },
  })
  await corpus.verify([section(record.origin)])
  const legacy = { ...record.origin }
  if ('chapter' in legacy) delete legacy.chapter
  await corpus.verify([section(legacy)])
  await assert.rejects(corpus.verify([section({ ...record.origin, chapter: 'Unverified chapter' })]))
  assert.match(QURAN_NOTICE, /2007-2026 Tanzil Project[\s\S]*Changing it is not allowed/i)
  assert.match(quoteCitation(record), /صحيح مسلم.*كتاب الإيمان.*الصلوات.*رقم الطبعة ٨.*دار الطباعة/)
  assert.match(quoteCitation(record, 'page'), /^ج .* ص /)
  assert.doesNotMatch(quoteCitation(record, 'page'), /صحيح مسلم|CC BY/)
  assert.match(quoteCitation({source:'الإخلاص', locator:'الآية ١', origin:{kind:'tanzil',surah:112,first:1,last:1}}, 'page'), /^سورة الإخلاص، الآية ١$/)
})

test('Muwaṭṭaʾ opens the exact indexed record by printed volume and page without modern numbering', async () => {
  const corpus = new Corpora(process.env.WARRAQ_SOURCE_TEST_ASSETS || 'dist/app/corpus', '.')
  const results = await corpus.search('malik', '', '', 0, { volume: 1, page: 3 })
  assert.equal(results.total, 1903)
  const result = results.results.find(row => row.id === 'malik:r1')
  assert.ok(result)
  assert.doesNotMatch(result.locator, /رقم/)
  const quote = await corpus.detail('malik', result.id)
  assert.ok(quote)
  assert.equal(quote.source, 'موطأ مالك')
  assert.match(quoteCitation(quote), /موطأ مالك.*وقوت الصلاة.*٣.*رواية يحيى/)
  assert.match(quoteCitation(quote, 'page'), /^ج ١ ص ٣/)
  assert.doesNotMatch(quoteCitation(quote), /رقم|CC BY/)
  assert.equal((await corpus.search('malik', '١')).count, 0)
})


test('new classical collections use verified printed pages and receive separate source credits', async () => {
  const corpus = new Corpora(process.env.WARRAQ_SOURCE_TEST_ASSETS || 'dist/app/corpus', '.')
  const rows = [
    {kind:'ahmad', total:27757, page:177, title:'مسند أحمد', phrase:'إن الناس إذا رأوا المنكر', publisher:'مؤسسة الرسالة'},
    {kind:'darimi', total:3545, page:153, title:'مسند الدارمي', phrase:'من أحسن في الإسلام', publisher:'دار المغني'},
    {kind:'tirmidhi', total:4336, page:51, title:'سنن الترمذي', phrase:'لا تقبل صلاة بغير طهور', publisher:'دار الغرب الإسلامي'},
    {kind:'abudawud', total:5274, page:1, title:'سنن أبي داود', phrase:'كان إذا ذهب المذهب أبعد', publisher:'المكتبة العصرية'},
    {kind:'adabmufrad', total:1324, page:14, title:'الأدب المفرد للبخاري', phrase:'ثم بر الوالدين', publisher:'المطبعة السلفية'},
    {kind:'ibnjarud', total:1199, page:9, title:'المنتقى لابن الجارود', phrase:'يتوضأ عند كل صلاة', publisher:'دار التقوى'},
    {kind:'ibnmajah', total:4341, page:3, title:'سنن ابن ماجه', phrase:'ما أمرتكم به فخذوه', publisher:'دار إحياء الكتب العربية'},
  ] as const
  for (const {kind, total, page, title, phrase, publisher} of rows) {
    assert.equal(locationOnlyHadith(kind),true)
    const id = kind + ':r1'
    const result = await corpus.search(kind, phrase, '', 0, {volume:1,page})
    assert.equal(result.total,total)
    assert.ok(result.results.some(hit => hit.id === id))
    const quote = await corpus.detail(kind,id)
    assert.ok(quote)
    assert.equal(quote.source,title)
    assert.ok(quote.text.includes(phrase))
    assert.ok(quoteCitation(quote).includes(publisher))
    const digits = (n:number) => String(n).replace(/[0-9]/gu,d => '٠١٢٣٤٥٦٧٨٩'[+d])
    assert.equal(quoteCitation(quote,'page').split('؛')[0], 'ج ١ ص ' + digits(page))
    if (kind==='tirmidhi') assert.match(quote.text,/هذا الحديث أصح شيء/u, 'the original compiler’s own statement remains part of the quoted text, not a Warraq grade')
    assert.doesNotMatch(quoteCitation(quote), /رقم|الشاملة|CC BY/u)
    assert.equal((await corpus.search(kind,'١')).count,0)
    assert.match(copyCreditKinds([kind]).join(' '), /samt-qa.*CC BY 4.0/u)
    const verify = (text: string) => corpus.verify([{
      id:'bsource111', doc:{type:'doc',content:[{type:'quoteBox',attrs:{...quote,text,id:'bsource112',align:'start',scope:'quote'}}]},
    }])
    await verify(quote.text)
    await assert.rejects(verify(quote.text + ' ثم زاد'))
  }
})

test('five-digit Ahmad receipt stays distinct from its physical page and blank placeholders', async () => {
  const corpus = new Corpora(process.env.WARRAQ_SOURCE_TEST_ASSETS || 'dist/app/corpus', '.')
  assert.equal(await corpus.detail('ahmad','ahmad:r2332'),undefined)
  const last = await corpus.search('ahmad','','',27755)
  assert.equal(last.count,27757)
  assert.equal(last.results.length,2,'the largest new collection can be paged past the previous 20,000 cutoff')
  assert.equal(last.results.at(-1)?.id,'ahmad:r27768')
  assert.equal(last.results.at(-1)?.title,'مسند أحمد','unavailable edition numbers do not clutter result cards')
  await assert.rejects(corpus.search('ahmad','','',30001))
  const hit = await corpus.detail('ahmad','ahmad:r27768')
  assert.ok(hit)
  assert.equal(quoteCitation(hit,'page'),'ج ٤٥ ص ٦١٣')
  assert.doesNotMatch(quoteCitation(hit),/27768|٢٧٧٦٨/u)
  await corpus.verify([{
    id:'bsource211', doc:{type:'doc',content:[{type:'quoteBox',attrs:{...hit,id:'bsource212',align:'start',scope:'quote'}}]},
  }])
  const wrong = {...hit.origin,record:'ahmad:r27769'}
  await assert.rejects(corpus.verify([{
    id:'bsource211', doc:{type:'doc',content:[{type:'quoteBox',attrs:{...hit,origin:wrong,id:'bsource212',align:'start',scope:'quote'}}]},
  }]))
})
