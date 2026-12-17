import { packager } from '@electron/packager'
import { readFile, copyFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'

const spec = JSON.parse(await readFile('package.json', 'utf8'))
const out = 'dist/windows'
await mkdir(out, { recursive: true })
const [dir] = await packager({
  dir: 'dist/app',
  out,
  name: 'Warraq',
  executableName: 'Warraq',
  platform: 'win32',
  arch: 'x64',
  electronVersion: spec.devDependencies.electron,
  asar: true,
  prune: false,
  overwrite: true,
  appVersion: spec.version,
  // On a Windows builder rcedit can use the project's icon. Cross builds still have the runtime window icon.
  ...(process.platform === 'win32' ? { icon: resolve('dist/warraq.ico') } : {}),
})
await copyFile('docs/START.txt', join(dir, 'Start-here.txt'))
await copyFile('dist/warraq.ico', join(dir, 'Warraq.ico'))
console.log(dir)
