import test from 'node:test'
import assert from 'node:assert/strict'
import { ShamelaLibrary } from '../desktop/shamela.ts'
import { captureShamelaQuote, verifyShamelaQuote } from '../src/shamela-capture.ts'
import { featuredEditions } from '../src/shamela-editions.ts'
import { shamelaScopes, type ShamelaPage } from '../src/shamela-contract.ts'
import { quoteCitation } from '../src/citation-format.ts'
import { digitalSourceLinks } from '../src/source-links.ts'
import { illustrationsOf } from '../src/illustrations.ts'

test('known edition bibliographic line excludes source vendor, and read-back only exists separately',()=>{
  const book=featuredEditions[0]
  const page:ShamelaPage={token:'fixture',bookId:book.bookId,pageId:459,text:'نص للاختبار فقط',printedPage:'١/ ٤٩٣',
    title:book.display,author:book.author,remainder:false,continued:false}
  const capture=captureShamelaQuote(page,0,page.text.length)
  assert.match(quoteCitation(capture),/ابن القيم.*زاد المعاد.*مؤسسة الرسالة.*الإصدار الثاني.*١\/ ٤٩٣/su)
  assert.doesNotMatch(quoteCitation(capture),/شاملة|shamela|imported/u)
  assert.match(capture.locator,/shamela\.ws\/book\/21713\/459/u)
  assert.ok(verifyShamelaQuote(capture.text,capture.source,capture.locator,capture.origin))
  const node={type:'sourceQuote',attrs:{...capture,id:'bsource01',align:'start'}}
  const items=digitalSourceLinks([{type:'doc',content:[node,node]}])
  assert.deepEqual(items,[{reference:quoteCitation(capture),url:'https://shamela.ws/book/21713/459'}])
})

test('Books default and topics exclude primary Sunnah; parser requests the chosen official search scope',async()=>{
  for(const [key,categories] of Object.entries(shamelaScopes)) {
    assert.ok(categories.length<=20)
    assert.equal(categories.some(i=>i===6),key==='sunnah')
  }
  const requests:Record<string,any>[]=[]
  const fetcher:typeof fetch=async (_,opts)=>{
    const req=JSON.parse(String(opts?.body))
    requests.push(req)
    const send=(result:object)=>new Response(JSON.stringify({jsonrpc:'2.0',id:req.id,result}),{headers:{'content-type':'application/json'}})
    if(req.method==='initialize') return send({protocolVersion:'2025-11-25'})
    if(req.method==='notifications/initialized') return new Response(null,{status:202})
    return send({structuredContent:{results:[{title:'شرح تجريبي',book_id:8,page_id:19,author:'كاتب تجريبي'}]}})
  }
  const svc=new ShamelaLibrary(fetcher)
  await assert.rejects(svc.search({phrase:'نص فيه حروف',title:'',author:'',scope:6}))
  assert.equal(requests.length,0)
  const match=await svc.search({phrase:'نص فيه حروف',title:'الكتاب',author:'كاتب',scope:'explanations'})
  assert.equal(match.hits.length,1)
  assert.deepEqual(requests.at(-1)!.params,{name:'shamela_find_scoped',
    arguments:{query:'نص فيه حروف',category_ids:[7,8,9,10],book_names:['الكتاب'],author_names:['كاتب'],difficulty:'easy',limit:16}})
})

test('finds legitimate figure types, distinguishes blank alt text from an author-supplied caption',()=>{
  const picture={type:'picture',attrs:{id:'bpictures01',image:{id:'f'.repeat(64),width:40,height:40},caption:'تعليق',alt:'',align:'start',width:70}}
  const graph={type:'dataBlock',attrs:{id:'bfigures01',mode:'bars',title:'رسم',label:'اسم',metric:'عدد',rows:[{name:'صنف',value:1}]}}
  const rows=[...illustrationsOf({type:'doc',content:[picture,graph]})]
  assert.deepEqual(rows,[{id:'bpictures01',kind:'picture',title:'تعليق',missingCaption:false,missingAlt:true},{id:'bfigures01',kind:'bars',title:'رسم'}])
})

test('broad books search uses independent documented category cursors and marks incomplete lookups',async()=>{
  const calls: Record<string, any>[]=[]
  const client=new ShamelaLibrary(async (_url,init)=>{
    const req=JSON.parse(String(init?.body))
    const send=(result:object)=>new Response(JSON.stringify({jsonrpc:'2.0',id:req.id,result}),{headers:{'content-type':'application/json'}})
    if(req.method==='initialize') return send({protocolVersion:'2025-11-25'})
    if(req.method==='notifications/initialized') return new Response(null,{status:202})
    const a=req.params.arguments
    calls.push(a)
    if(a.query==='كتاب بعنوان فريد' && !a.category_ids.includes(1))
      return send({isError:true,structuredContent:{ok:false,error:'scope_conflict',message:'Empty scope fixture'}})
    if(a.cursor==='secondary') return send({isError:true})
    const first=a.category_ids.includes(1)
    const book_id=first?900:901, page_id=a.cursor?30:20
    return send({structuredContent:{results:[{title:'طبعة تجريبية',book_id,page_id}],
      ...(!a.cursor?{next_cursor:first?'primary':'secondary'}:{})}})
  })
  const got=await client.search({phrase:'لغة النص',title:'',author:'',scope:'books'})
  assert.equal(got.partial,false)
  assert.equal(got.more,true)
  assert.deepEqual(got.hits.map(h=>h.bookId),[900,901])
  const next=await client.search(undefined,true)
  assert.equal(next.partial,true)
  assert.deepEqual(next.hits.map(h=>[h.bookId,h.pageId]),[[900,30]])
  assert.deepEqual(calls.map(a=>a.cursor),[undefined,undefined,'primary','secondary'])
  const onlyOneGroup=await client.search({phrase:'كتاب بعنوان فريد',title:'',author:'',scope:'books'})
  assert.equal(onlyOneGroup.partial,false,'a valid scope containing no books is not a coverage failure')
  assert.deepEqual(onlyOneGroup.hits.map(h=>h.bookId),[900])
})
