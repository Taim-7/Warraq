import assert from 'node:assert/strict'
import test from 'node:test'
import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Shelf } from '../src/disk.ts'
import { newProject, newSection, summarize } from '../src/project.ts'
import { indexedProse, manuscriptPattern, matchProse, manuscriptSearchLimit } from '../src/manuscript-search.ts'

test('literal matches keep original Arabic, join formatting, and exclude different text blocks and atoms', () => {
  const data = indexedProse({type:'doc',content:[
    {type:'paragraph',content:[{type:'text',text:'قبل بِسْـ'},{type:'text',text:'مِ الله 😀 a+b',marks:[{type:'bold'}]}]},
    {type:'paragraph',content:[{type:'text',text:'آخر'},{type:'footnote',attrs:{text:'سري'}},{type:'text',text:'سطر'}]},
    {type:'quoteBox',attrs:{text:'سري'}},
  ]})
  const pattern = manuscriptPattern('بسم الله')!
  const [hit] = Array.from(matchProse(data.entries,pattern))
  assert.equal(hit.match, 'بِسْـمِ الله')
  assert.equal(hit.start,4)
  assert.equal(Array.from(matchProse(data.entries, manuscriptPattern('A+B')!))[0].match,'a+b')
  assert.equal(Array.from(matchProse(data.entries, manuscriptPattern('سري')!)).length,0)
  assert.equal(Array.from(matchProse(data.entries, manuscriptPattern('آخرسطر')!)).length,0)
})

test('whole-book results respect volumes, revision cache, cancellation and result cap',async () => {
  const dir = await mkdtemp(join(tmpdir(),'warraq-find-'))
  try {
    const shelf = new Shelf(dir)
    const { project, sections } = newProject({title:'Search test'})
    const second = newSection('Second volume')
    second.doc.content!.push({type:'paragraph',content:[{type:'text',text:'Needle ' + 'Many '.repeat(130)}]})
    sections.push(second)
    project.chapters.push(summarize(second,'chapter',''))
    project.starts = [second.id]
    const saved = await shelf.save(project,sections)
    const result = (await shelf.searchManuscript(saved.id,'NEEDLE'))!
    assert.deepEqual(result.hits.map(({volume,chapter,match}) => ({volume,chapter,match})), [{volume:2,chapter:second.id,match:'Needle'}])
    const capped = await shelf.searchManuscript(saved.id,'Many')
    assert.equal(capped?.hits.length, manuscriptSearchLimit)
    assert.equal(capped?.more, true)
    assert.equal(await shelf.searchManuscript(saved.id,'needle', () => false),undefined)
    second.doc.content!.pop()
    await shelf.save(saved,[second])
    assert.equal((await shelf.searchManuscript(saved.id,'Needle'))!.hits.length, 0)
  } finally { await rm(dir,{recursive:true,force:true}) }
})
