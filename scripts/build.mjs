import { build } from 'esbuild'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { iconFiles } from './icon.mjs'
import { prepareCorpus } from './corpus.mjs'
import { prepareSpelling } from './spelling-assets.mjs'
import { copyImportRuntime } from './import-runtime.mjs'
import { createHash } from 'node:crypto'

const read = (name) => readFile(name, 'utf8')
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Renderer resources are local. No CDN, HTTP server, service worker, or account.
async function bundle() {
  const output = await build({
    entryPoints: ['src/main.ts'],
    format: 'iife',
    bundle: true,
    minify: true,
    target: 'es2022',
    legalComments: 'inline',
    write: false,
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'offline-pdf-proof', setup(b) {
      b.onResolve({ filter: /^warraq-proof-worker$/ }, () => ({ path: 'proof-worker', namespace: 'warraq-offline' }))
      b.onLoad({ filter: /^proof-worker$/, namespace: 'warraq-offline' }, async () => ({
        contents: await read('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), loader: 'text',
      }))
    } }],
  })
  const js = output.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  const fonts = []
  for (const [id, name] of [
    ['amiri', 'Amiri'],
    ['ibm-plex-sans-arabic', 'IBM Plex Sans Arabic'],
    ['noto-naskh-arabic', 'Noto Naskh Arabic'],
  ]) {
    for (const weight of [400, 700]) {
      const path = `node_modules/@fontsource/${id}/files/${id}-arabic-${weight}-normal.woff2`
      const encoded = (await readFile(path)).toString('base64')
      fonts.push(
        `@font-face{font-family:"${name}";font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${encoded}) format("woff2")}`,
      )
    }
  }
  const notices = new Map()
  const { packages } = JSON.parse(await read('package-lock.json'))
  for (const [path, manifest] of Object.entries(packages)) {
    if (!path || manifest.dev || path.startsWith('node_modules/@napi-rs/')) continue
    const file = (await readdir(path)).find((f) => /^(license|licence|copying)(\..*)?$/i.test(f))
    const fallbacks = {'saxes@6.0.0':'licenses/saxes-6.0.0.txt','emscripten-wasm-loader@3.0.3':'licenses/emscripten-wasm-loader-3.0.3.txt'}
    const fallback = fallbacks[path.slice('node_modules/'.length)+'@'+manifest.version]
    if (!file && !fallback) throw new Error('Missing package license: ' + path)
    const text = (await read(file ? path + '/' + file : fallback)).trim()
    if (!notices.has(text)) notices.set(text, [])
    notices.get(text).push(path.slice('node_modules/'.length) + '@' + manifest.version)
  }
  const licenseText = [...notices]
    .map(([text, names]) => names.join(', ') + '\n\n' + text)
    .join('\n\n────────────────\n\n') + '\n\n────────────────\n\n' + spellingNotice
  const checksum = createHash('sha256').update(js).digest('base64')
  const html = (await read('src/shell.html'))
    .replace('__HASH__', checksum)
    .replace('__WARRAQ_VERSION__', esc(config.version))
    .replace('__CSS__', () => fonts.join('\n') + css)
    .replace('__LICENSES__', () => esc(licenseText))
    .replace('__SCRIPT__', () => js)
  await mkdir('dist/app', { recursive: true })
  await writeFile('dist/app/index.html', html)
  await writeFile('dist/app/proof.css', fonts.join('\n') + proof)
  console.log('Desktop renderer  ' + (Buffer.byteLength(html) / 1024).toFixed(1) + ' KiB')
  return html
}
const config = JSON.parse(await read('package.json'))
const proof = await read('src/proof.css')
const css = (await read('src/style.css')) + '\n' + proof
const spellingNotice = await prepareSpelling('dist/app/spelling')
await bundle()
await build({
  entryPoints: { main: 'desktop/main.ts', preload: 'desktop/preload.ts', worker: 'desktop/worker.ts', 'import-worker': 'desktop/import-worker.ts', 'spelling-worker':'desktop/spelling-worker.ts' },
  outdir: 'dist/app',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  legalComments: 'inline',
  minify: false,
})
await writeFile(
  'dist/app/package.json',
  JSON.stringify({
    name: config.name,
    version: config.version,
    main: 'main.cjs',
    productName: config.productName,
    description: 'Arabic-first offline book authoring',
  }),
)
await Promise.all([iconFiles(), prepareCorpus('dist/app/corpus'), copyImportRuntime()])
