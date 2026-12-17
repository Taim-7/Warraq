import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LocalBooks, decodeBookText } from '../src/local-books.ts'

test('offline editions search, deduplicate and reopen without changing the citation text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'warraq-local-books-'))
  try {
    let index = new LocalBooks(dir)
    const attribution = { kind: 'personal', author: 'المؤلف التجريبي', title: 'كتاب محلي', locator: 'الطبعة الأولى', url: 'https://example.org/edition' }
    const exact = 'هذا نَصٌّ مَحلِّيٌّ يستعمل كلمة الفِهْرِس للتجربة.'
    const raw = exact + '\r\n\r\nالمقطع الثاني مختلف.'
    const first = await index.add(raw, attribution)
    assert.deepEqual({ count: first.count, added: first.added }, { count: 2, added: true })
    assert.deepEqual(await index.add(raw, attribution), { ...first, added: false })
    const second = await index.add('الطبعة الأخرى فيها الفهرس كذلك.', { ...attribution, locator: 'الطبعة الثانية' })
    const across = await index.search('الفهرس', '', 0)
    assert.equal(across.count, 2)
    const [hit] = (await index.search('الفهرس', first.id, 0)).results
    assert.equal((await index.detail(hit.id))?.text, exact)
    assert.equal((await index.detail(hit.id))?.locator, 'كتاب محلي، الطبعة الأولى')
    const receipt = (await index.detail(hit.id))?.origin
    assert.equal(receipt?.kind === 'personal' && receipt.url, attribution.url)
    assert.equal((await index.search('المؤلف التجريبي', '', 0)).count, 3)
    const before = await readFile(join(dir, 'local-books.json'), 'utf8')
    await assert.rejects(() => index.add('غير صالح\u0000', attribution))
    await assert.rejects(() => index.add('غير صالح', { ...attribution, url: 'file:///tmp/book' }))
    assert.equal(await readFile(join(dir, 'local-books.json'), 'utf8'), before)
    index = new LocalBooks(dir)
    assert.equal((await index.detail(hit.id))?.text, exact)
    assert.equal(await index.remove(first.id), true)
    assert.equal(await index.detail(hit.id), undefined)
    assert.equal((await index.editions())[0].id, second.id)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('detects UTF-8/UTF-16 standard text without a network or replacement characters', () => {
  const exact = 'النَّصُّ Latin'
  assert.equal(decodeBookText(Buffer.from(exact)), exact)
  assert.equal(decodeBookText(Buffer.concat([Buffer.from([255, 254]), Buffer.from(exact, 'utf16le')])), exact)
  assert.throws(() => decodeBookText(Uint8Array.from([0xf0, 0x80])))
})

test('cancelling a folder import leaves the existing local index and original files intact', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'warraq-cancel-folder-'))
  try {
    const original = new LocalBooks(dir)
    await original.add('هذا نص محفوظ من قبل.',{kind:'personal',author:'المؤلف التجريبي',title:'كتاب سابق',locator:'',url:''})
    const selection = join(dir,'sources')
    await mkdir(selection)
    const file = join(selection,'كتاب جديد.txt')
    const contents='نص مباح لاختبار إلغاء الإضافة.'
    await writeFile(file,contents)
    const stop = new AbortController()
    const pending = original.addFolder(selection,stop.signal)
    stop.abort()
    await assert.rejects(pending,{name:'AbortError'})
    assert.equal(await readFile(file,'utf8'),contents)
    assert.deepEqual((await new LocalBooks(dir).editions()).map(x=>x.title),['كتاب سابق'])
  } finally { await rm(dir,{recursive:true,force:true}) }
})
