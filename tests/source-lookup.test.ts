import assert from 'node:assert/strict'
import test from 'node:test'
import { ShamelaLibrary } from '../desktop/shamela.ts'
import { quoteMatch } from '../src/quote-match.ts'
import { quranIndex, searchQuran } from '../src/quran-search.ts'
import { shamelaPageAddress, SHAMELA_ENDPOINT } from '../src/shamela-contract.ts'
import { quranSelection, type SurahText } from '../src/sources.ts'

test('Quran offline search resolves an exact versioned verse, Arabic digits and ordinary spelling', () => {
  // Short fixture using the same verbatim verse text checked by the real desktop suite.
  const chapters: SurahText[] = [{number:1,count:2,name:'الفاتحة',translit:'Al-Fatihah',
    verses:['بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ','ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ']}]
  const index = quranIndex(chapters)
  const hit = searchQuran(index,'الحمد لله رب العالمين').results[0]
  assert.equal(hit.verse,2)
  assert.equal(hit.snippet,quranSelection(chapters[0],2,2).text)
  assert.deepEqual(searchQuran(index,'١:٢').results,[hit])
  assert.equal(searchQuran(index,'سورة الفاتحة').results[0].verse,1)
  assert.equal(searchQuran(index,'١:٣').count,0)
  assert.equal(searchQuran(index,'الحمد لله',1).results.length,0)
  assert.throws(() => searchQuran(index,'',6241))
})

test('passage matching selects original whole words, accent marks and exact repeated offsets', () => {
  const text = 'المقدِّمة 🟩 العِلْمُ النافعُ، ثُمَّ العِلمُ النافعُ'
  const a = quoteMatch(text,'العلم النافع')!, b = quoteMatch(text,'العلم النافع',a.end)!
  assert.equal(text.slice(a.start,a.end),'العِلْمُ النافعُ')
  assert.equal(text.slice(b.start,b.end),'العِلمُ النافعُ')
  assert.deepEqual(quoteMatch(text,'العلم النافع',b.end),a)
  assert.equal(quoteMatch(text,'علم النافع'),undefined)
  assert.equal(quoteMatch(text,'*'),undefined)
})

test('direct page links accept only canonical page addresses, and scoped search stays in the selected edition', async () => {
  for (const fake of ['http://shamela.ws/book/121/9','https://www.shamela.ws/book/121/9',
    'https://shamela.ws@evil.example/book/121/9','https://shamela.ws/book/121','https://shamela.ws/book/121/9?x=3',
    'https://shamela.ws/book/0/1','https://shamela.ws/book/121/0009'])
    assert.equal(shamelaPageAddress(fake),undefined)
  assert.deepEqual(shamelaPageAddress(' https://shamela.ws/book/121/9/ '),{bookId:121,pageId:9})
  const requests: any[] = []
  const text = 'النص العربي مع كلمات أصيلة. '.repeat(110)
  const fetcher: typeof fetch = async (u,opts) => {
    assert.equal(u,SHAMELA_ENDPOINT)
    const request = JSON.parse(String(opts?.body))
    requests.push(request)
    const response = (result:object) => new Response(JSON.stringify({jsonrpc:'2.0',id:request.id,result}),{headers:{'content-type':'application/json'}})
    if (request.method === 'initialize') return response({protocolVersion:'2025-11-25'})
    if (request.method === 'notifications/initialized') return new Response(null,{status:202})
    const args = request.params.arguments, tool = request.params.name
    if (tool === 'shamela_open')
      return response({structuredContent:{book_id:args.book_id,page_id:args.page_id,text,next_cursor:'fixture-next',
        citation:{markdown:`[المصدر التجريبي (ج ٢ ص ٤٣)](https://shamela.ws/book/${args.book_id}/${args.page_id})`},
        navigation:{next_page_id:10}}})
    assert.equal(tool,'shamela_find_scoped')
    assert.deepEqual(args.book_ids,[121])
    return response({structuredContent:{results:[{book_id:666,page_id:22,title:'Wrong edition'},{book_id:121,page_id:35,title:'Same edition'}]}})
  }
  const svc = new ShamelaLibrary(fetcher)
  await assert.rejects(svc.pageLink('https://example.com/book/121/9'))
  assert.equal(requests.length,0)
  const opened = await svc.pageLink('https://shamela.ws/book/121/9')
  assert.equal(opened.title,'المصدر التجريبي')
  assert.equal(opened.author,'')
  assert.equal(opened.printedPage,'ج ٢ ص ٤٣')
  assert.equal(svc.quote(opened.token,0,text.length).text,text)
  const next = await svc.page(121,opened.next)
  assert.equal(next.pageId,10)
  await assert.rejects(svc.page(122,9,opened.token))
  const scoped = await svc.searchEdition(opened.token,'النص العربي')
  assert.equal(scoped.partial,true)
  assert.deepEqual(scoped.hits.map(x=>[x.bookId,x.pageId]), [[121,35]])
  await assert.rejects(svc.page(666,22))
})
