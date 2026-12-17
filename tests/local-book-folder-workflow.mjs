import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, stop } from './launch.mjs'

const temporary = await mkdtemp(join(tmpdir(), 'warraq-txt-folder-'))
const folder = join(temporary, 'exports')
await mkdir(folder)
const source = 'هذه عبارة مميزة لفهرسة المجلد.'
await writeFile(join(folder, 'كتاب ألف.txt'), source)
await writeFile(join(folder, 'كتاب باء.TXT'), Buffer.concat([Buffer.from([255,254]),Buffer.from('نص مختلف في كتاب ثان.','utf16le')]))
await writeFile(join(folder, 'معطوب.txt'), Buffer.from([0xff]))
await writeFile(join(folder, 'غير مدعوم.html'), '<p>نص لا يدخل</p>')
await writeFile(join(folder, 'كبير.txt'), Buffer.alloc(4 * 1024 * 1024 + 1, 97))
await mkdir(join(folder, 'child'))
await writeFile(join(folder,'child','تداخل.txt'), 'نص خارج الفهرس')
if (process.platform !== 'win32') await symlink(join(folder,'كتاب ألف.txt'),join(folder,'رابط.txt'))
let app
try {
  const run = await launch(join(temporary,'profile'))
  app = run.app
  const p = run.page
  await p.setViewportSize({width:760,height:550})
  const loc = s => p.locator(s)
  const act = a => loc(`button[data-action="${a}"]:visible`).first().click()
  const submit = () => loc('dialog button[type=submit]:visible').click()
  await app.evaluate(({ dialog }, directory) => {
    dialog.showOpenDialog = async (_win, options) => {
      if (!options.properties.includes('openDirectory')) throw new Error('Expected a folder picker')
      return { canceled:false, filePaths:[directory] }
    }
  }, folder)
  await loc('#welcome').waitFor()
  await act('new')
  await loc('dialog [name=title]').fill('اختبار فهرسة المجلد')
  await submit()
  await loc('#title').filter({hasText:'اختبار فهرسة المجلد'}).waitFor()
  await loc('#tab-insert').click()
  await act('sources')
  await loc('[data-source-tab=local]').click()
  const openFolder = async () => {
    await act('import-book-folder')
    await submit()
    await loc('[data-folder-report]').waitFor()
  }
  await openFolder()
  assert.deepEqual(await loc('[data-folder-result=added] li').allTextContents(), ['كتاب ألف','كتاب باء'])
  assert.deepEqual(await loc('[data-folder-result=invalid] li').allTextContents(), ['معطوب.txt'])
  assert.deepEqual(await loc('[data-folder-result=limited] li').allTextContents(), ['كبير.txt'])
  await submit()
  await loc('#source-results .source-hit').first().waitFor()
  await openFolder()
  assert.equal(await loc('[data-folder-result=added] li').count(),0)
  assert.equal(await loc('[data-folder-result=duplicates] li').count(),2)
  await submit()
  await loc('dialog [name=source-query]').fill('عبارة مميزة')
  await loc('#source-results .source-hit').filter({hasText:'كتاب ألف'}).click()
  assert.equal(await loc('#hadith-text').inputValue(),source)
  await loc('#insert-full').click()
  const quote = loc('#editor [data-warraq-source-quote]')
  await quote.waitFor()
  const data = JSON.parse(await quote.getAttribute('data-warraq-source-quote'))
  assert.equal(data.text,source)
  assert.equal(data.origin.title,'كتاب ألف')
  assert.equal(data.origin.author,'المؤلف غير معروف')
  assert.equal(data.origin.locator,'')
  assert.equal(await readFile(join(folder,'كتاب ألف.txt'),'utf8'), source)
  assert.deepEqual(run.errors, [])
  console.log('✓ Offline folder index filters, deduplicates, reports error/limit, searches and inserts exact Arabic text.')
} finally {
  await stop(app)
  await rm(temporary,{recursive:true,force:true})
}
