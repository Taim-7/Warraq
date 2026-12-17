import assert from 'node:assert/strict'
import test from 'node:test'
import { importWord } from '../src/document-import.ts'
import { exactArabic, exactEndnote, fidelityFixture } from './word-fidelity-fixture.mjs'

test('Word Arabic script styles, Latin boundaries, inherited character styles and editable endnotes', () => {
  const book = importWord(Buffer.from(fidelityFixture()),'Synthetic Word edition')
  const [mix,override,forced,cell] = book.bundle.sections[0].doc.content
  const types = (node) => (node.marks || []).map(m => m.type)
  assert.equal(mix.attrs.dir,'rtl')
  assert.equal(mix.content[0].text,exactArabic + ' ')
  assert.deepEqual(types(mix.content[0]),['bold','italic'])
  assert.equal(mix.content[1].text,'English')
  assert.deepEqual(types(mix.content[1]),[])
  assert.equal(mix.content[2].type,'footnote')
  assert.equal(mix.content[2].attrs.text,exactEndnote)
  assert.equal(override.attrs.dir,'ltr')
  assert.deepEqual(types(override.content[0]),['italic','underline'])
  assert.deepEqual(types(forced.content[0]),['bold'])
  assert.equal(book.bundle.sections.length,1)
  assert.equal(cell.type,'paragraph')
  assert.equal(cell.content[0].text,'عنوان في جدول')
  assert.deepEqual(book.warnings,['endnotes-to-footnotes','tables'])
})
