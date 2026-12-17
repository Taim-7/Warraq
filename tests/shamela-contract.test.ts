import assert from 'node:assert/strict'
import test from 'node:test'
import { ShamelaLibrary, printedLocator } from '../desktop/shamela.ts'
import { captureShamelaQuote, verifyShamelaQuote } from '../src/shamela-capture.ts'
import { SHAMELA_ENDPOINT, type ShamelaPage } from '../src/shamela-contract.ts'
import { displayedQuote } from '../src/sources.ts'

test('uses the printed locator, never assigns an internal page ID as a page number', () => {
  const same = 'https://shamela.ws/book/120/459'
  assert.equal(printedLocator({markdown:`[كتاب (١/ ٤٩٣)](${same})`},120,459),'١/ ٤٩٣')
  assert.equal(printedLocator({markdown:`[كتاب دون ترقيم](${same})`},120,459),'')
  assert.throws(() => printedLocator({markdown:'[عنوان (ص ١)](https://another.example/book/120/459)'},120,459))
  assert.throws(() => printedLocator({markdown:`[كتاب](${same})`},120,460))
})

test('captures exact words with no invented page and checks the receipt offline', () => {
  const page: ShamelaPage = { token:'fixture',bookId:120,pageId:459,title:'كتاب تجريبي',author:'المؤلف',
    printedPage:'',text:'الكلمةُ مع ما بعدها',remainder:true,continued:false }
  const end = page.text.indexOf(' ')
  const quote = captureShamelaQuote(page,0,end)
  assert.equal(quote.text,page.text.slice(0,end))
  assert.equal(quote.locator,'المؤلف، https://shamela.ws/book/120/459')
  assert.match(displayedQuote(quote.text,quote.origin),/\[…\]$/u)
  assert.equal(verifyShamelaQuote(quote.text,quote.source,quote.locator,quote.origin),true)
  assert.equal(verifyShamelaQuote(quote.text + '!',quote.source,quote.locator,quote.origin),false)
  assert.throws(() => captureShamelaQuote(page,1,end))
  for (const length of [499,500,501,16000]) {
    const large = {...page,text:'ك'.repeat(length)}
    const q = captureShamelaQuote(large,0,length)
    assert.equal(q.text.length,length)
    assert.equal(verifyShamelaQuote(q.text,q.source,q.locator,q.origin),true)
  }
  const excess = {...page,text:'ك'.repeat(16001)}
  assert.throws(() => captureShamelaQuote(excess,0,excess.text.length))
})

test('restricts endpoint and operations; oversized, non-JSON, mismatched and unrelated pages fail closed', async () => {
  const queries: string[] = []
  const fake: typeof fetch = async (url, init) => {
    assert.equal(String(url),SHAMELA_ENDPOINT)
    assert.equal(init?.redirect,'error')
    assert.equal(init?.credentials,'omit')
    const request = JSON.parse(String(init?.body))
    queries.push(request.method)
    const response = (result:object) => new Response(JSON.stringify({jsonrpc:'2.0',id:request.id,result}),{headers:{'content-type':'application/json'}})
    if (request.method === 'initialize') return response({protocolVersion:'2025-11-25'})
    if (request.method === 'notifications/initialized') return new Response(null,{status:202})
    if (request.params.name === 'shamela_find') return response({structuredContent:{layers:[{results:[{book_id:120,page_id:9,title:'مصدر تجريبي'}]}]}})
    return response({structuredContent:{book_id:120,page_id:10,text:'سترفض الصفحة الخاطئة',citation:{markdown:'[عنوان](https://shamela.ws/book/120/10)'}}})
  }
  const svc = new ShamelaLibrary(fake)
  await assert.rejects(svc.page(120,9))
  await assert.rejects(svc.search({phrase:'',title:'',author:''}))
  assert.equal(queries.length,0)
  await svc.search({phrase:'مصدر تجريبي',title:'',author:''})
  await assert.rejects(svc.page(120,15))
  await assert.rejects(svc.page(120,9),/Wrong edition or page/u)
  assert.deepEqual(queries,['initialize','notifications/initialized','tools/call','tools/call'])
  const nonJson = new ShamelaLibrary(async () => new Response('<html>unexpected</html>',{headers:{'content-type':'text/html'}}))
  await assert.rejects(nonJson.search({phrase:'مصدر تجريبي',title:'',author:''}),/Unexpected/u)
  const tooLarge = new ShamelaLibrary(async () => new Response('x'.repeat(1_600_000),{headers:{'content-type':'application/json'}}))
  await assert.rejects(tooLarge.search({phrase:'مصدر تجريبي',title:'',author:''}),/limit/u)
})
