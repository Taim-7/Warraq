import {
  app,
  clipboard,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import { join, resolve } from 'node:path'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { atomicWrite, limitedRead, rasterAsset, Shelf } from '../src/disk.ts'
import { fileName, safeId } from '../src/book.ts'
import type { ContextCommand, ContextDetails, ContextKind } from '../src/bridge.ts'
import type { SourceKind, SourceFilter } from '../src/sources.ts'
import { outputPlan, type OutputScope } from '../src/proof.ts'
import { publishPdfVolumes } from './volume-batch.ts'
import { numberedPdf, pdfBytes } from './numbered-pdf.ts'
import { folioLimits, isTypedProofAnchor, type ProofPdf, type PdfRangeSave } from '../src/folio-contract.ts'
import { organiseTypedSheets } from './typed-sheet-layout.ts'
import { pageSpans, rangeLength, rangeText, unionSpans } from '../src/page-ranges.ts'
import type { CitationStyle } from '../src/citation-format.ts'
import { Corpora } from '../src/corpus.ts'
import { TranslationJobs } from './translation-job.ts'
import type { TranslationRequest } from '../src/local-translation.ts'
import { LocalSpelling } from './spelling-job.ts'
import { ShamelaLibrary } from './shamela.ts'
import { LocalBooks, decodeBookText, localBookLimit } from '../src/local-books.ts'
import { loadDraft } from './document-import.ts'
import { manuscriptSample, performanceSample } from '../src/demo.ts'
import {
  checkRaster,
  projectLimit,
  readProjectBackup,
  type Project,
  type Raster,
  type Section,
} from '../src/project.ts'

const test = process.env.WARRAQ_TEST === '1' && !app.isPackaged
if (test && process.env.WARRAQ_TEST_PROFILE) app.setPath('userData', resolve(process.env.WARRAQ_TEST_PROFILE))
app.setName('Warraq')
app.commandLine.appendSwitch('disable-background-networking')
const ui = join(__dirname, 'index.html')
const uiUrl = pathToFileURL(ui).href
let win: BrowserWindow
let shelf: Shelf
let translationJobs: TranslationJobs
let corpora: Corpora
let localBooks: LocalBooks
let folderScan: AbortController | undefined
const shamelaLibrary = new ShamelaLibrary()
const spelling = new LocalSpelling()
const sourceSites = {
  tanzil: 'https://tanzil.net/',
  samt: 'https://github.com/samt-qa/open-hadith-data/releases/tag/v0.1.0',
  'shamela-bukhari': 'https://shamela.ws/book/1681',
  'shamela-abudawud': 'https://shamela.ws/book/1726',
  'shamela-ibnmajah': 'https://shamela.ws/book/1198',
  'shamela-adabmufrad': 'https://shamela.ws/book/12991',
  'shamela-ibnjarud': 'https://shamela.ws/book/627',
  'shamela-ahmad': 'https://shamela.ws/book/25794',
  'shamela-darimi': 'https://shamela.ws/book/21795',
  'shamela-tirmidhi': 'https://shamela.ws/book/7895',
  'shamela-malik': 'https://shamela.ws/book/1699',
  'shamela-nasai': 'https://shamela.ws/book/829',
  'shamela-muslim': 'https://shamela.ws/book/711',
  shamela: 'https://shamela.ws/',
  'din-quran': 'https://din.hk/quran/',
  dorar: 'https://dorar.net/hadith',
  'din-sunna': 'https://din.hk/sunna/',
}
let closing = false,
  closeApproved = false,
  closeTimer: NodeJS.Timeout | undefined
let exporting = false
let menuLanguage: 'ar' | 'en' = 'ar'
const mt = (ar: string, en: string) => menuLanguage === 'en' ? en : ar
function validSource(event: IpcMainInvokeEvent) {
  return (
    event.sender === win?.webContents &&
    event.senderFrame?.parent === null &&
    event.senderFrame.url.split('#')[0] === uiUrl
  )
}
function handle(name: string, fn: (...data: any[]) => unknown) {
  ipcMain.handle('warraq:' + name, (e, ...data) => {
    if (!validSource(e)) throw new Error('Invalid desktop bridge origin.')
    return fn(...data)
  })
}
function menu() {
  const send = (action: string) => () => win?.webContents.send('warraq:menu', action)
  const template: MenuItemConstructorOptions[] = [
    {
      label: mt('ملف', "File"),
      submenu: [
        { label: mt('كتاب جديد', "New book"), accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: mt('فتح مشروع من المكتبة', "Open book from library"), accelerator: 'CmdOrCtrl+O', click: send('library') },
        { label: mt('استيراد Word أو PDF…', 'Import Word or PDF…'), click: send('import-document') },
        { label: mt('استعادة نسخة مشروع…', "Restore project backup\u2026"), click: send('restore') },
        { label: mt('حفظ المشروع', "Save project"), accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: mt('حفظ نسخة احتياطية…', "Back up project\u2026"), accelerator: 'CmdOrCtrl+Shift+S', click: send('backup') },
        { type: 'separator' },
        { label: mt('الإعدادات…', 'Settings…'), click: send('settings') },
        { label: mt('خروج', "Quit"), role: 'quit' },
      ],
    },
    {
      label: mt('تحرير', "Edit"),
      submenu: [
        { label: mt('تراجع', "Undo"), role: 'undo' },
        { label: mt('إعادة', "Redo"), role: 'redo' },
        { type: 'separator' },
        { label: mt('قص', "Cut"), role: 'cut' },
        { label: mt('نسخ', "Copy"), role: 'copy' },
        { label: mt('لصق', "Paste"), role: 'paste' },
        { label: mt('تحديد الكل', "Select all"), role: 'selectAll' },
        { type: 'separator' },
        { label: mt('بحث في الكتاب…', "Find in book\u2026"), accelerator: 'CmdOrCtrl+F', click: send('find') },
      ],
    },
    {
      label: mt('إدراج', "Insert"),
      submenu: [
        { label: mt('عنوان فرعي…', "Subheading\u2026"), click: send('subheading') },
        { label: mt('اقتباس…', "Quotation\u2026"), click: send('insert-quote') },
        { label: mt('صورة…', "Picture\u2026"), click: send('insert-picture') },
        { label: mt('فاصل صفحات', 'Page break'), click: send('page-break') },
        { label: mt('فاصل زخرفي…', 'Decorative divider…'), click: send('scene-divider') },
      ],
    },
    {
      label: mt('المراجع', "References"),
      submenu: [
        { label: mt('فهرس المحتويات…', "Table of contents\u2026"), click: send('contents') },
        { type: 'separator' },
        { label: mt('القرآن…', "Qur’an…"), click: send('insert-quran') },
        { label: mt('السنة…', "Sunnah…"), click: send('sunnah') },
        { label: mt('مكتبة الكتب…', "Book library…"), click: send('sources') },
        { label: mt('إدراج حاشية…', "Insert footnote\u2026"), accelerator: 'CmdOrCtrl+Alt+F', click: send('new-note') },
      ],
    },
    {
      label: mt('العرض', "View"),
      submenu: [
        { label: mt('الكتابة', "Writing"), click: send('write') },
        { label: mt('معاينة القراءة المتصلة', "Continuous reading preview"), click: send('preview') },
        { label: mt('صفحات الطباعة', 'Print pages'), click: send('page-proof') },
        { label: mt('طباعة…', "Print\u2026"), accelerator: 'CmdOrCtrl+P', click: send('print-view') },
        { type: 'separator' },
        { label: mt('دليل ورّاق', "Warraq help"), click: send('help') },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
const pathFor = (title: string, ext: string) => join(app.getPath('documents'), fileName({ title }) + ext)
async function chooseSave(title: string, extension: string, description: string) {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: pathFor(title, '.' + extension),
    title: description,
    filters: [{ name: description, extensions: [extension] }],
    properties: ['showOverwriteConfirmation'],
  })
  if (!r.canceled && r.filePath) return r.filePath
}
function workerOutput(kind: string, payload: unknown, deadline?: number): Promise<Buffer> {
  return new Promise((ok, fail) => {
    const worker = new Worker(join(__dirname, 'worker.cjs'), { workerData: { kind, payload } })
    const timer = deadline ? setTimeout(() => {
      fail(new Error('PDF contents verification timed out.'))
      void worker.terminate()
    }, deadline) : undefined
    worker.once('message', (res) => {
      clearTimeout(timer)
      if (res.error) fail(new Error(res.error))
      else ok(Buffer.from(res.bytes))
    })
    worker.once('error', (error) => { clearTimeout(timer); fail(error) })
    worker.once('exit', () => { clearTimeout(timer); fail(new Error('Export worker exited without a result.')) })
  })
}
async function whileExporting<T>(fn: () => Promise<T>) {
  if (exporting) throw new Error('Another export is running.')
  exporting = true
  try {
    return await fn()
  } finally {
    exporting = false
  }
}

const citationStyle = (s: unknown): CitationStyle => s === 'brief' || s === 'page' ? s : 'standard'
async function outputRequest(id: string, scope: unknown) {
  const { project } = await shelf.locked(() => shelf.open(id))
  const groups = outputPlan(project, scope)
  const kind = (scope as OutputScope | undefined)?.kind || 'book'
  const suffix = kind === 'volume' ? ' - ' + groups[0].number : kind === 'chapter' ? ' - ' + groups[0].chapters[0].title : ''
  return { title: project.title + suffix }
}
function outputSnapshot(id: string, scope: unknown) {
  return shelf.locked(async () => {
    const { project } = await shelf.open(id)
    const groups = outputPlan(project, scope)
    const data = await shelf.content(id, groups.flatMap((group) => group.chapters.map((c) => c.id)))
    return { ...data, groups }
  })
}
type OutputSnapshot = Awaited<ReturnType<typeof outputSnapshot>>
type InstalledProof = { anchors:string[]; acknowledgements:boolean }
async function renderSnapshot<T>(data: OutputSnapshot, style: unknown, next: (proof: WebContents, info:InstalledProof) => Promise<T>) {
  const css = await readFile(join(__dirname, 'proof.css'), 'utf8')
  const html = await workerOutput('proof', { ...data, style: citationStyle(style), css })
  const dir = await mkdtemp(join(tmpdir(), 'warraq-print-'))
  let proof: BrowserWindow | undefined
  try {
    const path = join(dir, 'proof.html')
    await writeFile(path, html, { mode: 0o600 })
    proof = new BrowserWindow({ show: false, width: 1050, height: 800, parent: win,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } })
    proof.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    proof.webContents.on('will-navigate', (event) => event.preventDefault())
    proof.webContents.on('will-attach-webview', (event) => event.preventDefault())
    await proof.loadFile(path)
    await proof.webContents.executeJavaScript('Promise.all([document.fonts.ready, ...Array.from(document.images, image => image.decode())]).then(() => true)')
    const layout=await proof.webContents.executeJavaScript('(() => { try { return {anchors: (' +
      organiseTypedSheets.toString() + ')()} } catch (error) { return { failed: String(error.message).startsWith("PAGE_NOTE_LAYOUT:") } } })()')
    if (layout?.failed===true) throw Error('PAGE_NOTE_LAYOUT: One prose block and its typed notes do not fit one sheet.')
    const anchors:unknown=layout?.anchors
    if (!Array.isArray(anchors) || !anchors.every(isTypedProofAnchor) || anchors.length%2 || anchors.length>folioLimits.anchors)
      throw new Error('PAGE_NOTE_LAYOUT: Invalid typed-note destinations.')
    const acknowledgements=await proof.webContents.executeJavaScript("!!document.querySelector('.proof-ack')")
    return await next(proof.webContents,{anchors,acknowledgements:acknowledgements===true})
  } finally {
    if (proof && !proof.isDestroyed()) proof.destroy()
    await rm(dir, { recursive: true, force: true })
  }
}

async function renderOutput<T>(id: string, scope: unknown, style: unknown, next: (proof: WebContents, info:InstalledProof) => Promise<T>) {
  return renderSnapshot(await outputSnapshot(id, scope), style, next)
}
const proofLocations = async (pdf:Buffer, ids:string[]):Promise<Record<string,number>> =>
  JSON.parse((await workerOutput('folios',{pdf,ids},folioLimits.deadline)).toString())
const proofCount = async (pdf:Buffer,acknowledgements=false):Promise<{count:number;acknowledgementPage:number}> =>
  JSON.parse((await workerOutput('proof-pages',{pdf,acknowledgements},folioLimits.deadline)).toString())
async function verifiedPdf(proof:WebContents, folios:unknown, anchors:string[]) {
  const result=await numberedPdf(proof,folios!==false,proofLocations)
  if (anchors.length) {
    try {
      const located=await proofLocations(result.bytes,anchors)
      for (let i=0;i<anchors.length;i+=2)
        if (!located[anchors[i]]||located[anchors[i]]!==located[anchors[i+1]])
          throw Error('Split typed note.')
    } catch { throw Error('PAGE_NOTE_LAYOUT: Typed notes could not be verified on the same physical pages as their anchors.') }
  }
  return result
}
async function splitVolumes(id: string, style: unknown, folios: unknown) {
  const output = await dialog.showOpenDialog(win, {
    title: mt('اختر مكان حفظ المجلدات', 'Choose where to save all volumes'),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (output.canceled || !output.filePaths[0]) return undefined
  const source = await mkdtemp(join(tmpdir(), 'warraq-volume-snapshot-'))
  try {
    // Read one coherent edition under lock, one volume at a time. Output then uses
    // these private snapshots; neither later edits nor the visible chapter affect it.
    const { project, groups } = await shelf.locked(async () => {
      const { project } = await shelf.open(id)
      const groups = outputPlan(project)
      if (groups.length < 2) throw new Error('The book has only one volume.')
      let total = 0
      for (const g of groups) {
        const payload = JSON.stringify({ ...(await shelf.content(id, g.chapters.map((c) => c.id))), groups: [g] })
        total += Buffer.byteLength(payload)
        if (total > 512 * 1024 * 1024) throw new Error('Export size limit. Choose individual volumes explicitly.')
        await writeFile(join(source, String(g.number)), payload, { mode: 0o600 })
      }
      return { project, groups }
    })
    const unverified: number[] = []
    const batch = await publishPdfVolumes(output.filePaths[0], project.title, groups.map((g) => g.number!), async (volume, i) => {
      if (!win.isDestroyed()) win.webContents.send('warraq:volume-progress', i + 1, groups.length)
      const data: OutputSnapshot = JSON.parse(await readFile(join(source, String(volume)), 'utf8'))
      const result = await renderSnapshot(data, style, (proof,info) => verifiedPdf(proof, folios,info.anchors))
      if (result.folios === 'unverified') unverified.push(volume)
      return result.bytes
    })
    return { ...batch, unverified }
  } finally { await rm(source, { force: true, recursive: true }).catch(() => {}) }
}

function register() {
  handle('clipboard-action', (action: unknown) => {
    if (action === 'copy') win.webContents.copy()
    else if (action === 'cut') win.webContents.cut()
    else if (action === 'paste') win.webContents.paste()
    else throw new Error('Invalid clipboard command.')
  })
  handle('startup', () =>
    shelf.locked(async () => {
      const id = await shelf.last()
      if (!id) return {}
      try {
        return { book: await shelf.open(id) }
      } catch {
        return { problem: true }
      }
    }),
  )
  handle('shelf', () => shelf.locked(() => shelf.list()))
  handle('recovery-copy', (id: string) => shelf.locked(async () => {
    const opened = await shelf.recoveryCopy(id, mt('نسخة مستعادة', 'Recovered copy'))
    await shelf.remember(opened.project.id)
    return opened
  }))
  handle('spell-check', (tokens:unknown) => spelling.check(tokens))
  handle('spell-suggest', (token:unknown) => spelling.suggest(token))
  handle('trash-list', () => shelf.locked(() => shelf.trashList()))
  handle('delete-trashed-book', (id: string, confirmation: unknown) =>
    shelf.locked(() => shelf.deleteTrashedBook(id,confirmation)))
  handle('move-book', (id: string, restore: unknown) => shelf.locked(async () => {
    if (typeof restore !== 'boolean') throw new Error('Invalid library command.')
    await shelf.moveBook(id, restore)
  }))
  handle('translation', (id: string, chapter: string) => shelf.locked(() => shelf.translation(id, chapter)))
  handle('translation-ai-models', () => translationJobs.models())
  handle('translation-ai-start', (spec:TranslationRequest) => translationJobs.run(spec, state => {
    if (win && !win.isDestroyed()) win.webContents.send('warraq:translation-ai-progress',state)
  }))
  handle('translation-ai-cancel', () => translationJobs.cancel())
  handle('translation-segments', (id: string, chapter: string) => shelf.locked(() => shelf.translationSegments(id, chapter)))
  handle('translation-segment-save', (id: string, chapter: string, key: string, text: unknown, revision: unknown, reviewed: unknown) =>
    shelf.locked(() => shelf.saveTranslationSegment(id, chapter, key, text, revision, reviewed)))
  handle('translation-export', async (id: string, chapter: string) => {
    const snapshot = await shelf.locked(() => shelf.translationSegments(id, chapter))
    const keys = snapshot.keys.filter(Boolean)
    if (snapshot.clipped || !keys.length || keys.some(key => !snapshot.segments[key]?.reviewed)) throw new Error('Review every current paragraph before export.')
    const dest = await chooseSave('English translation', 'docx', mt('ترجمة إنجليزية', 'English translation'))
    if (!dest) return false
    const rows = keys.flatMap(key => snapshot.segments[key].text.trim().split(/\r?\n/).map(text =>
      new Paragraph({children: [new TextRun({ text, language: {value: 'en-GB'} })]})))
    await atomicWrite(dest, await Packer.toBuffer(new Document({sections: [{children: rows}]})))
    return true
  })
  handle('translation-save', (id: string, chapter: string, text: unknown, revision: unknown, reviewed: unknown) =>
    shelf.locked(() => shelf.saveTranslation(id, chapter, text, revision, reviewed)))
  handle('open', (id: string) =>
    shelf.locked(async () => {
      const b = await shelf.open(id)
      await shelf.remember(id)
      return b
    }),
  )
  handle('read', (id: string, chapter: string) => shelf.locked(() => shelf.chapter(id, chapter)))
  let searchGeneration = 0
  handle('cancel-manuscript-search', () => { searchGeneration++ })
  handle('search-manuscript', (id: string, query: string) => {
    const generation = ++searchGeneration
    return shelf.searchManuscript(id, query, () => searchGeneration === generation)
  })
  let illustrationGeneration = 0
  handle('cancel-illustrations', () => { illustrationGeneration++ })
  handle('illustrations', (id:string) => {
    const generation = ++illustrationGeneration
    return shelf.illustrations(id,()=>generation===illustrationGeneration)
  })
  handle('contents', (id: string) => shelf.locked(() => shelf.contents(id)))
  handle('remove-chapter', (id: string, chapter: string) =>
    shelf.locked(() => shelf.removeChapter(id, chapter)),
  )
  handle('deleted', (id: string) => shelf.locked(() => shelf.deleted(id)))
  handle('undelete', (id: string, token: string) => shelf.locked(() => shelf.undelete(id, token)))

  handle('context-menu', (kind: ContextKind, canCopy: boolean, canDelete: boolean, x: number, y: number, details?: ContextDetails) =>
    new Promise<ContextCommand | undefined>((resolve) => {
      const size = win.getContentBounds()
      const clamp = (n: number, max: number) =>
        Math.min(max, Math.max(0, Math.round(Number.isFinite(n) ? n : 0)))
      const item = (ar: string, en: string, result: ContextCommand, enabled = true): MenuItemConstructorOptions =>
        ({ label: mt(ar, en), enabled, click: () => resolve(result) })
      const separator = { type: 'separator' } as const
      const wc = win.webContents
      const copy = { label: mt('نسخ', 'Copy'), accelerator: 'CmdOrCtrl+C', enabled: canCopy === true, click: () => wc.copy() }
      const group = (ar: string, en: string, submenu: MenuItemConstructorOptions[]): MenuItemConstructorOptions =>
        ({ label: mt(ar, en), submenu })
      const fold = details?.expanded === undefined ? [] : [details.expanded
        ? item('طيّ العناوين', 'Collapse headings', 'fold')
        : item('إظهار العناوين', 'Expand headings', 'fold')]
      const headingTargets = details?.paragraph !== false
      let items: MenuItemConstructorOptions[]
      switch (kind) {
        case 'volume':
          items = [
            details?.expanded
              ? item('طيّ المجلد', 'Collapse volume', 'fold')
              : item('إظهار فصول المجلد', 'Expand volume', 'fold'),
            item('نقل المجلد…', 'Move volume…', 'move-to', details?.moveTo===true),
            item('نقل المجلد إلى أعلى', 'Move volume up', 'move-up', details?.moveUp===true),
            item('نقل المجلد إلى أسفل', 'Move volume down', 'move-down', details?.moveDown===true),
            item('فهرس المحتويات', 'Table of contents', 'contents'),
          ]
          break
        case 'chapter':
          items = [
            item('فتح الفصل', 'Open chapter', 'open'),
            item('معاينة هذا الفصل', 'Read from this chapter', 'preview'),
            ...fold,
            item('إعادة تسمية الفصل…', 'Rename chapter…', 'rename'),
            item('نسخ اسم الفصل', 'Copy chapter title', 'copy-title'),
            item('نقل الفصل…', 'Move chapter…', 'move-to', details?.moveTo===true),
            item('نقل الفصل إلى أعلى', 'Move chapter up', 'move-up', details?.moveUp===true),
            item('نقل الفصل إلى أسفل', 'Move chapter down', 'move-down', details?.moveDown===true),
            item('فهرس المحتويات', 'Table of contents', 'contents'),
            separator,
            item('نقل الفصل إلى المحذوفات…', 'Move chapter to Trash…', 'delete', canDelete === true),
          ]
          break
        case 'heading':
          items = [
            item('انتقال إلى العنوان', 'Go to heading', 'open'),
            item('إعادة تسمية العنوان…', 'Rename heading…', 'rename'),
            item('نسخ اسم العنوان', 'Copy heading title', 'copy-title'),
            item('فهرس المحتويات', 'Table of contents', 'contents'),
            separator,
            item('حذف القسم…', 'Delete subsection…', 'delete', canDelete === true),
          ]
          break
        case 'box':
        case 'picture':
        case 'figure':
        case 'note':
          items = [
            kind === 'picture' ? item('تعديل الصورة…', 'Edit picture…', 'properties') :
            kind === 'figure' ? item('تعديل البيانات وطريقة العرض…', 'Edit data and display…', 'properties') :
            kind === 'note' ? item('تعديل الحاشية…', 'Edit footnote…', 'properties') :
            item('خصائص العنصر…', 'Object properties…', 'properties'),
            kind === 'note' ? item('نسخ نص الحاشية', 'Copy footnote text', 'copy-block') :
            item('نسخ العنصر', 'Copy object', 'copy-block'),
            ...(details?.moveUp !== undefined && details?.moveDown !== undefined ? [
              item('نقل إلى أعلى', 'Move up', 'move-up', details?.moveUp === true),
              item('نقل إلى أسفل', 'Move down', 'move-down', details?.moveDown === true),
            ] : []),
            separator,
            item('حذف من الفصل…', 'Remove from chapter…', 'delete', canDelete === true),
          ]
          break
        case 'editor-text':
        case 'text':
          items = [
            { label: mt('قص', 'Cut'), accelerator: 'CmdOrCtrl+X', enabled: canCopy === true, click: () => wc.cut() },
            copy,
            { label: mt('لصق', 'Paste'), accelerator: 'CmdOrCtrl+V', click: () => wc.paste() },
            { label: mt('لصق كنص عادي', 'Paste as plain text'), accelerator: 'CmdOrCtrl+Shift+V', click: () => wc.pasteAndMatchStyle() },
            separator,
            { label: mt('تحديد الكل', 'Select all'), accelerator: 'CmdOrCtrl+A', click: () => wc.selectAll() },
            ...(kind === 'editor-text' ? [
              separator,
              group('تنسيق النص', 'Text formatting', [
                item('غامق','Bold','bold'), item('مائل','Italic','italic'), item('تسطير','Underline','underline'),
              ]),
              group('الفقرة', 'Paragraph', [
                item('عنوان فرعي ٢','Apply Heading 2','heading-2', headingTargets),
                item('عنوان فرعي ٣','Apply Heading 3','heading-3', headingTargets),
                item('عنوان فرعي ٤','Apply Heading 4','heading-4', headingTargets),
                item('عنوان وصفي','Apply Subtitle','subtitle',headingTargets),
                item('اقتباس مُبرز','Format as Pull Quote','pull-quote',headingTargets),
                item('إضافة عنوان…','Insert heading…','subheading',headingTargets), separator,
                item('تعداد نقطي','Bullets','bullet', headingTargets), item('تعداد رقمي','Numbering','numbered', headingTargets), separator,
                item('مسافة بادئة للسطر الأول','First-line indent','first-line-indent',headingTargets),
                item('من اليمين إلى اليسار','Right to left','rtl'),
                item('من اليسار إلى اليمين','Left to right','ltr'),
              ]),
              group('إدراج', 'Insert', [
                item('القرآن…','Qur’an…','insert-quran'),
                item('السنة…','Sunnah…','sunnah'),
                item('مكتبة الكتب…','Book library…','sources'),
                item('اقتباس…','Quotation…','insert-quote'),
                group('إدراج حاشية','Insert footnote',[
                  item('حاشية رقمية…','Numbered note…','new-note'),item('ملاحظة مترجم · T','Translator’s note · T','note-T'),
                  item('إيضاح · E','Explanation · E','note-E'),item('مرجع · R','Reference · R','note-R'),
                ]),
                item('فاصل صفحات','Page break','page-break'),
              ]),
              item('بحث في الكتاب','Find in book','find'),
            ] : []),
          ]
          break
        case 'reader':
          items = [
            ...(canCopy === true ? [copy, separator] : []),
            item('فهرس المحتويات', 'Table of contents', 'contents'),
            item('معاينة الصفحات', 'Page proof', 'page-proof'),
          ]
          break
        case 'read':
          if (canCopy !== true) { resolve(undefined); return }
          items = [copy]
          break
        default: resolve(undefined); return
      }
      Menu.buildFromTemplate(items).popup({ window: win, x: clamp(x, size.width), y: clamp(y, size.height),
        callback: () => resolve(undefined) })
    })
  )
  handle('shamela-search', (query: unknown) => shamelaLibrary.search(query))
  handle('search-quran', (q: unknown, skip?: unknown) => corpora.searchQuran(q,skip))
  handle('shamela-edition', (token: unknown, phrase: unknown) => shamelaLibrary.searchEdition(token,phrase))
  handle('shamela-link', (url: unknown) => shamelaLibrary.pageLink(url))
  handle('shamela-more', () => shamelaLibrary.search(undefined, true))
  handle('shamela-page', (book: unknown, page: unknown, continuation?: unknown) => shamelaLibrary.page(book, page, continuation))
  handle('shamela-quote', (token: unknown, start: unknown, end: unknown) => shamelaLibrary.quote(token, start, end))
  handle('shamela-cancel', () => shamelaLibrary.cancel())
  handle('copy-title', (s: unknown) => {
    if (typeof s !== 'string' || s.length > 100_000) throw new Error('Invalid copied text.')
    clipboard.writeText(s)
  })
  handle('menu-language', (lang: unknown) => {
    if (lang !== 'ar' && lang !== 'en') throw new Error('Invalid interface language.')
    menuLanguage = lang
    menu()
  })
  handle('reload-interface', () => { setTimeout(() => { if (!win.isDestroyed() && !closing) win.webContents.reload() }, 30) })
  handle('save', (p: Project, c: Section[]) =>
    shelf.locked(async () => {
      if (!Array.isArray(c) || c.length > 2000) throw new Error('Invalid chapter changes.')
      await corpora.verify(c)
      const project = await shelf.save(p, c)
      await shelf.remember(project.id).catch(() => {})
      return project
    }),
  )
  handle('sample', (kind: unknown) =>
    shelf.locked(async () => {
      if (kind !== 'manuscript' && kind !== 'performance') throw new Error('Unknown example.')
      const bundle = kind === 'manuscript' ? await manuscriptSample(corpora) : performanceSample()
      const p = await shelf.restore(bundle)
      await shelf.remember(p.id)
      return shelf.open(p.id)
    }),
  )
  handle('image-data', (ref: Raster) =>
    shelf.locked(async () => {
      const a = await shelf.asset(checkRaster(ref))
      return 'data:' + a.mime + ';base64,' + a.data
    }),
  )
  handle('choose-image', async () => {
    const open = await dialog.showOpenDialog(win, {
      title: mt('اختر صورة أو غلافًا', "Choose a picture or cover"),
      properties: ['openFile'],
      filters: [{ name: 'PNG / JPEG', extensions: ['png', 'jpeg', 'jpg'] }],
    })
    if (open.canceled) return
    const bytes = await limitedRead(open.filePaths[0], 24 * 1024 * 1024)
    const usePng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    const useJpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    if (!usePng && !useJpeg) throw new Error('Only PNG and JPEG can be imported.')
    let img = nativeImage.createFromBuffer(bytes)
    if (img.isEmpty()) throw new Error('Unsupported image.')
    const raster = img.getSize()
    if (!raster.width || !raster.height || raster.width * raster.height > 70_000_000)
      throw new Error('Image too large.')
    if (Math.max(raster.width, raster.height) > 1800)
      img = img.resize(
        raster.width >= raster.height ? { width: 1800, quality: 'best' } : { height: 1800, quality: 'best' },
      )
    const size = img.getSize()
    const image = rasterAsset(
      usePng ? img.toPNG() : img.toJPEG(93),
      usePng ? 'image/png' : 'image/jpeg',
      size.width,
      size.height,
    )
    return shelf.locked(() => shelf.putAsset(image))
  })
  handle('backup', (id: string) =>
    whileExporting(async () => {
      const p = await shelf.locked(async () => (await shelf.open(id)).project)
      const output = await chooseSave(p.title + '.warraq', 'json', mt('نسخة احتياطية من ورّاق', "Warraq project backup"))
      if (!output) return false
      // Take a snapshot once; continue unrelated saves while the worker serializes it.
      const b = await shelf.locked(() => shelf.bundle(id))
      const bytes = await workerOutput('backup', b)
      if (bytes.length > projectLimit) throw new Error('Backup exceeds supported size.')
      await atomicWrite(output, bytes)
      return true
    }),
  )
  let importing: { controller: AbortController; committing: boolean } | undefined
  handle('cancel-document-import', () => {
    if (!importing || importing.committing) return false
    importing.controller.abort()
    return true
  })
  handle('import-document', async () => {
    if (importing) return
    const job = { controller: new AbortController(), committing: false }
    importing = job
    const report = (progress: import('../src/import-contract.ts').ImportProgress) => {
      if (!win?.isDestroyed()) win?.webContents.send('warraq:document-import-progress', progress)
    }
    try {
      const selected = await dialog.showOpenDialog(win, {
        title: mt('استيراد Word أو PDF إلى كتاب جديد', 'Import Word or PDF as a new book'),
        properties: ['openFile'],
        filters: [{ name: mt('ملف Word أو PDF', 'Word or PDF file'), extensions: ['docx','pdf'] }],
      })
      if (selected.canceled || !selected.filePaths[0] || job.controller.signal.aborted) return
      const draft = await loadDraft(selected.filePaths[0], job.controller.signal, report)
      if (!draft || job.controller.signal.aborted) return
      const {bundle, warnings, pages, review} = draft
      return shelf.locked(async () => {
        if (job.controller.signal.aborted) return
        job.committing = true
        report({stage:'saving'})
        const project = await shelf.restore(bundle)
        await shelf.remember(project.id)
        return { opened:await shelf.open(project.id), warnings, pages, review }
      })
    } finally { importing = undefined }
  })
  handle('restore', async () => {
    const opened = await dialog.showOpenDialog(win, {
      title: mt('فتح نسخة ورّاق', "Restore Warraq backup"),
      properties: ['openFile'],
      filters: [{ name: mt('نسخة ورّاق', "Warraq backup"), extensions: ['json'] }],
    })
    if (opened.canceled) return
    const bundle = readProjectBackup((await limitedRead(opened.filePaths[0], projectLimit)).toString())
    await corpora.verify(bundle.sections)
    return shelf.locked(async () => {
      const p = await shelf.restore(bundle)
      await shelf.remember(p.id)
      return shelf.open(p.id)
    })
  })

  handle('word', (id: string, scope: unknown, style: unknown) => whileExporting(async () => {
    const request = await outputRequest(id, scope)
    const path = await chooseSave(request.title, 'docx', mt('ملف Word', 'Word document'))
    if (!path) return false
    const data = await outputSnapshot(id, scope)
    const bytes = await workerOutput('word', { ...data, style: citationStyle(style) })
    await atomicWrite(path, bytes)
    return true
  }))
  handle('pdf', (id: string, scope: unknown, style: unknown, folios: unknown) => whileExporting(async () => {
    const request = await outputRequest(id, scope)
    const path = await chooseSave(request.title, 'pdf', mt('ملف PDF', 'PDF document'))
    if (!path) return undefined
    return renderOutput(id, scope, style, async (proof,info) => {
      const result = await verifiedPdf(proof, folios,info.anchors)
      await atomicWrite(path, result.bytes)
      return result.folios
    })
  }))
  handle('pdf-volumes', (id: string, style: unknown, folios: unknown) => whileExporting(() => splitVolumes(id, style, folios)))
  async function pageSnapshot(id:string,scope:OutputScope) {
    const data=await outputSnapshot(id,scope)
    if (scope.kind==='chapter') data.project={...data.project,layout:{...data.project.layout,cover:false,toc:false}}
    return data
  }
  handle('page-proof', (id: string, scope: OutputScope, style: unknown, folios: unknown): Promise<ProofPdf> => whileExporting(async () => {
    const data=await pageSnapshot(id,scope)
    return renderSnapshot(data,style,async(proof,info)=>{
      const result=await verifiedPdf(proof,folios,info.anchors)
      if (result.bytes.length>36*1024*1024) throw new Error('Proof size limit. Choose a chapter or volume.')
      return {data:new Uint8Array(result.bytes),folios:result.folios,hasContents:data.project.layout.toc,hasSourceAcknowledgements:info.acknowledgements}
    })
  }))
  handle('save-proof-range', (id:string,scope:OutputScope,style:unknown,folios:unknown,range:unknown,expected:unknown):Promise<PdfRangeSave|undefined> =>
    whileExporting(async()=>{
      if (typeof expected!=='number'||!Number.isInteger(expected)||expected<1||expected>folioLimits.pages) throw Error('Invalid preview page count.')
      const requested=pageSpans(range,expected)
      const data=await pageSnapshot(id,scope)
      const title=data.project.title
      return renderSnapshot(data,style,async (proof,info)=>{
        const complete=await verifiedPdf(proof,folios,info.anchors)
        const inspected=await proofCount(complete.bytes,info.acknowledgements)
        if (inspected.count!==expected) throw Error('The page proof changed. Refresh it before choosing pages.')
        const ack=inspected.acknowledgementPage
        const additional=ack&&!requested.some(s=>s.first<=ack&&s.last>=ack)?1:0
        const ranges=additional?unionSpans([...requested,{first:ack,last:ack}]):requested
        const selection=rangeText(ranges), pages=rangeLength(ranges)
        const bytes=pages===inspected.count?complete.bytes:await pdfBytes(proof,selection)
        if ((await proofCount(bytes,info.acknowledgements)).count!==pages)
          throw Error('Could not verify the requested PDF range.')
        const filename=title+' - '+rangeText(requested)
        const path=await chooseSave(filename,'pdf',mt('الأوراق المختارة (PDF)','Selected sheets (PDF)'))
        if (!path) return undefined
        await atomicWrite(path,bytes)
        return {filename,pages,acknowledgementPages:additional}
      })
    }),
  )
  handle('print', (id: string, scope: unknown, style: unknown) => whileExporting(() =>
    renderOutput(id, scope, style, (proof,info) => new Promise<boolean>((ok, fail) => {
      if (info.anchors.length) { fail(Error('PAGE_NOTE_LAYOUT: Print the verified PDF to keep its same-page typed notes.')); return }
      proof.print({ printBackground: true, silent: false }, (success, reason) => {
        if (!success && reason && !/cancel/i.test(reason)) fail(new Error(reason))
        else ok(success)
      })
    }))
  ))
  handle('surahs', () => corpora.surahs())
  handle('surah', (index: number) => corpora.surah(index))
  handle('source-search', (kind: SourceKind, query: string, book?: string, skip?: number, filter?: SourceFilter) =>
    kind === 'local' ? localBooks.search(query, book ?? '', skip ?? 0) : corpora.search(kind, query, book, skip, filter),
  )
  handle('source-detail', (kind: SourceKind, id: string) => kind === 'local' ? localBooks.detail(id) : corpora.detail(kind, id))
  handle('local-editions', () => localBooks.editions())
  handle('remove-local-book', (id: string) => shelf.locked(() => localBooks.remove(id)))
  handle('cancel-book-folder', () => folderScan?.abort())
  handle('import-book-folder', async () => {
    if (folderScan) return
    const scan = folderScan = new AbortController()
    try {
      const picked = await dialog.showOpenDialog(win, {
        title: mt('اختر مجلد الكتب النصية', 'Choose a folder of plain-text books'),
        properties: ['openDirectory'],
      })
      if (!scan.signal.aborted && !picked.canceled && picked.filePaths[0])
        return await shelf.locked(() => localBooks.addFolder(picked.filePaths[0], scan.signal))
    } catch (error) {
      if (!scan.signal.aborted) throw error
    } finally { if (folderScan === scan) folderScan = undefined }
  })
  handle('import-local-book', async (attribution: unknown) => {
    const picker = await dialog.showOpenDialog(win, {
      title: mt('اختيار كتاب نصّي', 'Choose a plain-text book'),
      properties: ['openFile'],
      filters: [{ name: 'Plain text', extensions: ['txt'] }],
    })
    if (picker.canceled || !picker.filePaths[0]) return undefined
    const bytes = await limitedRead(picker.filePaths[0], localBookLimit)
    const text = decodeBookText(bytes)
    return shelf.locked(() => localBooks.add(text, attribution))
  })
  handle('add-personal', (value: unknown) => shelf.locked(() => corpora.addPersonal(value)))
  handle('import-personal', async (attribution?: unknown) => {
    const picker = await dialog.showOpenDialog(win, {
      title: mt('استيراد مجموعة اقتباسات', "Import quotation collection"),
      properties: ['openFile'],
      filters: attribution === undefined ? [{ name: 'Warraq quotes', extensions: ['json'] }] : [{ name: 'UTF-8 text', extensions: ['txt'] }],
    })
    if (picker.canceled) return undefined
    if (attribution !== undefined) {
      const utf8 = new TextDecoder('utf-8', { fatal: true })
      const content = utf8.decode(await limitedRead(picker.filePaths[0], 1024 * 1024))
      return shelf.locked(() => corpora.importPersonalText(content, attribution))
    }
    const value = JSON.parse((await limitedRead(picker.filePaths[0], 6 * 1024 * 1024)).toString())
    return shelf.locked(() => corpora.importPersonal(value))
  })
  handle('export-personal', async () => {
    const file = await chooseSave('Warraq-Quotes', 'json', mt('نسخة مكتبتي من الاقتباسات', "My quotations backup"))
    if (!file) return false
    const b = await corpora.personalPack()
    await atomicWrite(file, JSON.stringify(b, null, 2))
    return true
  })
  handle('source-link', (site: keyof typeof sourceSites) => {
    if (!Object.hasOwn(sourceSites, site)) throw new Error('Unknown source link.')
    return shell.openExternal(sourceSites[site])
  })
  handle('close-ready', (saved: boolean) => finishClose(saved === true))
}
async function finishClose(saved: boolean) {
  if (!closing || closeApproved) return
  clearTimeout(closeTimer)
  if (exporting || !saved) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['البقاء في ورّاق', 'الخروج'],
      defaultId: 0,
      cancelId: 0,
      message: exporting ? 'هناك عملية تصدير جارية.' : 'تعذّر إنهاء الحفظ.',
      detail: 'إن خرجت الآن فقد تفقد العمل غير المحفوظ.',
    })
    if (response === 0) {
      closing = false
      return
    }
  }
  closeApproved = true
  win.close()
}
function launch() {
  const iconPath = join(__dirname, 'icon.png')
  win = new BrowserWindow({
    width: 1360,
    height: 920,
    minWidth: 760,
    minHeight: 550,
    backgroundColor: '#f2f2ed',
    title: 'Warraq | ورّاق',
    icon: iconPath,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: test,
    },
  })
  win.once('ready-to-show', () => win.show())
  win.on('close', (e) => {
    spelling.close()
    translationJobs?.cancel()
    shamelaLibrary.cancel()
    folderScan?.abort()
    if (closeApproved) return
    e.preventDefault()
    if (closing) return
    closing = true
    win.webContents.send('warraq:close')
    closeTimer = setTimeout(() => void finishClose(false), 8000)
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
  win.webContents.on('context-menu', (event) => event.preventDefault())
  void win.loadFile(ui)
}
// The integration harness uses a fresh, isolated profile for every run.
if (!test && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (_details, done) => done({ cancel: true }),
    )
    shelf = new Shelf(join(app.getPath('userData'), 'manuscripts-v2'))
    translationJobs = new TranslationJobs(shelf)
    corpora = new Corpora(join(__dirname, 'corpus'), shelf.root)
    localBooks = new LocalBooks(app.getPath('userData'))
    register()
    menu()
    launch()
  })
}
