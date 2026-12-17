import assert from 'node:assert/strict'
import test from 'node:test'
import { Schema } from '@tiptap/pm/model'
import { reviewProse } from '../src/prose-review.ts'
import { spellWords } from '../src/spelling.ts'
import { bodyIndentMax,shiftBodyIndent,validBodyIndent } from '../src/paragraph-indent.ts'

const schema=new Schema({
  nodes:{doc:{content:'block+'}, paragraph:{group:'block',content:'inline*',attrs:{authorStyle:{default:null}}},
    heading:{group:'block',content:'inline*'},text:{group:'inline'},
    blockquote:{group:'block',content:'paragraph+'},sourceQuote:{group:'inline',inline:true,atom:true}},
  marks:{code:{}},
})
const p=(text:string)=>schema.node('paragraph',null,text?schema.text(text):undefined)
const doc=(...paragraphs:string[])=>schema.node('doc',null,paragraphs.map(p))

test('Arabic punctuation, duplicate words and bounded English agreement use exact UTF-16 ranges',()=>{
  const d=doc('📘 الكتاب ،والقلم ثم ثم نكتب.','I is here; they is ready,now.')
  const results=reviewProse(d).findings
  assert.deepEqual(results.map(f=>[f.rule,f.original,f.replacement]),[
    ['space-before',' ',''],['space-after','،','، '],['repeat',' ثم',''],
    ['en-agreement','is','am'],['en-agreement','is','are'],['space-after',',',', '],
  ])
  for(const f of results) assert.equal(d.textBetween(f.from,f.to),f.original)
})

test('both checkers skip protected atoms, decorative quotes, blockquotes and Qur’an brackets across paragraphs',()=>{
  const d=schema.node('doc',null,[
    p('﴿ كلام ،منقول'),p('أي أي ؟ هنا ﴾ كتاب ،بين'),
    p('نص «كلمة ،كلمة» و “they is here” و ‘I is ready’.'), p('https://example.org/search?q=x,y'),
    schema.node('blockquote',null,[p('ذلك ذلك ،مقصود')]),
    schema.node('paragraph',{authorStyle:'pull-quote'},schema.text('اقتباس ،بارز')),
    schema.node('paragraph',null,[schema.text('خطأ'),schema.node('sourceQuote'),schema.text('خطأ')]),
  ])
  assert.deepEqual(reviewProse(d).findings.map(f=>f.original),[' ','،'])
  const words=spellWords(d).words.map(f=>f.original)
  assert.ok(!words.includes('منقول')&&!words.includes('كلمة')&&!words.includes('ready'))
  assert.ok(words.includes('كتاب'))
  assert.equal(spellWords(doc('The writer doesn’t object.')).words.find(f=>f.original==='doesn’t')?.word,"doesn't")
})

test('large batches have a forward resume point and the body margin has strict bounds',()=>{
  const d=doc(...Array.from({length:181},()=> 'العلم ،مفيد'))
  const first=reviewProse(d), second=reviewProse(d,first.next!)
  assert.equal(first.findings.length,80)
  assert.ok(second.findings[0].from>first.findings.at(-1)!.from)
  assert.equal(shiftBodyIndent(bodyIndentMax,1),bodyIndentMax)
  assert.equal(shiftBodyIndent(0,-1),0)
  assert.ok(!validBodyIndent(-1) && !validBodyIndent(bodyIndentMax+1) && !validBodyIndent('340') && !validBodyIndent(1.2))
})
