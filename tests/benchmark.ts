import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp, mkdir, rm, stat } from 'node:fs/promises'
import { arch, cpus, platform, totalmem, tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { Shelf } from '../src/disk.ts'
import { performanceSample, wordsPerPageEquivalent } from '../src/demo.ts'
import type { Section } from '../src/project.ts'
import { launch, stop } from './launch.mjs'

const requestedPages = Math.max(4, Math.min(2000, Number(process.argv[2]) || 1000))
const targetWords = requestedPages * wordsPerPageEquivalent
const ms = (v: number) => Math.round(v * 10) / 10
const measure = (values: number[]) => {
  if (!values.length) return { n: 0, median: null, p95: null, max: null }
  const sorted = [...values].sort((a, b) => a - b)
  const pick = (q: number) => ms(sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)])
  return { n: sorted.length, median: pick(0.5), p95: pick(0.95), max: ms(sorted.at(-1)!) }
}
const workspace = await mkdtemp(join(tmpdir(), 'warraq-bench-'))
const profile = join(workspace, 'profile')
await mkdir(profile)
const disk = new Shelf(join(profile, 'manuscripts-v2'))
const { project, sections } = performanceSample(requestedPages, Number(process.env.WARRAQ_BENCH_CHAPTERS) || 100)
let app: Awaited<ReturnType<typeof launch>>['app'] | undefined
try {
  const start = performance.now()
  const p = await disk.save(project, sections)
  await disk.remember(p.id)
  const createMs = ms(performance.now() - start)
  const file = join(disk.root, 'books', p.id, 'manifest.json')
  const base = JSON.parse(await readFile(file, 'utf8'))
  const cumBytes = (
    await Promise.all(
      Object.values(base.refs).map(
        async (hash) => (await stat(join(disk.root, 'books', p.id, 'chunks', hash + '.json'))).size,
      ),
    )
  ).reduce((a, b) => a + b, 0)
  const openMs = [],
    saveMs = []
  for (let i = 0; i < 20; i++) {
    const tick = performance.now()
    await disk.open(p.id)
    openMs.push(performance.now() - tick)
    const u = structuredClone(sections[i % sections.length])
    u.doc.content!.push({ type: 'paragraph', content: [{ type: 'text', text: 'تعديل تجريبي ' + i }] })
    const edit = performance.now()
    await disk.save(p, [u])
    saveMs.push(performance.now() - edit)
  }
  const next = JSON.parse(await readFile(file, 'utf8'))
  const sec = sections.at(-1)!
  const u: Section = structuredClone(sec)
  u.doc.content!.push({ type: 'paragraph', content: [{ type: 'text', text: 'عبارة ختامية' }] })
  await disk.save(p, [u])
  const final = JSON.parse(await readFile(file, 'utf8'))
  const changed = Object.keys(final.refs).filter((id) => next.refs[id] !== final.refs[id])
  assert.deepEqual(changed, [sec.id])
  const changeFile = join(disk.root, 'books', p.id, 'chunks', final.refs[sec.id] + '.json')
  const changeBytes = (await stat(changeFile)).size + (await stat(file)).size * 2
  const beforeLaunch = performance.now()
  const launched = await launch(profile)
  const page = launched.page
  app = launched.app
  await page.locator('#editor .ProseMirror').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const startupMs = ms(performance.now() - beforeLaunch)
  const switchMs = []
  for (let i = 0; i < Math.min(25, sections.length - 1); i++) {
    const jump = sections[(i * 7 + 1) % sections.length]
    const tick = performance.now()
    await page.locator(`[data-select-chapter="${jump.id}"]`).click()
    await page.locator(`[data-select-chapter="${jump.id}"][aria-current="page"]`).waitFor()
    await page.evaluate(() => new Promise(requestAnimationFrame))
    switchMs.push(performance.now() - tick)
  }
  const mounted = await page.locator('#editor .ProseMirror > *').count()
  const nodeCount = await page.locator('#editor .ProseMirror *').count()
  const doc = page.locator('#editor .ProseMirror')
  await page.locator('#editor p').first().click()
  await page.keyboard.press('End')
  const typed = []
  for (let i = 0; i < 35; i++) {
    const tick = performance.now()
    await page.keyboard.insertText(i % 2 ? ' ك' : ' ع')
    await page.evaluate(() => new Promise(requestAnimationFrame))
    typed.push(performance.now() - tick)
  }
  assert.match(await doc.innerText(), /ع ك ع ك ع/)
  const changeTime = performance.now()
  await page.locator('#saved[data-status=ok]').waitFor()
  const observedAutosave = ms(performance.now() - changeTime)
  const filePath = join(workspace, 'Synthetic.docx')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, filePath)
  const exp = performance.now()
  await page.locator('[data-action=export]:visible').first().click()
  await page.locator('[data-action=word-book]').click()
  await page.locator('#toast').filter({ hasText: 'حُفظت النسخة' }).waitFor({ timeout: 120_000 })
  const exportMs = ms(performance.now() - exp)
  const docxBytes = (await stat(filePath)).size
  assert.deepEqual(launched.errors, [])
  const result = {
    machine: {
      os: platform(),
      arch: arch(),
      logicalCpus: cpus().length,
      model: cpus()[0]?.model,
      visibleRamGiB: ms(totalmem() / 2 ** 30),
      node: process.version,
      desktop: await app.evaluate(() => ({
        electron: process.versions.electron,
        chromium: process.versions.chrome,
      })),
    },
    fixture: {
      floorWords: targetWords,
      actualWords: p.chapters.reduce((n, c) => n + c.words, 0),
      estimatePages: requestedPages,
      wordsPerPageEquivalent,
      actualChapters: sections.length,
      consolidatedJsonContentBytes: cumBytes,
      notes: p.chapters.reduce((n, c) => n + c.notes, 0),
      media: 0,
    },
    disk: {
      seedMs: createMs,
      openManifestAndActiveMs: measure(openMs),
      singleChapterCommitMs: measure(saveMs),
      singleChapterCommitApproximatelyBytes: changeBytes,
      changedChapterObjects: changed.length,
    },
    desktop: {
      launchAndFirstChapterMs: startupMs,
      chapterClickToFrameMs: measure(switchMs),
      typingToNextFrameMs: measure(typed),
      activeTopLevelBlocks: mounted,
      activeContentElements: nodeCount,
      observedAutosaveMs: observedAutosave,
      wholeDocxClickToSavedMs: exportMs,
      wholeDocxBytes: docxBytes,
    },
  }
  console.log(JSON.stringify(result, null, 2))
  if (process.env.WARRAQ_BENCH_REPORT)
    await writeFile(process.env.WARRAQ_BENCH_REPORT, JSON.stringify(result, null, 2) + '\n')
} finally {
  try {
    await stop(app)
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
}
