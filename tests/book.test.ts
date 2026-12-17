import assert from 'node:assert/strict'
import test from 'node:test'
import { Packer } from 'docx'
import { strFromU8, unzipSync } from 'fflate'
import { type JSONContent } from '@tiptap/core'
import {
  bibliographicSources,
  blankBook,
  chapters,
  citation,
  demoBook,
  digits,
  emptyNote,
  escape,
  fileName,
  maxBytes,
  parseNote,
  promptFor,
  readBackup,
  reviewState,
  textOf,
  type Note,
} from '../src/book.ts'
import { initialise } from '../src/editor.ts'
import { toWord } from '../src/word.ts'

const source: Note = {
  ...emptyNote,
  kind: 'book',
  source: 'كتاب القراءة',
  author: 'فلان',
  edition: 'الثانية',
  volume: '2',
  page: '103',
}

test('citations keep the locator out of the source list, merge editions only when identical', () => {
  assert.equal(citation(source), 'كتاب القراءة، فلان، الثانية، ج ٢، ص ١٠٣')
  assert.equal(citation(source, true), 'كتاب القراءة، فلان، الثانية')
  assert.equal(digits('1–٧'), '١–٧')
  assert.equal(citation(parseNote({ kind: 'verse', source: 'طه', number: '114' })), 'سورة طه، الآية ١١٤')
  const later = { ...source, page: '280' }
  const another = { ...source, edition: 'الثالثة' }
  assert.deepEqual(
    bibliographicSources([source, later, another, { ...emptyNote, text: 'ملحوظة' }]).map((n) =>
      citation(n, true),
    ),
    ['كتاب القراءة، فلان، الثانية', 'كتاب القراءة، فلان، الثالثة'],
  )
  assert.throws(() => parseNote({ kind: 'comment', text: '  ' }))
  assert.throws(() => parseNote({ kind: 'hadith', source: 'كتاب' }))
  assert.throws(() => parseNote({ kind: 'verse', number: '7' }))
  assert.throws(() => parseNote({ kind: '__proto__', source: 'x' }))
})

test('reordering preserves IDs; copied headings receive a fresh ID and notes are renumbered', () => {
  const book = demoBook()
  const blocks = book.document.content!
  const copy = structuredClone(blocks[0])
  const call = structuredClone(blocks[2].content![0].content![1])
  blocks.push(copy, { type: 'paragraph', content: [call] })
  initialise(book.document)
  assert.notEqual(copy.attrs!.uid, blocks[0].attrs!.uid)
  assert.equal(call.attrs!.n, 4)
  blocks.unshift(blocks.pop()!)
  initialise(book.document)
  assert.equal(call.attrs!.n, 1)
  const first = chapters(book.document)[0]
  assert.equal(first.id, 'opening')
  assert.match(first.original, /سورة طه/)
})

test('source and translation remain separate; changed references or prose invalidate approval', () => {
  const b = demoBook()
  const before = chapters(b.document)
  const c = before[0]
  assert.equal(before.length, 3)
  assert.match(c.original, /النيّة في القراءة/)
  assert.match(promptFor(c), /صحيح البخاري/)
  assert.doesNotMatch(promptFor(c), /ترتيب الدفتر/)
  const draft = { text: 'A reviewed chapter', original: c.original, approved: false }
  assert.equal(reviewState(c), 'empty')
  assert.equal(reviewState(c, draft), 'draft')
  draft.approved = true
  b.translations[c.id] = draft
  assert.equal(reviewState(c, draft), 'approved')
  const verse = b.document.content![2].content![0].content![1]
  verse.attrs!.text = 'تغيير الحاشية'
  assert.equal(reviewState(chapters(b.document)[0], draft), 'stale')
  const restored = readBackup(JSON.stringify(b))
  assert.deepEqual(restored, b)
  assert.equal(reviewState(chapters(restored.document)[0], restored.translations[c.id]), 'stale')
  assert.equal(textOf(restored.document).includes('تغيير الحاشية'), false)
  assert.equal(chapters(blankBook('كتاب').document).length, 0)
})

