import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { strFromU8, unzipSync } from 'fflate'
import { exactArabic, exactEndnote, fidelityFixture } from './word-fidelity-fixture.mjs'
import { launch, stop } from './launch.mjs'

const path = await mkdtemp(join(tmpdir(),'warraq-word-fidelity-'))
const input = join(path,'طبعة عربية.docx'), output = join(path,'Review.docx')
const source = Buffer.from(fidelityFixture())
await writeFile(input,source)
let app
try {
  const result = await launch(join(path,'profile')); app = result.app
  const p = result.page, loc = s => p.locator(s)
  await p.setViewportSize({width:760,height:550})
  await app.evaluate(({dialog},{input,output}) => {
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[input]})
    dialog.showSaveDialog = async () => ({canceled:false,filePath:output})
  },{input,output})
  await loc('#welcome').waitFor()
  await loc('#welcome [data-action=import-document]').click()
  await loc('.document-import-report[open]').waitFor({timeout:55_000})
  assert.match(await loc('.document-import-report').innerText(),/تحوّلت حواشي النهاية النصية/)
  await loc('dialog button[data-action=close]').last().click()
  const mixed = loc('#editor p').filter({hasText:exactArabic})
  assert.equal(await mixed.getAttribute('dir'),'rtl')
  assert.match(await mixed.locator('strong').innerText(),new RegExp(exactArabic))
  assert.equal(await mixed.locator('strong').filter({hasText:'English'}).count(),0)
  assert.equal(await loc('#editor p[dir=ltr] u').innerText(),'نص مخالف')
  assert.equal(await mixed.locator('.call').count(),1)
  assert.deepEqual(await readFile(input),source)
  await loc('[data-action=export]:visible').first().click()
  await loc('[data-action=word-book]:visible').first().click()
  await loc('#toast').filter({hasText:'حُفظت النسخة'}).waitFor()
  const docs=unzipSync(await readFile(output))
  assert.match(strFromU8(docs['word/footnotes.xml']),new RegExp(exactEndnote))
  assert.match(strFromU8(docs['word/document.xml']),/w:footnoteReference/)
  assert.deepEqual(result.errors,[])
  console.log('✓ Word mixed-script and inherited marks, anchored note conversion, narrow import report and editable DOCX re-export.')
} finally {
  await stop(app)
  await rm(path,{recursive:true,force:true})
}
