import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Packer } from 'docx'
import { strFromU8, unzipSync } from 'fflate'
import { uid } from '../src/book.ts'
import { contentsDepth, headingsOf, subheadings } from '../src/contents.ts'
import { Shelf } from '../src/disk.ts'
import { bars, checkDataBlock } from '../src/figures.ts'
import { newProject, newSection, summarize, volumeWordBook } from '../src/project.ts'
import {
  bukhariCitation,
  hadithCitation,
  hadithExcerpt,
  displayedQuote,
  excerptLabel,
  checkOrigin,
  credits,
  parseQuotePack,
  quranSelection,
  quranExcerpt,
  quranVerses,
  searchKey,
} from '../src/sources.ts'
import { toWord } from '../src/word.ts'

test('Arabic matching tolerates tashkeel and alternate numerals without editing the display source', () => {
  assert.equal(searchKey('طَــهَ — الآية ١١٤'), 'طه الايه 114')
  const text = 'قُلْ هُوَ ٱللَّهُ أَحَدٌ'
  const q = quranSelection(
    { number: 112, name: 'الإخلاص', translit: 'Al-Ikhlas', count: 1, verses: [text] },
    1,
    1,
  )
  assert.equal(q.text, text)
  assert.equal(q.origin.surah, 112)
  assert.match(q.locator, /١/)
  assert.throws(() =>
    quranSelection({ number: 112, name: 'الإخلاص', translit: 'Al-Ikhlas', count: 1, verses: [text] }, 1, 2),
  )
  assert.throws(() => checkOrigin({ kind: 'tanzil', surah: 116, first: 1, last: 3 }))
  assert.equal(credits([{ type: 'quoteBox', attrs: { origin: q.origin } }]).length, 1)
})
test('Tanzil opening basmala is separate from numbered ayah 1 and no letters are changed', () => {
  const opener = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
  const first = 'قُلْ هُوَ ٱللَّهُ أَحَدٌ'
  const c = {
    number: 112,
    name: 'الإخلاص',
    translit: 'Al-Ikhlas',
    count: 2,
    verses: [opener + ' ' + first, 'ٱللَّهُ ٱلصَّمَدُ'],
  }
  assert.deepEqual(quranVerses(c, 1, 1), { preface: '', verses: [first] })
  assert.equal(quranSelection(c, 1, 1).text, first)
  assert.equal(quranSelection(c, 1, 2).text, opener + '\n' + first + '\n' + c.verses[1])
  assert.equal(
    quranSelection({ number: 1, name: 'الفاتحة', translit: 'al-Fatihah', count: 1, verses: [opener] }, 1, 1)
      .text,
    opener,
  )
  assert.equal(quranSelection({ ...c, number: 9 }, 1, 1).text, c.verses[0])
})
test('verse excerpt keeps complete words, tight verse numbers and canonical UTF-16 offsets', () => {
  const basmala = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
  const words = ['قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'ٱللَّهُ ٱلصَّمَدُ', 'لَمْ يَلِدْ وَلَمْ يُولَدْ', 'وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ']
  const c = { number: 112, name: 'الإخلاص', translit: 'Al-Ikhlas', count: 4, verses: [basmala + ' ' + words[0], ...words.slice(1)] }
  const selectable = words.join('\n')
  const start2 = words[0].length + 1, firstWord = words[1].split(' ')[0]
  const part = quranExcerpt(c, 1, 4, start2, start2 + firstWord.length)!
  assert.equal(part.text, firstWord)
  assert.deepEqual(part.origin, { kind: 'tanzil', surah: 112, first: 2, last: 2, excerpt: { start: 0, end: firstWord.length, length: words[1].length } })
  assert.equal(displayedQuote(part.text, part.origin), firstWord + ' […]')
  assert.deepEqual(quranExcerpt(c, 1, 4, start2, start2 + words[1].length), quranSelection(c, 2, 2))
  const through3 = start2 + words[1].length + 1 + words[2].indexOf(' ')
  const across = quranExcerpt(c, 1, 4, start2, through3)!
  assert.equal(across.text, selectable.slice(start2, through3))
  assert.deepEqual(across.origin, { kind: 'tanzil', surah: 112, first: 2, last: 3,
    excerpt: { start: 0, end: through3 - start2, length: words[1].length + 1 + words[2].length } })
  assert.equal(quranExcerpt(c, 1, 4, start2 + 1, start2 + firstWord.length), undefined)
  assert.equal(quranExcerpt(c, 1, 4, 0, selectable.length), undefined)
  const nearlyWhole = quranExcerpt(c, 1, 4, words[0].indexOf(' ') + 1, selectable.length)!
  const complete = quranSelection(c, 1, 4).text
  const { start, end, length } = nearlyWhole.origin.excerpt!
  assert.equal(complete.slice(start, end), nearlyWhole.text)
  assert.equal(length, complete.length)
  assert.ok(start > basmala.length)
})
test('private quotation import is schema-checked rather than a URL or a silent remote query', () => {
  const id = uid()
  const quote = {
    id,
    text: 'نص للتجربة',
    origin: {
      kind: 'personal',
      author: 'كاتب',
      title: 'مرجع',
      locator: 'صفحة ٣',
      url: 'https://example.test/edition',
    },
  }
  assert.deepEqual(parseQuotePack({ schema: 'warraq-quotes/1', quotes: [quote] }), [quote])
  assert.throws(() => parseQuotePack({ schema: 'warraq-quotes/1', quotes: [quote, quote] }))
  assert.throws(() => checkOrigin({ ...quote.origin, url: 'file:///manuscript' }))
  assert.throws(() => checkOrigin({ ...quote.origin, url: 'https://person:pass@example.test/edition' }))
})
test('contents depth changes nested entries without duplicating the first chapter heading', () => {
  const section = newSection('الفصل الأوّل')
  section.doc.content!.push(
    { type: 'heading', attrs: { level: 2, uid: uid() }, content: [{ type: 'text', text: 'تفصيل' }] },
    { type: 'heading', attrs: { level: 3, uid: uid() }, content: [{ type: 'text', text: 'مثال' }] },
  )
  const row = { ...summarize(section, 'chapter', ''), headings: headingsOf(section) }
  assert.deepEqual(subheadings(row, 1), [])
  assert.deepEqual(
    subheadings(row, 2).map((h) => h.title),
    ['تفصيل'],
  )
  assert.equal(subheadings(row, contentsDepth(undefined)).length, 2)
})
test('deleted chapters keep their own checked text and footnotes after further saves and can be recovered', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'warraq-recovery-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const shelf = new Shelf(root)
  const { project, sections } = newProject()
  const chapter = newSection('الفصل الثاني')
  chapter.doc.content!.push({
    type: 'paragraph',
    content: [
      { type: 'text', text: 'عبارة محفوظة' },
      { type: 'footnote', attrs: { kind: 'comment', text: 'الحاشية يبقى أصلها' } },
    ],
  })
  project.chapters.push(summarize(chapter, 'chapter', ''))
  project.starts = [chapter.id]
  await shelf.save(project, [...sections, chapter])
  const after = await shelf.removeChapter(project.id, chapter.id)
  assert.equal(after.project.chapters.length, 1)
  assert.deepEqual(after.project.starts, [])
  await assert.rejects(() => shelf.removeChapter(project.id, sections[0].id))
  assert.ok(!(await shelf.bundle(project.id)).sections.some((c) => c.id === chapter.id))
  for (let i = 0; i < 4; i++) await shelf.save({ ...after.project, title: 'عنوان ' + i }, [])
  const records = await new Shelf(root).deleted(project.id)
  assert.equal(records.length, 1)
  assert.equal(records[0].title, 'الفصل الثاني')
  const recovered = await shelf.undelete(project.id, records[0].id)
  assert.equal(recovered.section.id, chapter.id)
  assert.match(JSON.stringify(recovered.section), /الحاشية يبقى أصلها/)
  assert.deepEqual(await shelf.deleted(project.id), [])
})
test('data bars are measured from zero and export their values as a native Word table', async () => {
  const base = {
    id: uid(),
    mode: 'bars',
    title: 'نتائج',
    label: 'البند',
    metric: 'العدد',
    rows: [
      { name: 'ألف', value: 2 },
      { name: 'باء', value: 4 },
    ],
  }
  const data = checkDataBlock(base)
  assert.deepEqual(
    bars(data).map((x) => x.fill),
    [50, 100],
  )
  assert.throws(() => checkDataBlock({ ...base, rows: [{ name: 'سالب', value: -1 }] }))
  assert.deepEqual(
    bars(checkDataBlock({ ...base, rows: [{ name: 'صفر', value: 0 }] })).map((x) => x.fill),
    [0],
  )
  const { project, sections } = newProject()
  sections[0].doc.content!.push({ type: 'dataBlock', attrs: data })
  const q = bukhariCitation({
    id: 'bukhari:10',
    number: '10',
    book: 'كتاب الإيمان',
    loc: 'ج ١ ص ١٢',
    text: 'نص اختباري',
  })
  sections[0].doc.content!.push({
    type: 'quoteBox',
    attrs: { ...q, id: uid(), align: 'start', scope: 'quote' },
  })
  const archive = unzipSync(await Packer.toBuffer(toWord(volumeWordBook(project, sections))))
  const doc = strFromU8(archive['word/document.xml'])
  assert.match(doc, /<w:tbl>/)
  assert.match(doc, /العدد/)
  assert.match(doc, /حديث رقم ١٠/)
  assert.match(doc, /open-hadith-data/)
})