test('backups preserve Arabic + English and only import supported fields', () => {
  const b = blankBook('باب: الحروف?')
  b.document.content = [
    {
      type: 'paragraph',
      attrs: { dir: 'ltr', onclick: 'x' },
      content: [
        { type: 'text', text: 'رَبِّ زِدْنِي — Book 2', marks: [{ type: 'bold', attrs: { href: 'not-a-link' } }] },
      ],
    },
  ]
  assert.equal(fileName(b), 'باب_ الحروف_')
  const cleaned = readBackup(JSON.stringify(b)).document
  assert.deepEqual(cleaned.content![0].attrs, { dir: 'ltr' })
  assert.deepEqual(cleaned.content![0].content![0].marks, [{ type: 'bold' }])
  assert.equal(textOf(cleaned), 'رَبِّ زِدْنِي — Book 2')
  assert.equal(escape('<img onload="x"> &'), '&lt;img onload=&quot;x&quot;&gt; &amp;')
  function rejectNode(node: JSONContent) {
    b.document.content = [node]
    assert.throws(() => readBackup(JSON.stringify(b)))
  }
  rejectNode({ type: 'image', attrs: { src: 'file:///tmp/test' } })
  rejectNode({ type: 'paragraph', attrs: { dir: 'bad' } })
  rejectNode({ type: 'text', text: 'x', marks: [{ type: 'link' }] })
  rejectNode({ type: 'text', text: '\u0000' })
  b.document.content=[{type:'heading',attrs:{level:4,onclick:'ignore'},content:[{type:'text',text:'مستوى رابع'}]}]
  const fourth=readBackup(JSON.stringify(b)).document.content![0]
  assert.equal(fourth.attrs?.level,4)
  assert.equal(fourth.attrs?.onclick,undefined)
  assert.equal(fourth.content?.[0].text,'مستوى رابع')
  rejectNode({ type: 'heading', attrs: { level: 5 } })
  rejectNode({ type: 'footnote', attrs: { kind: 'verse' } })
  assert.throws(() => readBackup(JSON.stringify({ ...b, layout: { ...b.layout, margin: 100 } })))
  assert.throws(() => readBackup(' '.repeat(maxBytes + 1)))
})

test('DOCX has native per-page notes, heading links, PAGEREF, margins, header and page fields', async () => {
  const b = demoBook()
  const chapter = chapters(b.document)[0]
  b.header = 'الترويسة المخصّصة'
  b.translations[chapter.id] = {
    approved: true,
    original: chapter.original,
    text: 'NEVER IN THE ARABIC MANUSCRIPT',
  }
  const zip = unzipSync(await Packer.toBuffer(toWord(b)))
  const xml = (name: string) => strFromU8(zip['word/' + name + '.xml'])
  const doc = xml('document')
  assert.equal(doc.match(/<w:footnoteReference\b/g)?.length, 3)
  assert.equal(doc.match(/<w:bookmarkStart\b/g)?.length, 7)
  assert.equal(doc.match(/>PAGEREF /g)?.length, 7)
  assert.equal(doc.match(/<w:hyperlink\b/g)?.length, 7)
  assert.match(doc, /w:val="Heading1"/)
  assert.match(doc, /<w:bidi\/>/)
  assert.match(doc, /<w:rtl\/>/)
  assert.match(doc, /<w:pgMar /)
  assert.match(doc, /المصادر والمراجع/)
  assert.match(xml('header1'), /الترويسة المخصّصة/)
  assert.match(xml('footer1'), />PAGE</)
  const footnotes = xml('footnotes')
  assert.equal(footnotes.match(/<w:footnote w:id="\d+">/g)?.length, 3)
  assert.match(footnotes, /سورة طه، الآية ١١٤/)
  assert.match(footnotes, /حديث رقم ١/)
  assert.doesNotMatch(doc, /NEVER IN THE ARABIC MANUSCRIPT/)
  assert.doesNotMatch(strFromU8(zip['word/_rels/document.xml.rels']), /TargetMode="External"/)
})

test('custom Word export can omit generated sections and retain explicit LTR blocks', async () => {
  const b = demoBook()
  b.layout = { ...b.layout, cover: false, toc: false, running: false, bibliography: false }
  b.document.content!.push({
    type: 'paragraph',
    attrs: { dir: 'ltr' },
    content: [{ type: 'text', text: 'English line' }],
  })
  const zip = unzipSync(await Packer.toBuffer(toWord(b)))
  const doc = strFromU8(zip['word/document.xml'])
  assert.doesNotMatch(doc, /فهرس المحتويات|PAGEREF|المصادر والمراجع|دفتر الفوائد/)
  assert.match(doc, /English line/)
  assert.match(doc, /<w:bidi w:val="false"/)
  assert.equal(zip['word/header1.xml'], undefined)
  assert.equal(doc.match(/<w:footnoteReference\b/g)?.length, 3)
})
