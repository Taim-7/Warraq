import test from 'node:test'
import assert from 'node:assert/strict'
import { win32 } from 'node:path'
import { unzipSync,zipSync,strFromU8,strToU8 } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pdfAssetDirectory } from '../desktop/import-pdf.ts'
import { docxFixture, sampleNaskh, sampleEnglish, sampleSecond, sampleNote, xmlFixture, numberedWordFixture } from './document-fixture.mjs'
import { importWord, importPdfDraft } from '../src/document-import.ts'
import { publicationBlocks } from "../src/divisions.ts"

test('Word import creates normal chapter trees, Arabic direction, English direction, editable marks and native notes', () => {
  const {bundle} = importWord(Buffer.from(docxFixture()),'كتابي')
  assert.equal(bundle.project.title,'كتابي')
  assert.deepEqual(bundle.project.chapters.map(c => c.title),['الفصل الأول',sampleSecond])
  const nodes = bundle.sections[0].doc.content
  assert.equal(nodes[1].attrs.dir,'rtl')
  assert.equal(nodes[1].content[0].text,sampleNaskh)
  assert.deepEqual(nodes[1].content[0].marks,[{type:'bold'},{type:'italic'}])
  assert.equal(nodes[1].content[1].type,'footnote')
  assert.equal(nodes[1].content[1].attrs.text,sampleNote)
  assert.equal(nodes[2].attrs.level,2)
  assert.equal(nodes[2].attrs.dir,'ltr')
  assert.equal(nodes[2].content[0].text,sampleEnglish)
  assert.equal(nodes[3].content[0].text,'Authors & editions accepted prose')
})
test('Invalid or macro-format files, unsupported XML document types and malformed archives are rejected', () => {
  assert.throws(() => importWord(Buffer.from('not an archive'),'bad'))
  const wrapped = docxFixture(xmlFixture(''), '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/></Types>')
  assert.throws(() => importWord(Buffer.from(wrapped),'macro'))
  const xml = xmlFixture('<w:p><w:r><w:t>paragraph</w:t></w:r></w:p>').replace('?><w:document','?><!DOCTYPE document><w:document')
  assert.throws(() => importWord(Buffer.from(docxFixture(xml)),'DTD'))
})
test('PDF.js accepts the Warraq CMap and font roots with Windows drive and directory syntax', async () => {
  const runtime = win32.join('D:\\Warraq preview', 'pdf-import')
  const data = new Uint8Array(0)
  const cmaps = win32.join(runtime, 'cmaps')
  const fonts = win32.join(runtime, 'standard_fonts')
  // The previous code produced this invalid argument on Windows before reading any PDF.
  assert.throws(() => getDocument({ data, cMapUrl: cmaps + win32.sep }), /must include trailing slash/)
  const task = getDocument({ data, cMapUrl: pdfAssetDirectory(cmaps),
    standardFontDataUrl: pdfAssetDirectory(fonts), useWorkerFetch: false })
  try {
    // Reaching document parsing proves both directory arguments passed PDF.js validation.
    await assert.rejects(task.promise, /PDF file is empty/)
  } finally { await task.destroy() }
})

