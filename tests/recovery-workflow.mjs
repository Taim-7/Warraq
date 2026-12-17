import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Shelf } from '../src/disk.ts'
import { newProject, newSection, summarize } from '../src/project.ts'
import { launch, stop } from './launch.mjs'

const profile = await mkdtemp(join(tmpdir(), 'warraq-recovery-'))
let app
try {
  const shelf = new Shelf(join(profile, 'manuscripts-v2'))
  const { project, sections } = newProject({ title: 'كتاب محفوظ' })
  const second = newSection('فصل آخر')
  project.chapters.push(summarize(second, 'chapter', ''))
  sections.push(second)
  await shelf.save(project, sections)
  const latest = structuredClone(sections)
  for (const s of latest) s.doc.content.push({ type: 'paragraph', content: [{ type:'text', text:'تعديل أحدث' }] })
  await shelf.save(project, latest)
  await shelf.remember(project.id)
  const dir = join(shelf.root, 'books', project.id)
  const manifest = join(dir, 'manifest.json')
  const original = await readFile(manifest, 'utf8')
  await writeFile(join(dir, 'chunks', JSON.parse(original).refs[second.id] + '.json'), '{}')
  const live = await launch(profile)
  app = live.app
  const page = live.page
  await page.locator('#welcome .storage-info').waitFor()
  await page.locator('#welcome [data-action=library]').click()
  await page.locator('[data-recover-book]').click()
  await page.locator('dialog [data-action=library]').click()
  assert.equal((await shelf.list()).length, 1, 'back does not make a copy')
  await page.locator('[data-recover-book]').click()
  await page.locator('dialog button[type=submit]').click()
  await page.locator('#title').filter({ hasText:'نسخة مستعادة' }).waitFor()
  assert.equal(await readFile(manifest, 'utf8'), original)
  const copy = (await shelf.list()).find(b => b.id !== project.id)
  assert.ok(copy)
  assert.doesNotMatch(JSON.stringify(await shelf.chapter(copy.id, second.id)), /تعديل أحدث/)
  assert.deepEqual(live.errors, [])
  console.log('✓ Corrupt inactive chapter surfaced at startup. Cancel did not copy; confirmation restored a separate complete generation.')
} finally {
  await stop(app).catch(()=>{})
  await rm(profile,{recursive:true,force:true})
}
