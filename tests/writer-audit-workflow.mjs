import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { Document, Packer, Paragraph, HeadingLevel, TextRun, FootnoteReferenceRun } from 'docx'
import { launch, stop } from './launch.mjs'

// Writer-first import review, independent of Warraq's own DOCX and PDF
// exports. The publisher's PDF and optional raster copy are never bundled or
// downloaded automatically; set explicit local paths for the longer review.
const publicPdf=process.env.WARRAQ_PUBLIC_PDF && resolve(process.env.WARRAQ_PUBLIC_PDF)
const rasterPdf=process.env.WARRAQ_RASTER_PDF && resolve(process.env.WARRAQ_RASTER_PDF)
const screenshots=process.env.WARRAQ_SCREENSHOTS && resolve(process.env.WARRAQ_SCREENSHOTS)
const root=await mkdtemp(join(tmpdir(),'warraq-author-review-'))
const texts={
  title:'دفتر تحقيق المخطوط',
  first:'المقدمة وعمل المحقق',
  second:'ضبط ألفاظ النسخة',
  h2:'مقابلة نسختين',
  note:'رقم الورقة في هذا المثال اختياري، وليس من النص الأصلي.',
  sentence:'يُراجِع المحقّق اختلافَ النُّسَخ قبل إثبات النص.',
  place:'البصرة',
}
const input=join(root,texts.title+'.docx')
const pdf=join(root,'الحنين إلى الأوطان.pdf')
const ar=text=>new TextRun({text,rightToLeft:true,boldComplexScript:false})
const title=text=>new Paragraph({heading:HeadingLevel.HEADING_1,bidirectional:true,children:[ar(text)]})
const note = new Paragraph({bidirectional:true,children:[ar(texts.note)]})
const word = await Packer.toBuffer(new Document({title:texts.title,footnotes:{1:{children:[note]}},sections:[{children:[
  title(texts.first),new Paragraph({bidirectional:true,children:[ar('قرأت شاهِد النسخة القديمة ونسخت سطرًا واحدًا.'),new FootnoteReferenceRun(1)]}),
  title(texts.second),new Paragraph({heading:HeadingLevel.HEADING_2,bidirectional:true,children:[ar(texts.h2)]}),
  new Paragraph({bidirectional:true,children:[ar(texts.sentence)]}),
  new Paragraph({bidirectional:false,children:[new TextRun('Archive MS 138, folio 7r'),ar(' · '+texts.place)]}),
]}]}))
await writeFile(input,word)
const sha=async f=>createHash('sha256').update(await readFile(f)).digest('hex')
let app,p
try {
  const run=await launch(join(root,'profile')); app=run.app; p=run.page
  const loc=s=>p.locator(s), act=(name,scope='')=>loc(scope+' button[data-action="'+name+'"]:visible').first().click()
  await p.setViewportSize({width:760,height:550})
  p.setDefaultTimeout(9000)
  const editor=loc('#editor .ProseMirror')
  const choose = path=>app.evaluate(({dialog},path)=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]})
  },path)
  const snap= name => screenshots ? p.screenshot({path:join(screenshots,name+'.png'),animations:'disabled'}) : undefined
  await loc('#welcome').waitFor()
  await snap('review-welcome-760')
  await choose(input)
  await act('import-document','#welcome')
  const report=loc('dialog.document-import-report[open]')
  await report.getByText(texts.title,{exact:true}).waitFor({timeout:30_000})
  await report.locator('.dialog-actions button').click()
  assert.equal(await editor.locator('h1').innerText(),texts.first)
  assert.match(await loc('#sheet-notes').innerText(),/رقم الورقة/u)
  assert.equal(await editor.locator('p').first().evaluate(el=>getComputedStyle(el).direction),'rtl')
  await p.keyboard.press('Control+f')
  const find=loc('#panel [name=find]')
  await find.fill('اختلاف النسخ')
  await loc('#find-results button').first().click()
  await editor.locator('h1').filter({hasText:texts.second}).waitFor()
  assert.equal(await p.evaluate(()=>getSelection().toString()),'اختلافَ النُّسَخ')
  assert.equal(await editor.locator('p').last().getAttribute('dir'),'ltr')
  assert.equal(await editor.locator('p').last().innerText(),'Archive MS 138, folio 7r · '+texts.place)
  assert.equal(await loc('#panel .chapter-list').count(),0,'Find replaces outline')
  await p.keyboard.press('Control+f')
  assert.ok(await find.evaluate(el=>document.activeElement===el))
  await p.keyboard.press('Escape')
  await find.waitFor({state:'hidden'})
  assert.equal(await editor.evaluate(el=>document.activeElement===el),true)
  assert.equal(await p.evaluate(()=>getSelection().toString()),'اختلافَ النُّسَخ')
  await loc('#panel').getByText(texts.h2,{exact:true}).waitFor()
  assert.deepEqual(await readFile(input),word)
  console.log('✓ Fresh Word draft keeps both chapter headings, a native editable Arabic note, mixed direction, exact diacritics and the original file; Find returns the selected prose to keyboard focus.')
  if (publicPdf) {
    const actualSha=await sha(publicPdf)
    assert.equal(actualSha,'7d85e98838708abaef71a9211756888d231f84c904df1394be8737d9d7d88578',
      'this scenario checks a specific publisher PDF; another revision needs fresh visual validation')
    await copyFile(publicPdf,pdf)
    await choose(pdf)
    await loc('#tab-file').click()
    await act('import-document','#ribbon-file')
    await report.getByText('الحنين إلى الأوطان',{exact:true}).waitFor({timeout:50_000})
    assert.match(await report.innerText(),/صفحات الملف الأصلي: 26/u)
    await report.locator('.pdf-review summary').click()
    const markWarning=report.locator('[data-pdf-review-page="5"][data-pdf-review-issues~="pdf-arabic-marks-check"]')
    await markWarning.filter({hasText:'راجع التشكيل'}).waitFor()
    const reviewCount=await report.locator('[data-pdf-review-issues~="pdf-arabic-marks-check"]').count()
    await snap('public-pdf-import-review-fixed')
    await markWarning.click()
    await editor.locator('h2').getByText('5',{exact:true}).waitFor()
    await p.waitForFunction(()=>getSelection()?.anchorNode?.parentElement?.closest('h2')?.textContent==='5')
    const {book}=await p.evaluate(async()=>await window.warraq.startup())
    const blocks=book.section.doc.content.map(row=>({kind:row.type,text:row.content?.map(r=>r.text||'').join('')||''}))
    const n5=blocks.findIndex(row=>row.kind==='heading'&&row.text==='5')
    const n6=blocks.findIndex(row=>row.kind==='heading'&&row.text==='6')
    const extracted=blocks.slice(n5,n6).map(r=>r.text)
    assert.ok(extracted.some(text=>text.includes('لكل شيء من العلم')&&text.includes('\uFC60')))
    assert.ok(extracted.some(text=>text.includes('بعثه عليه')))
    assert.ok(book.project.chapters.every(c=>c.notes===0),'PDF footnotes are not falsely promoted to native links')
    assert.equal(await sha(pdf),actualSha)
    assert.equal(await sha(publicPdf),actualSha)
    console.log('✓ Publisher PDF: 26 sheets; page 5 jumps to exact imported section. ' + reviewCount +
      ' page(s) have Arabic-mark review flags. Ambiguous marks remain exact; PDF note text remains plaintext; the original is byte-identical.')
  }
  if (rasterPdf) {
    const previous=await p.evaluate(async()=>{
      const book=(await window.warraq.startup()).book
      return {book: book.project.id,count:(await window.warraq.shelf()).length}
    })
    const before=await sha(rasterPdf)
    await choose(rasterPdf)
    await loc('#tab-file').click()
    await act('import-document','#ribbon-file')
    await loc('dialog[open] p').filter({hasText:'تحتاج صفحات PDF المصوّرة إلى OCR'}).waitFor({timeout:30_000})
    assert.deepEqual(await p.evaluate(async()=>{
      const book=(await window.warraq.startup()).book
      return {book: book.project.id,count:(await window.warraq.shelf()).length}
    }),previous)
    assert.equal(await sha(rasterPdf),before)
    await snap('arabic-raster-ocr-message')
    console.log('✓ Raster-only Arabic leaves prompt for OCR and do not create a blank manuscript or modify the previous book.')
  }
  assert.deepEqual(run.errors,[])
} finally {
  await stop(app)
  await rm(root,{recursive:true,force:true})
}