test('PDF reflow becomes editable draft with original page cues, not claimed scan OCR', () => {
  const build = importPdfDraft([{number:1,lines:[{text:sampleNaskh,dir:'rtl'}]},{number:2,lines:[]}],'A test')
  assert.equal(build.pages,2)
  assert.ok(build.warnings.includes('pdf-empty-pages'))
  assert.equal(build.bundle.sections[0].doc.content[1].attrs.dir,'rtl')
  assert.throws(() => importPdfDraft([{number:1,lines:[]}],'A scan'),/OCR/)
})
test('RTL PDF visual runs reflow while preserving an inline numeric token', async () => {
  const { PdfLineCollector } = await import('../src/pdf-lines.ts')
  const line = new PdfLineCollector()
  const parts = [
    ['.',144,443],['هنا تعديل',148,443],[' ',197,443],['[',204,449],['١',207,449], [']',210,449],[' ',213,449],['.',215,443],
    ['',219,443,true],['قبل التوثيق نقرأ النص بعناية',219,443],
  ]
  for (const [str,x,y,hasEOL] of parts) line.push({str,dir:'rtl',height:16,width:10,transform:[16,0,0,16,x,y],hasEOL:!!hasEOL})
  line.finish()
  assert.deepEqual(line.lines.map(({text,dir}) => ({text,dir})),[{dir:'rtl',text:'قبل التوثيق نقرأ النص بعناية. [١] هنا تعديل.'}])
})
test('RTL PDF reflow restores only positioned mirrored numeric note brackets', async () => {
  const { PdfLineCollector } = await import('../src/pdf-lines.ts')
  const push = (line, str, x, y, height, dir = 'rtl') => {
    line.push({str,dir,height,width:10,transform:[height,0,0,height,x,y],hasEOL:false})
  }
  const imported = (runs, raised = true) => {
    const line = new PdfLineCollector()
    push(line, '.', 144, 443, 16)
    push(line, 'هنا تعديل', 148, 443, 16)
    push(line, ' ', 197, 443, 16)
    runs.forEach((s,i)=>push(line,s,204 + 3 * i,raised ? 449 : 443,raised ? 10 : 16,'ltr'))
    push(line, ' ', 217, 443, 16)
    push(line, '.', 219, 443, 16)
    push(line, 'قبل التوثيق نقرأ النص بعناية', 223, 443, 16)
    line.finish()
    return line.lines.map(({text,dir}) => ({text,dir}))
  }
  for (const [runs, numerals] of [[ [']','12','['], '12' ], [ [']١٢','['], '١٢' ], [ [']۱۲['], '۱۲' ]])
    assert.deepEqual(imported(runs), [{dir:'rtl', text:'قبل التوثيق نقرأ النص بعناية. [' + numerals + '] هنا تعديل.'}])
  assert.deepEqual(imported(['[','١٢',']']), [{dir:'rtl',text:'قبل التوثيق نقرأ النص بعناية. [١٢] هنا تعديل.'}])
  assert.deepEqual(imported([']','١٢','['], false), [{dir:'rtl',text:'قبل التوثيق نقرأ النص بعناية. ]١٢[ هنا تعديل.'}])
  assert.deepEqual(imported([']٤']), [{dir:'rtl',text:'قبل التوثيق نقرأ النص بعناية. ]٤ هنا تعديل.'}])
  assert.deepEqual(imported([']','١','.','٢','[']), [{dir:'rtl',text:'قبل التوثيق نقرأ النص بعناية. ]١.٢[ هنا تعديل.'}])
  const ltr = new PdfLineCollector()
  push(ltr,'Keep ',140,443,16,'ltr')
  push(ltr,']12[',187,449,10,'ltr')
  push(ltr,' literal.',211,443,16,'ltr')
  ltr.finish()
  assert.deepEqual(ltr.lines.map(({text,dir}) => ({text,dir})),[{dir:'ltr',text:'Keep ]12[ literal.'}])
})

test('Word page breaks preserve the surrounding text, with native breaks where the current schema supports them', () => {
  const xml = xmlFixture('<w:p><w:r><w:t>First page</w:t><w:br w:type="page"/><w:t>Second page</w:t></w:r></w:p>')
  const result = importWord(Buffer.from(docxFixture(xml)),'Two pages')
  const nodes = result.bundle.sections[0].doc.content
  assert.equal(nodes[0].content[0].text,'First page')
  if (result.warnings.includes('page-breaks')) {
    assert.equal(nodes[0].content[1].type,'hardBreak')
    assert.equal(nodes[0].content[2].text,'Second page')
  } else {
    assert.equal(nodes[1].type,'pageBreak')
    assert.equal(nodes[2].content[0].text,'Second page')
  }
})

test('Word break-only opening paragraphs do not create a blank chapter and repeated breaks paginate once', () => {
  const content = xmlFixture(`
    <w:p><w:r><w:t xml:space="preserve"> </w:t><w:br w:type="page"/></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>الفصل الأول</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">   </w:t><w:br w:type="page"/><w:br w:type="page"/></w:r></w:p>
    <w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t>Then on a new page</w:t></w:r></w:p>
    <w:p><w:r><w:br w:type="page"/></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>الفصل الثاني</w:t></w:r></w:p>`)
  const {bundle} = importWord(Buffer.from(docxFixture(content)),'Manuscript')
  assert.deepEqual(bundle.project.chapters.map(x => x.title),['الفصل الأول','الفصل الثاني'])
  assert.deepEqual(publicationBlocks(bundle.sections[0].doc).map(({node,newPage}) => [node.type,newPage]), [['heading',false],['paragraph',true]])
  assert.deepEqual(publicationBlocks(bundle.sections[1].doc).map(({node,newPage}) => [node.type,newPage]), [['heading',false]])
})

