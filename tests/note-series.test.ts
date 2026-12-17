import assert from 'node:assert/strict'
import test from 'node:test'
import { writeFile } from 'node:fs/promises'
import { Packer } from 'docx'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { JSONContent } from '@tiptap/core'
import { blankBook, emptyNote, parseNote, readBackup } from '../src/book.ts'
import { initialise } from '../src/editor.ts'
import { chapterNoteMarkers, hasTypedNotes, type NoteSeries } from '../src/note-series.ts'
import { importWord } from '../src/document-import.ts'
import { toWord } from '../src/word.ts'

const note = (text:string, series?:NoteSeries):JSONContent => ({ type:'footnote', attrs:{...emptyNote,text,...(series?{series}:{})} })
const para = (text:string,...content:JSONContent[]):JSONContent => ({type:'paragraph',attrs:{dir:'ltr'},content:[{type:'text',text},...content]})

test('typed labels coexist with numeric legacy labels; anchors and note data round-trip through the native backup', () => {
  const book = blankBook('Proof')
  const notes = [note('legacy first'),note('translator','translator'),note('explanation','explanation'),note('legacy second'),note('reference','reference'),note('translator second','translator')]
  book.document = {type:'doc',content:[para('Anchor ', ...notes)]}
  assert.ok(hasTypedNotes(book.document))
  assert.deepEqual(chapterNoteMarkers(notes.map(n=>parseNote(n.attrs!))).map(marker=>marker.label),['[١]','[T1]','[E1]','[٢]','[R1]','[T2]'])
  assert.deepEqual(initialise(book.document).content![0].content!.slice(1).map(n=>n.attrs!.noteMark),['[١]','[T1]','[E1]','[٢]','[R1]','[T2]'])
  assert.deepEqual(readBackup(JSON.stringify(book)).document.content![0].content!.slice(1).map(n=>n.attrs?.series),[undefined,'translator','explanation',undefined,'reference','translator'])
  assert.throws(()=>parseNote({...emptyNote,text:'unsafe',series:'unknown'}))
})

test('Word packs native bottom-of-page notes with matching custom mark, series headings, IDs and legacy numbering', async () => {
  const book = blankBook('Native footnotes proof')
  book.layout = {...book.layout, cover:false,toc:false,bibliography:false,running:false}
  book.document = {type:'doc', content:[
    para('First body anchor ',note('FIRSTLEGACY legacy note.')),
    para('First translator anchor ',note('NOTEONFIRSTPAGE translation.','translator')),
    para('First explanatory anchor ',note('EXPLAINONFIRSTPAGE explanation.','explanation')),
    {type:'pageBreak'},
    para('Second body anchor ',note('SECONDLEGACY legacy note.')),
    para('Second translator anchor ',note('NOTEONSECONDPAGE translation.','translator')),
    para('Second reference anchor ',note('REFONSECONDPAGE source.','reference')),
  ]}
  const bytes = await Packer.toBuffer(toWord(book))
  if (process.env.WARRAQ_NOTE_DOCX) await writeFile(process.env.WARRAQ_NOTE_DOCX,bytes)
  const zip = unzipSync(bytes)
  const body = strFromU8(zip['word/document.xml']), notes = strFromU8(zip['word/footnotes.xml'])
  assert.match(body, /<w:pos w:val="pageBottom"/u)
  const pairs = Array.from(body.matchAll(/<w:footnoteReference[^>]+w:id="(\d+)"([^>]+)?\/><(?:w:t[^>]*>([TER]\d+)<\/w:t)?/gu))
  assert.deepEqual(pairs.map(([,id,,marker])=>[id,marker]),[['1',undefined],['2','T1'],['3','E1'],['4',undefined],['5','T2'],['6','R1']])
  assert.equal((body.match(/w:customMarkFollows="1"/gu) || []).length,4)
  for(const [id,mark,word] of [['2','T1','NOTEONFIRSTPAGE'],['3','E1','EXPLAINONFIRSTPAGE'],['5','T2','NOTEONSECONDPAGE'],['6','R1','REFONSECONDPAGE']]){
    const n=notes.match(new RegExp('<w:footnote w:id="'+id+'">([\\s\\S]+?)</w:footnote>','u'))?.[1] || ''
    assert.ok(n.includes(word) && n.includes('<w:footnoteRef/') && !n.includes('>'+mark+'<'),n)
  }
  for(const [id,word] of [['1','FIRSTLEGACY'],['4','SECONDLEGACY']]){
    const n=notes.match(new RegExp('<w:footnote w:id="'+id+'">([\\s\\S]+?)</w:footnote>','u'))?.[1] || ''
    assert.ok(n.includes('<w:footnoteRef') && n.includes(word),n)
  }
  assert.match(notes,/Translator’s notes/u)
  assert.match(notes,/Explanations/u)
  assert.match(notes,/References/u)
  const imported = importWord(bytes,'Typed again')
  const all = imported.bundle.sections.flatMap(s=>s.doc.content!).flatMap(row=>row.content||[])
  assert.deepEqual(all.filter(n=>n.type==='footnote').map(n=>n.attrs?.series),
    [undefined,'translator','explanation',undefined,'translator','reference'])
  assert.ok(all.some(n=>n.attrs?.text==='NOTEONFIRSTPAGE translation.'))
  assert.ok(!all.some(n=>n.type==='text' && /^[TER]\d+$/u.test(n.text||'')))
  const foreign = {...zip,'word/footnotes.xml':strToU8(notes.replaceAll('WarraqFootnoteSeriesHeading','DifferentAuthorStyle'))}
  const external = importWord(Buffer.from(zipSync(foreign)),'External')
  assert.ok(external.warnings.includes('custom-note-mark'))
  const plain = external.bundle.sections.flatMap(s=>s.doc.content!).flatMap(row=>row.content||[])
  assert.ok(plain.every(n=>!n.attrs?.series))
  assert.ok(plain.some(n=>n.type==='text' && n.text==='E1'))
})
