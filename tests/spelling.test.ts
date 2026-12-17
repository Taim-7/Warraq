import test from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from '@tiptap/pm/model'
import { spellWords,spellToken,spellKey } from '../src/spelling.ts'

const schema = new Schema({nodes:{
  doc:{content:'block+'}, paragraph:{content:'inline*',group:'block'}, heading:{content:'inline*',group:'block'},
  blockquote:{content:'block+',group:'block'}, footnote:{inline:true,group:'inline',atom:true,attrs:{text:{default:''}}},
  sourceQuote:{inline:true,group:'inline',atom:true,attrs:{text:{default:''}}},
  text:{group:'inline'},
},marks:{em:{}}})
test('local Arabic spelling normalizes for dictionary lookup only; apt Latin text keeps apostrophes',()=>{
  assert.deepEqual(spellToken('مُّحَمَّدٌ'),{word:'محمد',language:'ar'})
  assert.deepEqual(spellToken('إنها'),{word:'إنها',language:'ar'})
  assert.equal(spellToken('لـِلكتاب')?.word,'للكتاب')
  assert.equal(spellToken('١٢٣'),undefined)
  assert.equal(spellToken('TAJ'),undefined)
  assert.equal(spellToken('كَلمةabc'),undefined)
  assert.equal(spellToken('‘book’'),undefined)
  assert.equal(spellToken('don’t')?.word,"don't")
  assert.equal(spellKey({word:'Receive',language:'en'}),'en:receive')
})

test('review span combines marks, skips structured sources, manual Quran brackets and blockquote, and resumes without skipping prose',()=>{
  const doc=schema.nodeFromJSON({type:'doc',content:[
    {type:'paragraph',content:[
      {type:'text',text:'وبال'}, {type:'text',text:'مكتبة',marks:[{type:'em'}]}, {type:'text',text:' test1 '},
      {type:'sourceQuote',attrs:{text:'STRUCTUREDNOTPROSE'}},
      {type:'footnote',attrs:{text:'NOTENOTPROSE'}},
      {type:'text',text:'﴿غغمم﴾ المكيتبة '},
      {type:'text',text:'receive'}]},
    {type:'blockquote',content:[{type:'paragraph',content:[{type:'text',text:'QUOTEDNOTPROSE'}]}]},
    {type:'paragraph',content:[{type:'text',text:'الخاتمة'}]},
  ]})
  const page=spellWords(doc,0,1)
  assert.equal(page.words[0].original,'وبالمكتبة')
  assert.notEqual(page.next,undefined)
  const rest=spellWords(doc,page.next)
  assert.deepEqual(rest.words.map(hit=>hit.original),['المكيتبة','receive','الخاتمة'])
  for (const {original,start,end} of [...page.words,...rest.words]) assert.equal(doc.textBetween(start,end),original)
})