test('Word import keeps exact diacritics and author spacing as literal text, not fabricated source provenance', () => {
  const quote = 'قَالَ: «هٰذَا  نَصٌّ» […].'
  const fixture = docxFixture(xmlFixture('<w:p><w:r><w:t>' + quote + '</w:t><w:footnoteReference w:id="1"/></w:r></w:p>'))
  const {bundle} = importWord(Buffer.from(fixture),'A quoted excerpt')
  const [text,note] = bundle.sections[0].doc.content[0].content
  assert.equal(text.text,quote)
  assert.equal(note.type,'footnote')
  assert.equal(note.attrs.text,sampleNote)
  assert.equal(note.attrs.origin,undefined)
})

test('Word page breaks inherited from paragraph styles can be overridden explicitly', () => {
  const source = xmlFixture(`
    <w:p><w:r><w:t>Before</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="PageText"/></w:pPr><w:r><w:t>New page</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="PageText"/><w:pageBreakBefore w:val="0"/></w:pPr><w:r><w:t>Same page</w:t></w:r></w:p>`)
  const {bundle} = importWord(Buffer.from(docxFixture(source)),'Tests')
  assert.deepEqual(publicationBlocks(bundle.sections[0].doc).map(r => r.newPage),[false,true,false])
})

test('Word keeps a discretionary hyphen and the non-breaking hyphen as distinct characters', () => {
  const result = importWord(Buffer.from(docxFixture(xmlFixture(
    '<w:p><w:r><w:t>Co</w:t><w:softHyphen/><w:t>author</w:t><w:noBreakHyphen/><w:t>editor</w:t></w:r></w:p>',
  ))), 'Hyphen test')
  assert.equal(result.bundle.sections[0].doc.content[0].content[0].text,'Co\u00adauthor\u2011editor')
})

test('weak, mixed-direction PDF columns are not reordered as if certain', async () => {
  const {orderPdfPage}=await import('../src/pdf-layout.ts')
  const lines=Array.from({length:8},(_,i)=>({
    text:i%2 ? 'An English line' : 'سطر عربي محفوظ',
    dir:i%2 ? 'ltr':'rtl',
    geometry:{left:i%2?30:340,right:i%2?235:552,height:14,baseline:500-Math.floor(i/2)*20},
  }))
  const result=orderPdfPage(lines,0,600,true)
  assert.equal(result.layout,'check')
  assert.deepEqual(result.lines,lines)
  const uncertain=orderPdfPage(lines,0,600,false,90)
  assert.equal(uncertain.layout,'check')
  assert.deepEqual(uncertain.lines,lines)
})

test('unmapped PDF characters are reported rather than replaced with guessed letters', () => {
  const draft=importPdfDraft([{number:1,lines:[{text:'قبل \uFFFD بعد \uE017',dir:'rtl'}]}],'Glyphs')
  assert.ok(draft.warnings.includes('pdf-glyph-check'))
  assert.equal(draft.bundle.sections[0].doc.content[1].content[0].text,'قبل \uFFFD بعد \uE017')
})

test('flag likely separated Arabic marks by physical PDF page without guessing their attachment', () => {
  const normal = 'هٰذا نصٌّ مُشكَّلٌ. سَلَامٌ عليكم. ﷽ ﷺ'
  const glyph = 'هذا حرف مشت\uFC60ت'
  const detached = 'هذا سطر بلا حذف، \u064Eثم الثاني.'
  const english = 'A combining accent: \u0301 and Café.'
  const lines = [normal, glyph, detached, english]
  const draft = importPdfDraft(lines.map((text,index)=>({number:index+1,lines:[{text,dir:index===3?'ltr':'rtl'}]})),'Marks')
  assert.deepEqual(draft.review?.map(({number,issues})=>({number,issues})),[
    {number:2,issues:['pdf-arabic-marks-check']},
    {number:3,issues:['pdf-arabic-marks-check']},
  ])
  assert.deepEqual(draft.bundle.sections[0].doc.content.filter(row=>row.type==='paragraph').map(row=>row.content[0].text),lines)
  assert.ok(draft.review.every(page=>page.chapter && page.heading))
})

