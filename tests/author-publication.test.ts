import test from 'node:test'
import assert from 'node:assert/strict'
import { pageSpans,rangeLength,rangeText,unionSpans } from '../src/page-ranges.ts'
import { adjacentChapter, adjacentVolume, chapterMovement, moveChapter, orderIds, undoChapterOrder, volumeKey } from '../src/chapter-order.ts'
import { newProject, newSection, summarize, checkProject, volumes } from '../src/project.ts'
import { cleanNoteHeading,noteHeading } from '../src/note-series.ts'

test('physical page ranges accept both Arabic numeral families, validate bounds and normalize duplicate leaves',()=>{
  const rows=pageSpans('۱۸–۱۹، ١٧, 17, 26',30)
  assert.equal(rangeText(rows),'17-19, 26')
  assert.equal(rangeLength(rows),4)
  assert.equal(rangeText(unionSpans([...rows,{first:29,last:29}])),'17-19, 26, 29')
  for (const input of ['','0','17-16','x-19','8,,9','3.4','31','٣٠-٣١','4..9']) assert.throws(()=>pageSpans(input,30))
})
test('chapter drag adjusts volume starts by membership without changing the active chapter or contents',()=>{
  const {project}=newProject()
  const make=(title:string)=>summarize(newSection(title),'chapter',title)
  const [a,b,c,d]=['a','b','c','d'].map(make)
  project.chapters.push(a,b,c,d);project.starts=[c.id,d.id];project.active=b.id
  const intro=project.chapters[0].id
  assert.equal(moveChapter(project,intro,b.id,'after'),undefined)
  assert.deepEqual(moveChapter(project,b.id,intro,'before')?.chapters.map(c=>c.id),[intro,b.id,a.id,c.id,d.id],
    'dropping above the introduction moves to the real start of volume 1, after front matter')
  assert.equal(moveChapter(project,d.id,a.id,'after'),undefined,'never empty a volume')
  const change=moveChapter(project,b.id,c.id,'before')!
  const next=checkProject({...project,...change})
  assert.equal(next.active,b.id)
  assert.deepEqual(volumes(next).map(v=>v.chapters.map(c=>c.title)),[[project.chapters[0].title,'a'],['b','c'],['d']])
  assert.deepEqual(next.starts,[b.id,d.id])
  assert.equal(adjacentChapter(next,b.id,-1),a.id)
  const undo={book:project.id,before:orderIds(project),beforeStarts:project.starts,after:orderIds(next),afterStarts:next.starts,focus:b.id}
  next.chapters[2]={...next.chapters[2],title:'A later text edit'}
  const restored=undoChapterOrder(next,undo)!
  assert.deepEqual(orderIds(restored),orderIds(project))
  assert.equal(restored.chapters[2].title,'A later text edit')
  assert.equal(undoChapterOrder({...next,starts:[]},undo),undefined)
})


test('explicit chapter destinations and volume reorder preserve the hierarchy and front matter',()=>{
  const {project}=newProject()
  const make=(title:string)=>summarize(newSection(title),'chapter',title)
  const [a,b,c,d,e]=['a','b','c','d','e'].map(make),intro=project.chapters[0]
  project.chapters.push(a,b,c,d,e);project.starts=[c.id,e.id];project.active=d.id
  const groups=(p:Pick<typeof project,'chapters'|'starts'>)=>volumes(p).map(v=>v.chapters.map(ch=>ch.id))
  const moved=chapterMovement(project,{type:'chapter-to-volume',id:d.id,target:a.id,edge:'start'})!
  assert.deepEqual(groups(moved),[[intro.id,d.id,a.id,b.id],[c.id],[e.id]])
  const after=chapterMovement(moved,{type:'relative',id:a.id,target:b.id,side:'after'})!
  assert.deepEqual(groups(after),[[intro.id,d.id,b.id,a.id],[c.id],[e.id]])
  assert.equal(adjacentVolume(after,d.id,1),c.id)
  const reordered=chapterMovement(after,{type:'volume',id:d.id,target:e.id,side:'after'})!
  const validated=checkProject({...project,...reordered})
  assert.equal(validated.active,d.id)
  assert.deepEqual(groups(validated),[[intro.id,c.id],[e.id],[d.id,b.id,a.id]])
  assert.deepEqual(volumes(validated).map(volumeKey),[c.id,e.id,d.id])
  assert.equal(chapterMovement(validated,{type:'chapter-to-volume',id:e.id,target:d.id,edge:'end'}),undefined,'does not silently delete an empty volume')
  const frontOnly={...project,starts:[a.id,c.id,e.id]}
  assert.equal(chapterMovement(frontOnly,{type:'volume',id:a.id,target:intro.id,side:'before'}),undefined)
  assert.ok(chapterMovement(frontOnly,{type:'volume',id:e.id,target:a.id,side:'before'}))
})


test('book note headings normalize and preserve independent typed family defaults',()=>{
  const {project}=newProject()
  const saved=checkProject({...project,noteHeadings:{translator:'  English  working notes ',reference:'عزو المصادر'}})
  assert.deepEqual(saved.noteHeadings,{translator:'English working notes',reference:'عزو المصادر'})
  assert.equal(noteHeading('explanation',saved.noteHeadings,true),'Explanations')
  assert.equal(noteHeading('translator',saved.noteHeadings,true),'English working notes')
  for(const bad of ['','cannot\nwrap','safe-looking\u202Ewrong','<markup>','a'.repeat(73)]){
    assert.equal(cleanNoteHeading(bad),undefined)
    assert.throws(()=>checkProject({...project,noteHeadings:{translator:bad}}))
  }
})
