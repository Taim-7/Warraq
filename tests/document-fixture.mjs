import { strToU8, zipSync } from 'fflate'

const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const sampleNaskh = 'قبل التوثيق نقرأ النص بعناية.'
export const sampleEnglish = 'Mixed title and evidence'
export const sampleSecond = 'الفصل الثاني: التطبيق'
export const sampleNote = 'حاشية عربية حقيقية من ملف وورد.'
const mime = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
export const xmlFixture = (contents) => `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${ns}"><w:body>${contents}</w:body></w:document>`
export function docxFixture(document = xmlFixture(`
  <w:p><w:r><w:t xml:space="preserve"> </w:t><w:br w:type="page"/></w:r></w:p>
  <w:p><w:pPr><w:pStyle w:val="MyTitle"/></w:pPr><w:r><w:t>الفصل الأول</w:t></w:r></w:p>
  <w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:bCs/><w:iCs/></w:rPr><w:t>${sampleNaskh}</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r></w:p>
  <w:p><w:pPr><w:outlineLvl w:val="1"/><w:bidi w:val="0"/></w:pPr><w:r><w:t>${sampleEnglish}</w:t></w:r></w:p>
  <w:p><w:r><w:t>Authors &amp; editions</w:t></w:r><w:del><w:r><w:t>historically deleted</w:t></w:r></w:del><w:ins><w:r><w:t> accepted prose</w:t></w:r></w:ins></w:p>
  <w:p><w:pPr><w:pStyle w:val="MyTitle"/></w:pPr><w:r><w:t>${sampleSecond}</w:t></w:r></w:p>
  <w:tbl><w:tr><w:tc><w:p><w:r><w:t>ملحوظة من خلية جدول</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  <w:sectPr/>`), contentTypes = mime, parts = {}) {
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(`<w:styles xmlns:w="${ns}"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="MyTitle"><w:basedOn w:val="Heading1"/></w:style><w:style w:type="paragraph" w:styleId="PageText"><w:pPr><w:pageBreakBefore/></w:pPr></w:style></w:styles>`),
    'word/footnotes.xml': strToU8(`<w:footnotes xmlns:w="${ns}"><w:footnote w:id="1"><w:p><w:r><w:footnoteRef/><w:t>${sampleNote}</w:t></w:r></w:p></w:footnote></w:footnotes>`),
    ...Object.fromEntries(Object.entries(parts).map(([path,text])=>[path,strToU8(text)])),
  })
}

// A PDF consisting only of a one-pixel raster XObject; it has no text layer.
export function scanFixture() {
  const stream = 'q 80 0 0 80 10 10 cm /Im1 Do Q\n'
  const pixels = 'A0B0C0>\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
    '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /ASCIIHexDecode /Length ' + pixels.length + ' >>\nstream\n' + pixels + 'endstream',
  ]
  let pdf = '%PDF-1.4\n', xref = '0000000000 65535 f \n'
  for (let i=0; i<objects.length; i++) {
    xref += String(pdf.length).padStart(10,'0') + ' 00000 n \n'
    pdf += (i+1) + ' 0 obj\n' + objects[i] + '\nendobj\n'
  }
  return Buffer.from(pdf + 'xref\n0 ' + (objects.length+1) + '\n' + xref +
    'trailer\n<< /Size ' + (objects.length+1) + ' /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF\n')
}

/** Native OOXML numbering, not generated marker text. */
export function numberedWordFixture() {
  const item=(text,num,depth=0,props='')=>`<w:p><w:pPr>${props}<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${num}"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`
  const heading=(text)=>`<w:p><w:pPr><w:pStyle w:val="MyTitle"/></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`
  const fromStyle='<w:p><w:pPr><w:pStyle w:val="EvidenceChild"/></w:pPr><w:r><w:t>Inherited list paragraph</w:t></w:r></w:p>'
  return docxFixture(xmlFixture(heading('مقدمة التعداد')+
    item('الدليل الأول',1)+item('The first detail',1,1)+item('The second detail',1,1)+item('الدليل الثاني',1)+
    item('Restart child',1,1)+heading('التتمة')+fromStyle+item('Restarted item',2)+item('Literal bullet',3)+
    item('Unknown format remains as prose',4)+item('Plain even after numbering',0)), mime, {
      'word/numbering.xml': `<w:numbering xmlns:w="${ns}">
        <w:abstractNum w:abstractNumId="0">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
          <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:pStyle w:val="EvidenceChild"/><w:lvlText w:val="%1.%2)"/></w:lvl>
        </w:abstractNum>
        <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
        <w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="chicago"/><w:lvlText w:val="%1"/></w:lvl></w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="7"/></w:lvlOverride></w:num>
        <w:num w:numId="3"><w:abstractNumId w:val="1"/></w:num>
        <w:num w:numId="4"><w:abstractNumId w:val="2"/></w:num></w:numbering>`,
      'word/styles.xml':`<w:styles xmlns:w="${ns}">
        <w:style w:type="paragraph" w:styleId="MyTitle"><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
        <w:style w:type="paragraph" w:styleId="EvidenceParent"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
        <w:style w:type="paragraph" w:styleId="EvidenceChild"><w:basedOn w:val="EvidenceParent"/></w:style></w:styles>`,
    })
}