test('ambiguous trailing decimal in RTL PDF text is reported but left intact', () => {
  const result=importPdfDraft([{number:1,lines:[{text:'هذا العدد .123',dir:'rtl'}]}],'Numbers')
  assert.ok(result.warnings.includes('pdf-bidi-check'))
  assert.equal(result.bundle.sections[0].doc.content[1].content[0].text,'هذا العدد .123')
})

test('column inference preserves a full-width band boundary and LTR column order', async () => {
  const {orderPdfPage}=await import('../src/pdf-layout.ts')
  const line=(text,left,right,baseline,height=14)=>({text,dir:'ltr',geometry:{left,right,baseline,height}})
  const a=[line('Start left column',28,196,540),line('Then left column',28,198,520)]
  const b=[line('Start right column',335,497,540),line('Then right column',335,500,520)]
  const title=line('A separate full-width heading',110,447,490,20)
  const c=[line('Return to left column',28,199,460),line('End the left column',28,197,440)]
  const d=[line('Return to right column',335,499,460),line('End the right column',335,501,440)]
  const note=line('Bottom note held after both columns',340,532,410,10)
  const input=[a[0],b[0],a[1],b[1],title,c[0],d[0],c[1],d[1],note]
  const got=orderPdfPage(input,0,600,true)
  assert.equal(got.layout,'columns')
  assert.deepEqual(got.lines.map(l=>l.text),[...a,...b,title,...c,...d,note].map(l=>l.text))
  assert.ok(got.lines[2].boundary && got.lines[4].boundary && got.lines[5].boundary)
})

test('Word retains positive first-line distances, along with inherited overrides and unchanged bidi prose',()=>{
  const body = xmlFixture(
    '<w:p><w:pPr><w:bidi/><w:ind w:firstLine="340"/></w:pPr><w:r><w:t>مسودة عربية بمسافة بادئة</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:bidi w:val="0"/><w:ind w:firstLine="720"/></w:pPr><w:r><w:t>English borrowed text.</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:ind w:hanging="340"/></w:pPr><w:r><w:t>تعليق دون مسافة بداية</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:pStyle w:val="IndentChild"/></w:pPr><w:r><w:t>فقرة بنمط موروث</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:pStyle w:val="IndentChild"/><w:ind w:firstLine="0"/></w:pPr><w:r><w:t>إلغاء المسافة الموروثة</w:t></w:r></w:p>')
  const parts=unzipSync(docxFixture(body))
  parts['word/styles.xml']=strToU8(strFromU8(parts['word/styles.xml']).replace('</w:styles>',
    '<w:style w:type="paragraph" w:styleId="IndentBase"><w:pPr><w:ind w:firstLine="460"/></w:pPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="IndentChild"><w:basedOn w:val="IndentBase"/></w:style></w:styles>'))
  const {bundle}=importWord(Buffer.from(zipSync(parts)),'اختبار المسافة')
  const paragraphs=bundle.sections[0].doc.content.filter(node=>node.type==='paragraph')
  assert.deepEqual(paragraphs.map(node=>node.attrs),[
    {dir:'rtl',firstLine:true,firstLineDistance:340},
    {dir:'ltr',firstLine:true,firstLineDistance:720},
    {dir:'rtl'},
    {dir:'rtl',firstLine:true,firstLineDistance:460},
    {dir:'rtl'},
  ])
  assert.deepEqual(paragraphs.map(node=>node.content[0].text),[
    'مسودة عربية بمسافة بادئة','English borrowed text.','تعليق دون مسافة بداية','فقرة بنمط موروث','إلغاء المسافة الموروثة',
  ])
})


test('Word keeps supported list labels, independent starts and nested restart across a chapter boundary', () => {
  const {bundle,warnings}=importWord(Buffer.from(numberedWordFixture()),'Evidence')
  const paragraphs=bundle.sections.flatMap(s=>s.doc.content.filter(n=>n.type==='paragraph'))
  const texts=paragraphs.map(n=>n.content.map(c=>c.text).join(''))
  assert.deepEqual(texts,['1. الدليل الأول','1.a) The first detail','1.b) The second detail','2. الدليل الثاني',
    '2.a) Restart child','2.b) Inherited list paragraph','7. Restarted item','• Literal bullet',
    'Unknown format remains as prose','Plain even after numbering'])
  assert.equal(paragraphs[0].attrs.dir,'rtl')
  assert.equal(paragraphs[1].attrs.dir,'ltr')
  assert.ok(warnings.includes('list-labels-as-text'))
  assert.ok(warnings.includes('list-format'))
})

