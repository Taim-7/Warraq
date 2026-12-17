import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Packer } from 'docx'
import { strFromU8, unzipSync } from 'fflate'
import { demoBook, uid } from '../src/book.ts'
import { Shelf, rasterAsset } from '../src/disk.ts'
import {
  checkBox,
  checkPicture,
  checkProject,
  checkSection,
  newProject,
  newSection,
  palettes,
  readProjectBackup,
  summarize,
  suggestVolumes,
  volumeWordBook,
  volumes,
} from '../src/project.ts'
import { toWord } from '../src/word.ts'

const verse = () => ({
  id: uid(),
  scope: 'ayah',
  text: 'وَقُلْ رَبِّ زِدْنِي عِلْمًا',
  source: 'طه',
  locator: '١١٤',
  align: 'center',
})
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+WkFYAAAAASUVORK5CYII='
const image = () => rasterAsset(Buffer.from(png, 'base64'), 'image/png', 1, 1)
const text = (s: string) => ({ type: 'paragraph', content: [{ type: 'text', text: s }] })
async function local(t: { after: (f: () => Promise<void>) => void }) {
  const root = await mkdtemp(join(tmpdir(), 'warraq-shelf-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return new Shelf(root)
}

test('Quran insertion requires pasted text, provenance and alignment; imported nodes are constrained', () => {
  const b = verse()
  assert.equal(checkBox(b).text, b.text)
  assert.throws(() => checkBox({ ...b, text: '' }))
  assert.throws(() => checkBox({ ...b, locator: '' }))
  assert.equal(checkBox({ ...b, scope: 'surah', locator: '' }).scope, 'surah')
  assert.throws(() => checkBox({ ...b, align: 'left; background: url(http://unsafe)' }))
  assert.throws(() =>
    checkPicture({
      id: uid(),
      image: { id: '../bad', width: 10, height: 10 },
      width: 70,
      align: 'center',
      alt: '',
      caption: '',
    }),
  )
  const s = newSection('الأول')
  assert.throws(() =>
    checkSection({ ...s, doc: { type: 'doc', content: [{ type: 'image', attrs: { src: 'file:///x' } }] } }),
  )
  assert.throws(() =>
    checkSection({ ...s, doc: { type: 'doc', content: [{ type: 'text', text: 'invalid in root' }] } }),
  )
})

test('volume suggestions form ordered whole-chapter boundaries and never mutate the book', () => {
  const seed = newProject()
  for (const k of [10, 1500, 190, 400, 10]) {
    const chapter = newSection(String(k))
    seed.project.chapters.push({ ...summarize(chapter, 'chapter', ''), words: k })
  }
  const p = seed.project
  const snapshot = structuredClone(p)
  const got = suggestVolumes(p.chapters, 3)
  assert.equal(volumes({ ...p, starts: got }).length, 3)
  assert.equal(new Set(got).size, 2)
  assert.deepEqual(p, snapshot)
  assert.deepEqual(
    volumes({ ...p, starts: got }).flatMap((g) => g.chapters),
    p.chapters,
  )
  assert.equal(suggestVolumes(p.chapters, 100).length, 5)
  assert.throws(() => checkProject({ ...p, starts: [p.chapters[0].id] }))
})

test('one-chapter commit does not rewrite inactive chapters; a corrupt manifest can recover a separate copy', async (t) => {
  const s = await local(t)
  const { project, sections } = newProject({ title: 'كتاب الاختبار' })
  const second = newSection('فصل ثانٍ')
  sections.push(second)
  project.chapters.push(summarize(second, 'chapter', ''))
  await s.save(project, sections)
  const dir = join(s.root, 'books', project.id)
  const manifest = join(dir, 'manifest.json')
  const previous = JSON.parse(await readFile(manifest, 'utf8'))
  const edit = structuredClone(sections[0])
  edit.doc.content!.push(text('تعديل جديد'))
  await s.save(project, [edit])
  const next = JSON.parse(await readFile(manifest, 'utf8'))
  assert.notEqual(previous.refs[edit.id], next.refs[edit.id])
  assert.equal(previous.refs[second.id], next.refs[second.id])
  assert.deepEqual(await s.chapter(project.id, second.id), checkSection(second))
  assert.match(JSON.stringify((await s.open(project.id)).section), /تعديل جديد/)
  await writeFile(manifest, '{unterminated')
  await assert.rejects(s.open(project.id))
  const recovered = await s.recoveryCopy(project.id, 'Recovered copy')
  assert.notEqual(recovered.project.id, project.id)
  assert.doesNotMatch(JSON.stringify(recovered.section), /تعديل جديد/)
  await assert.rejects(s.save(project, [edit]))
  assert.equal(await readFile(manifest, 'utf8'), '{unterminated')
  assert.match(await readFile(join(dir, 'chunks', next.refs[edit.id] + '.json'), 'utf8'), /تعديل جديد/)
})

test('inactive chunk corruption blocks opening and saving; one complete prior generation is copied intact', async (t) => {
  const s = await local(t)
  const { project, sections } = newProject({ title: 'Generation test' })
  const second = newSection('Second')
  sections.push(second)
  project.chapters.push(summarize(second, 'chapter', ''))
  await s.save(project, sections)
  const dir = join(s.root, 'books', project.id)
  const manifest = join(dir, 'manifest.json')
  const original = JSON.parse(await readFile(manifest, 'utf8'))
  const edits = structuredClone(sections)
  edits[0].doc.content!.push(text('good new text'))
  edits[1].doc.content!.push(text('lost new text'))
  await s.save(project, edits)
  const latestJson = await readFile(manifest, 'utf8')
  const latest = JSON.parse(latestJson)
  await writeFile(join(dir, 'chunks', latest.refs[second.id]+'.json'), '{}')
  await assert.rejects(s.open(project.id), /saved revision/)
  await assert.rejects(s.save(project, [edits[0]]), /saved revision/)
  const recovered = await s.recoveryCopy(project.id, 'Recovered copy')
  assert.notEqual(recovered.project.id, project.id)
  assert.deepEqual(recovered.section, checkSection(sections[0]))
  assert.deepEqual(await s.chapter(recovered.project.id, second.id), checkSection(second))
  assert.equal(await readFile(manifest, 'utf8'), latestJson)
  assert.match(await readFile(join(dir, 'chunks', latest.refs[edits[0].id]+'.json'), 'utf8'), /good new text/)
  await writeFile(join(dir, 'chunks', original.refs[second.id]+'.json'), '{}')
  await assert.rejects(s.recoveryCopy(project.id, 'Invalid copy'), /saved revision/)
  assert.equal((await s.list()).length, 2)
  await s.moveBook(project.id)
  await assert.rejects(s.save(project, edits), /in Trash/)
  assert.equal((await s.trashList())[0].id, project.id)
})

test('backups embed local assets once, preserve accessibility metadata and restore as an independent book', async (t) => {
  const s = await local(t)
  const seed = newProject({ title: 'غلاف مصوَّر' })
  const i = image(),
    ref = { id: i.id, width: 1, height: 1 }
  const raster = { id: uid(), image: ref, caption: 'رسم', alt: 'هيئة واضحة', width: 70, align: 'start' }
  await s.putAsset(i)
  seed.project.cover = { template: 'study', color: palettes[1].color, image: ref }
  seed.sections[0].doc.content!.push({ type: 'quoteBox', attrs: verse() }, { type: 'picture', attrs: raster })
  await s.save(seed.project, seed.sections)
  const output = join(s.root, 'نسخة مشروع.warraq.json')
  await s.writeBackup(output, seed.project.id)
  const bundle = readProjectBackup(await readFile(output, 'utf8'))
  assert.equal(bundle.images.length, 1)
  assert.equal(bundle.images[0].id, i.id)
  const copy = await s.restore(bundle)
  assert.notEqual(copy.id, seed.project.id)
  assert.deepEqual((await s.open(copy.id)).section, checkSection(seed.sections[0]))
  assert.equal((await s.list()).length, 2)
  assert.throws(() => readProjectBackup(JSON.stringify({ ...bundle, images: [] })))
})

test('v1 migration splits at chapter boundaries and keeps translations out of current content', async (t) => {
  const s = await local(t)
  const old = demoBook()
  old.translations.opening = { text: 'archived private draft', approved: false, original: 'source' }
  const b = readProjectBackup(JSON.stringify(old))
  assert.equal(b.sections.length, 3)
  assert.equal(b.priorTranslations!.opening.text, 'archived private draft')
  const p = await s.restore(b)
  const output = await s.bundle(p.id)
  assert.equal(output.priorTranslations!.opening.text, 'archived private draft')
  assert.doesNotMatch(JSON.stringify(await s.content(p.id)), /archived private draft/)
})

test('Word edition preserves Quran text/provenance, illustrations, alt text and generated volume label', async () => {
  const { project, sections } = newProject({ title: 'نسخة للقراءة' })
  const second = newSection('الثاني')
  project.chapters.push(summarize(second, 'chapter', ''))
  project.starts = [second.id]
  const i = image()
  const ref = { id: i.id, width: i.width, height: i.height }
  second.doc.content!.push(
    { type: 'quoteBox', attrs: verse() },
    {
      type: 'picture',
      attrs: {
        id: uid(),
        image: ref,
        caption: 'تعليق مصوَّر',
        alt: 'وصف الصورة',
        width: 70,
        align: 'center',
      },
    },
  )
  const book = volumeWordBook(project, [second], 2)
  const entries = unzipSync(
    await Packer.toBuffer(toWord(book, { cover: project.cover, images: [i], volume: book.volume })),
  )
  const doc = strFromU8(entries['word/document.xml'])
  assert.match(doc, /المجلد ٢/)
  assert.match(doc, /وَقُلْ رَبِّ زِدْنِي عِلْمًا/)
  assert.match(doc, /سورة طه، ١١٤/)
  assert.match(doc, /وصف الصورة/)
  assert.match(doc, /تعليق مصوَّر/)
  assert.ok(Object.keys(entries).some((k) => /^word\/media\/.*\.png$/.test(k)))
  assert.doesNotMatch(strFromU8(entries['word/_rels/document.xml.rels']), /TargetMode="External"/)
})
