import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'

const release =
  'https://github.com/samt-qa/open-hadith-data/releases/download/v0.1.0/open-hadith-data-0.1.0.zip'
const quran =
  'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&marks=true&sajdah=true&alef=true&tatweel=true&laa=true&agree=true'
const metadata = 'https://tanzil.net/res/text/metadata/quran-data.xml'
const license =
  'https://raw.githubusercontent.com/samt-qa/open-hadith-data/715c06cf3234bfe78f3ac2ff5da9c142920dbbf6/LICENSE-DATA.md'
const dir = process.env.WARRAQ_CORPUS_CACHE || '.corpus-cache'
// New collections use only the tagged, unvowelled classical text and factual
// volume/page references. These IDs identify the collation witness, not a
// modern edition's numbering, grading, or editorial apparatus.
const addedCollections = [
  {kind:'adabmufrad', witness:12991, total:1324, start:54366391, bytes:278262, sha:'c1428e45d86016c48f9e5e6082adaab5af535e795c755290f359fd7369a8bcaa'},
  {kind:'ibnjarud', witness:627, total:1199, start:83512912, bytes:292698, sha:'111d80b639ddb4b7a4b08c49824be521a525811be13a33d8e99c63251735442e'},
  {kind:'ahmad', witness:25794, total:27757, blank:11, start:54644726, bytes:5531164, sha:'2bf81151a71cab81249c53b7741b1c8952255457a6c525e72bebfe8992113d8f'},
  {kind:'darimi', witness:21795, total:3545, start:72186666, bytes:654682, sha:'b96791dc3069f569dff6bd3d464681ce515c06f93db0db908efa1f7ad7769d0d'},
  {kind:'tirmidhi', witness:7895, total:4336, blank:8, start:101599935, bytes:1418137, sha:'7df4e8c778da8126eb096e2cc94eff981544b30d101e266b783cd16cfbd7dab1'},
]
const sum = (bytes) => createHash('sha256').update(bytes).digest('hex')
// The shipped manuscript fonts do not cover all newer honorific ligatures. Render their
// spoken Arabic wording instead of a missing-glyph square. Never applies to the Quran file.
const honorific = {
  '﵀': 'رحمه الله',
  '﵁': 'رضي الله عنه',
  '﵂': 'رضي الله عنها',
  '﵃': 'رضي الله عنهم',
  '﵄': 'رضي الله عنهما',
  '﵅': 'رضي الله عنهن',
  '﵇': 'عليه السلام',
  '﵈': 'عليهم السلام',
  '﵉': 'عليهما السلام',
  '﵊': 'عليه الصلاة والسلام',
  '﵍': 'عليها السلام',
  '﵎': 'تبارك وتعالى',
}
async function download(name, url, sha, cap, range) {
  const target = join(dir, name)
  try {
    const saved = await readFile(target)
    if (sum(saved) === sha) return saved
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const response = await fetch(url, {
    signal: AbortSignal.timeout(160_000),
    headers: range ? { Range: 'bytes=' + range.start + '-' + (range.start + cap - 1) } : {},
  })
  if (!response.ok || !response.body)
    throw new Error('Could not fetch trusted corpus ' + name + ': ' + response.status)
  // The tagged GitHub release is a 225 MB archive. Fetch only the pinned collection member.
  // If a proxy ignores Range, stream past the ZIP prefix, take just this member, then cancel.
  if (
    range &&
    response.status === 206 &&
    !response.headers
      .get('content-range')
      ?.startsWith('bytes ' + range.start + '-' + (range.start + cap - 1) + '/')
  )
    throw new Error('Source served a different range.')
  const reader = response.body.getReader()
  let skip = range && response.status === 200 ? range.start : 0
  let size = 0
  const out = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (skip >= value.byteLength) {
        skip -= value.byteLength
        continue
      }
      const tail = value.subarray(skip, range ? skip + cap - size : undefined)
      skip = 0
      out.push(tail)
      size += tail.byteLength
      if (size > cap) throw new Error('Corpus download exceeded its bound.')
      if (range && size === cap) break
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const bytes = Buffer.concat(out, size)
  if (sum(bytes) !== sha)
    throw new Error('Checksum changed for ' + name + '. Inspect the new release before updating.')
  await writeFile(target, bytes)
  return bytes
}
function mapHadith(data, kind, count, witness, expectedBlank = 0) {
  const rows = []
  let blank = 0, sourceRows = 0
  const locationOnly = !['bukhari', 'muslim'].includes(kind)
  for (const line of gunzipSync(data, { maxOutputLength: (kind === 'ahmad' ? 56 : 24) * 1024 * 1024 })
    .toString('utf8')
    .trim()
    .split(/\r?\n/)) {
    const r = JSON.parse(line)
    sourceRows++
    if (
      r.collection !== kind ||
      (witness && r.edition?.shamela_id !== witness) ||
      !r.id.startsWith(kind + ':') ||
      !/^(u?[0-9][-0-9a-z:.]{0,35})$/.test(r.id.slice(kind.length + 1)) ||
      typeof r.text !== 'string'
    )
      throw new Error('Malformed ' + kind + ' source row.')
    // Preserve source ordinal IDs across upstream placeholders; never create a quote from an empty row.
    if (!r.text.trim()) { blank++; continue }
    // Keep only the classical Arabic wording and bibliographical locators. Do not use the
    // normalized text_plain to display quotation text; it changes letter forms for search.
    // Removing editorial vocalisation avoids redistributing a modern edition's tashkeel.
    const text = r.text
      .normalize('NFC')
      .replace(/[\u0610-\u061a\u064b-\u0652\u0656-\u065f\u0670\u06d6-\u06ed]/gu, '')
      .replace(/[\uFD40-\uFD4F]/gu, (c) => honorific[c] || c)
    // Use the printed number in the old source edition, not modern concordances or notes.
    // For newer publication witnesses, use factual volume/page locators only.
    // Never carry forward the modern editor's numbering, notes or chapter labels.
    const number = locationOnly ? '' : String(r.numbers?.printed?.[0] ?? r.number ?? '')
    const loc = (r.loc || [])
      .filter((l) => Number.isInteger(l.juz) && Number.isInteger(l.page))
      .map((l) => 'ج ' + l.juz + ' ص ' + l.page)
      .join('؛ ')
    if (text.length > 24000 || loc.length > 110 || number.length > 28 || (witness && !loc))
      throw new Error(kind + ' row exceeds supported fields.')
    const book = String(r.kitab?.title || '')
    rows.push({
      id: locationOnly ? kind + ':r' + sourceRows : r.id, number,
      book: (kind === 'nasai' ? book.replace(/^\[[٠-٩0-9]+\]\s*/u, '') : locationOnly ? book.replace(/^[٠-٩0-9]+\s*[-–]\s*/u, '').replace(/^\[([^\]]+)\]$/u, '$1') : book).slice(0, 45),
      loc, text, chapter: !locationOnly && typeof r.bab?.title === 'string' ? r.bab.title.slice(0, 180) : undefined,
    })
  }
  if (blank !== expectedBlank || rows.length !== count || new Set(rows.map((r) => r.id)).size !== rows.length)
    throw new Error(kind + ' data count changed.')
  return gzipSync(JSON.stringify(rows), { level: 9 })
}
export async function prepareCorpus(destination) {
  await mkdir(dir, { recursive: true })
  await mkdir(destination, { recursive: true })
  const [q, meta, b, m, n, malik, dawud, majah, notice] = await Promise.all([
    download(
      'tanzil-uthmani-1.1.txt',
      quran,
      '6933e133dd56db778c801bf738848454e43648105a151e8d84d86a7cae39ec5f',
      2_000_000,
    ),
    download(
      'tanzil-metadata.xml',
      metadata,
      '8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a',
      100_000,
    ),
    download(
      'bukhari-v0.1.0.jsonl.gz',
      release,
      '11e7a61b60b6745f959b1f11ab639515256810ea911b3b45a267c87a2f0db497',
      2223091,
      { start: 69025502 },
    ),
    download(
      'muslim-v0.1.0.jsonl.gz',
      release,
      'f269d8a88dbaf8139c45c51d82db4810085dd6ddd3ab9a25a4c6fcab698631b9',
      2032206,
      { start: 86121856 },
    ),
    download(
      'nasai-v0.1.0.jsonl.gz',
      release,
      '04734c9f18dabb1c8dbec8cd96843eb07d341beafe33108f5bd2c16a5970c8a6',
      1388409,
      { start: 88154135 },
    ),
    download(
      'malik-v0.1.0.jsonl.gz',
      release,
      '71dcd06293bd9b64e8b4891e51ad3b5d9a7e1030ea2647592ec46f70957c098c',
      493311,
      { start: 85628471 },
    ),
    download(
      'abudawud-v0.1.0.jsonl.gz',
      release,
      '3d29baf2db1d3340e7ceff905216e49a6707b14f9c7fa52791cc3c8d5e9300b6',
      1241138,
      { start: 51569594 },
    ),
    download(
      'ibnmajah-v0.1.0.jsonl.gz',
      release,
      'b23e7dba2456f7b08eb3d0490f861e8449d15f78f14c7e2b53f3e53c5fbcfb80',
      882275,
      { start: 84746123 },
    ),
    download(
      'samt-license.md',
      license,
      '6c154a73dadd55e44c2d4bd43a91b0a8d423f0945af7bbb21ae94ba697b7bd0d',
      8000,
    ),
  ])
  const xml = meta.toString('utf8')
  const names = Array.from(
    xml.matchAll(/<sura index="(\d+)" ayas="(\d+)" start="\d+" name="([^"]+)" tname="([^"]+)"/g),
    ([, number, count, name, translit]) => ({ number: +number, count: +count, name, translit }),
  )
  if (
    names.length !== 114 ||
    q
      .toString('utf8')
      .split('\n')
      .filter((r) => /^\d+\|\d+\|/.test(r)).length !== 6236
  )
    throw new Error('Quran data count changed.')
  await Promise.all([
    writeFile(join(destination, 'tanzil-uthmani-1.1.txt'), q),
    writeFile(join(destination, 'tanzil-metadata.xml'), meta),
    writeFile(join(destination, 'surahs.json'), JSON.stringify(names)),
    writeFile(join(destination, 'bukhari-classical.json.gz'), mapHadith(b, 'bukhari', 7481)),
    writeFile(join(destination, 'muslim-classical.json.gz'), mapHadith(m, 'muslim', 7733)),
    writeFile(join(destination, 'nasai-classical.json.gz'), mapHadith(n, 'nasai', 5765)),
    writeFile(join(destination, 'malik-classical.json.gz'), mapHadith(malik, 'malik', 1903)),
    writeFile(join(destination, 'abudawud-classical.json.gz'), mapHadith(dawud, 'abudawud', 5274)),
    writeFile(join(destination, 'ibnmajah-classical.json.gz'), mapHadith(majah, 'ibnmajah', 4341)),
    writeFile(join(destination, 'samt-license.md'), notice),
  ])
  // Process each added collection in sequence: Ahmad's source JSONL is
  // substantially larger than its compiled offline index.
  for (const {kind,witness,total,start,bytes,sha,blank} of addedCollections) {
    const data = await download(kind + '-v0.1.0.jsonl.gz', release, sha, bytes, {start})
    await writeFile(join(destination, kind + '-classical.json.gz'), mapHadith(data, kind, total, witness, blank))
  }
  console.log('Offline sources: 114 surahs, 6,236 ayahs, 7,481 Bukhari, 7,733 Muslim, 5,765 Nasai, 1,903 Malik, 5,274 Abu Dawud, 4,341 Ibn Majah, 27,757 Ahmad, 3,545 Darimi, 4,336 Tirmidhi, 1,324 Adab al-Mufrad and 1,199 Ibn al-Jarud records.')
}