test('PDF reflow does not glue numbered Arabic and translator note rows to preceding body prose', () => {
  const body='تتضمن هذه العبارة المتصلة أكثر من ثلاثين حرفًا ولا تنتهي بعلامة ترقيم'
  const note='[١] مصدر الحاشية مستقل هنا.'
  const translator='[T2] ملاحظة مترجم مستقلة بعد المتن.'
  const line=(text,baseline)=>({text,dir:'rtl',geometry:{left:70,right:420,baseline,height:14}})
  for (const marker of [note,translator]) {
    const {bundle}=importPdfDraft([{number:1,lines:[line(body,340),line(marker,320)]}],'مراجعة')
    assert.deepEqual(bundle.sections[0].doc.content.slice(1).map(n=>n.content[0].text),[body,marker])
  }
})


test('native Word note references preserve both kinds of hyphen and paragraph boundaries', () => {
  const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const main=xmlFixture('<w:p><w:r><w:t>المصدر المباشر.</w:t><w:footnoteReference w:id="1"/></w:r></w:p>')
  const footnotes=`<w:footnotes xmlns:w="${ns}"><w:footnote w:id="1"><w:p><w:r><w:footnoteRef/><w:t>al</w:t><w:noBreakHyphen/><w:t>Bukhārī.</w:t></w:r></w:p><w:p><w:r><w:t>Dis</w:t><w:softHyphen/><w:t>cretionary break.</w:t></w:r></w:p></w:footnote></w:footnotes>`
  const {bundle}=importWord(Buffer.from(docxFixture(main,undefined,{'word/footnotes.xml':footnotes})),'Evidence')
  const note=bundle.sections[0].doc.content[0].content.find(item=>item.type==='footnote')
  assert.equal(note.attrs.text,'al\u2011Bukhārī.\nDis\u00adcretionary break.')
})

test('Word reimports new typed-note style IDs and takes only consistent observed custom headings', () => {
  const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const styles='WarraqFootnoteSeriesHeading'
  const notes=[
    ['1','T','ملحوظات النسخة','First translation note'],
    ['2','T','ملحوظات النسخة','Second translation note'],
    ['3','E','Annotated sources','An explanation'],
    ['4','R','Selected sources','The first citation'],
    ['5','R','Further sources','The second citation'],
    ['6','','References','A legacy citation'],
    ['7','T','Unreferenced draft title','Must not affect the displayed heading'],
    ['8','E','A different title with a mismatched mark','Not a typed explanation'],
    ['9','T','Invalid <title>','The unsupported heading remains as note text'],
  ]
  const escape=s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;')
  const footnotes=`<w:footnotes xmlns:w="${ns}">`+
    notes.map(([id,key,title,body])=>`<w:footnote w:id="${id}"><w:p><w:r><w:footnoteRef/></w:r>
      <w:r><w:rPr><w:rStyle w:val="${styles+key}"/></w:rPr><w:t xml:space="preserve">  ${escape(title)}: </w:t></w:r>
      <w:r><w:t>${body}</w:t></w:r></w:p></w:footnote>`).join('')+'</w:footnotes>'
  const references=['T1','T2','E1','R1','R2','R3',null,'T3','T4']
  const prose=xmlFixture(references.flatMap((label,i)=>label===null?[]:[`<w:p><w:r><w:t>Text before</w:t></w:r><w:r><w:footnoteReference w:id="${i+1}" w:customMarkFollows="1"/><w:t>${label}</w:t></w:r></w:p>`]).join(''))
  const {bundle,warnings}=importWord(Buffer.from(docxFixture(prose,undefined,{'word/footnotes.xml':footnotes})),'Evidence')
  assert.deepEqual(bundle.project.noteHeadings,{translator:'ملحوظات النسخة',explanation:'Annotated sources'})
  const imported=bundle.sections[0].doc.content.flatMap(p=>p.content.filter(x=>x.type==='footnote'))
  assert.deepEqual(imported.slice(0,6).map(n=>n.attrs.series),['translator','translator','explanation','reference','reference','reference'])
  assert.equal(imported[0].attrs.text,'First translation note')
  assert.equal(imported[5].attrs.text,'A legacy citation')
  assert.equal(imported[6].attrs.series,undefined)
  assert.equal(imported[7].attrs.text,'Invalid <title>: The unsupported heading remains as note text')
  assert.ok(warnings.includes('custom-note-mark'))
})
