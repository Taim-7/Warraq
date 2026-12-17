import { resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

export async function launch(profile, options = {}) {
  const args = ['.']
  if (process.platform === 'linux' && (process.env.WARRAQ_HEADLESS === '1' || !process.env.DISPLAY))
    args.push('--ozone-platform=headless', '--disable-gpu')
  const app = await electron.launch({
    args,
    env: { ...process.env, WARRAQ_TEST: '1', WARRAQ_TEST_PROFILE: resolve(profile) },
    timeout: 18000,
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  if (options.throwConsole)
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
  return { app, page, errors }
}
export async function stop(app) {
  if (!app) return
  const process = app.process()
  if (process.exitCode !== null || process.signalCode) return
  const ended = new Promise((resolve) => process.once('exit', resolve))
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
    let t
    try {
      await Promise.race([
        ended,
        new Promise((_, reject) => {
          t = setTimeout(() => reject(new Error('App failed to close gracefully')), 9000)
        }),
      ])
    } finally {
      clearTimeout(t)
    }
  } catch (error) {
    process.kill()
    throw error
  }
}
