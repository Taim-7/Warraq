import type { ElectronApplication, Page } from 'playwright-core'
export function launch(
  profile: string,
  options?: { throwConsole?: boolean },
): Promise<{ app: ElectronApplication; page: Page; errors: string[] }>
export function stop(app?: ElectronApplication): Promise<void>