test('hadith excerpts preserve a contiguous source slice and distinguish the omission notation', () => {
  const full = hadithCitation('muslim', {
    id: 'muslim:8',
    number: '8',
    book: 'كتاب الإيمان',
    loc: 'ج ١ ص ٣١',
    text: 'قبلُ، قطْعٌ لا يغيّر الكلمة، ثم بعدُ.',
  })
  const phrase = 'لا يغيّر الكلمة'
  const start = full.text.indexOf(phrase)
  const r = hadithExcerpt(full, start - 1, start + phrase.length)
  assert.ok(r)
  assert.equal(r.text, phrase)
  assert.deepEqual(r.origin, { kind: 'muslim', record: 'muslim:8', excerpt: { start, end: start + phrase.length, length: full.text.length } })
  assert.deepEqual(checkOrigin(r.origin), r.origin)
  assert.equal(displayedQuote(r.text, r.origin), '[…] ' + phrase + ' […]')
  assert.equal(excerptLabel(r.origin), 'مقتطف من الحديث')
  assert.equal(displayedQuote(full.text, full.origin), full.text)
  assert.match(r.locator, /رقم الطبعة ٨.*دار الطباعة العامرة/)
  assert.equal(hadithExcerpt(full, start + 1, start + phrase.length), undefined)
  assert.equal(hadithExcerpt(full, 0, 3), undefined, 'cannot split a diacritic')
  assert.equal(hadithExcerpt(full, -1, 8), undefined)
  assert.equal(hadithExcerpt(full, 0, full.text.length), undefined)
  assert.equal(hadithExcerpt(r, 0, 3), undefined)
  assert.throws(() => checkOrigin({ ...r.origin, record: 'bukhari:8' }))
  assert.throws(() => checkOrigin({ ...r.origin, excerpt: { start: 8, end: 5, length: 10 } }))
  assert.throws(() => checkOrigin({ ...r.origin, excerpt: { start: 0, end: 10, length: 10 } }))
  assert.match(hadithCitation('muslim', {
    id: 'muslim:u8', number: '', book: 'مقدمة', loc: 'ج ١ ص ٧', text: 'نص',
  }).locator, /بلا رقم/)
  assert.equal(credits([{ type: 'quoteBox', attrs: { origin: r.origin } }]).length, 1)
})
