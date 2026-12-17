import { strToU8, zipSync } from 'fflate'
import { xmlFixture } from './document-fixture.mjs'

export const exactArabic = 'نَصٌّ عربيّ كامل'
export const exactEndnote = 'تعليق محفوظ في نهاية الأصل.'
const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const main = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
const rels = 'http://schemas.openxmlformats.org/package/2006/relationships'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
export function fidelityFixture() {
  const document = xmlFixture(`
    <w:p><w:r><w:t xml:space="preserve">${exactArabic} English</w:t></w:r><w:r><w:endnoteReference w:id="1"/></w:r></w:p>
    <w:p><w:pPr><w:bidi w:val="0"/><w:pStyle w:val="ArabicChild"/></w:pPr>
    <w:r><w:rPr><w:rStyle w:val="CharacterChild"/><w:bCs w:val="0"/></w:rPr><w:t>نص مخالف</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:cs/><w:bCs/><w:iCs w:val="0"/></w:rPr><w:t>123 forced script</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>عنوان في جدول</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    <w:sectPr/>`)
  const styles = `<w:styles xmlns:w="${ns}">
    <w:docDefaults><w:rPrDefault><w:rPr><w:iCs/></w:rPr></w:rPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="ArabicBase">
      <w:name w:val="Arabic Base"/><w:pPr><w:bidi/></w:pPr><w:rPr><w:bCs/></w:rPr>
    </w:style>
    <w:style w:type="paragraph" w:styleId="ArabicChild">
      <w:name w:val="Arabic Child"/><w:basedOn w:val="ArabicBase"/>
    </w:style>
    <w:style w:type="character" w:styleId="CharacterBase"><w:name w:val="Character Base"/><w:rPr><w:u w:val="single"/></w:rPr></w:style>
    <w:style w:type="character" w:styleId="CharacterChild"><w:name w:val="Character Child"/><w:basedOn w:val="CharacterBase"/></w:style>
  </w:styles>`
  const types = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/word/document.xml" ContentType="${main}document.main+xml"/>
      <Override PartName="/word/styles.xml" ContentType="${main}styles+xml"/>
      <Override PartName="/word/endnotes.xml" ContentType="${main}endnotes+xml"/>
    </Types>`
  const notes = `<w:endnotes xmlns:w="${ns}"><w:endnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:endnote><w:endnote w:id="1"><w:p><w:r><w:endnoteRef/><w:t>${exactEndnote}</w:t></w:r></w:p></w:endnote></w:endnotes>`
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': types, 'word/document.xml': document, 'word/styles.xml': styles, 'word/endnotes.xml': notes,
    '_rels/.rels': `<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="${rel}officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="${rel}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${rel}endnotes" Target="endnotes.xml"/></Relationships>`,
  }).map(([key,value])=>[key,strToU8(value)])))
}
