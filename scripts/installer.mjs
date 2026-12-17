import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const { version } = JSON.parse(await readFile('package.json','utf8'))
if (typeof version !== 'string' || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/u.test(version) ||
    version.split('.').some(part => Number(part) > 65535))
  throw new Error('Set a three-part Windows release version in package.json.')
const bundle = 'dist/windows/Warraq-win32-x64'
const commands = []
async function files(dir, path = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    // This reads our packaging output only. Refuse unusual names before generating commands.
    if (!/^[A-Za-z0-9_. -]+$/.test(entry.name)) throw new Error('Unexpected application file name.')
    const relative = path + '\\' + entry.name
    if (entry.isDirectory()) {
      await files(join(dir, entry.name), relative)
      commands.push('RMDir "$INSTDIR' + relative + '"')
    } else if (entry.isFile()) commands.push('Delete "$INSTDIR' + relative + '"')
    else throw new Error('Unexpected application file type.')
  }
}
await files(bundle)
await writeFile('dist/uninstall-files.nsh', commands.join('\n') + '\n')
const tool =
  process.env.MAKENSIS ||
  (process.platform === 'win32'
    ? join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'NSIS', 'makensis.exe')
    : 'makensis')
const flag = process.platform === 'win32' ? '/' : '-'
execFileSync(tool, [flag + 'NOCD', flag + 'DWARRAQ_VERSION=' + version, 'desktop/installer.nsi'], {
  stdio: 'inherit',
})
console.log('Setup ', (await stat('dist/Warraq-Setup-x64.exe')).size, 'bytes')
