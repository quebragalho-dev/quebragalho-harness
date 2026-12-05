/** Package terminal launch scripts that reuse the installed Electron runtime. */

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { desktopProductName } from '@deepseek-ai/dsh-desktop-publisher/desktop-product-names.mjs'

/**
 * Write the platform launcher using the packaged executable name from the Desktop manifest.
 * @param destination - Physical runtime/cli directory prepared for the application.
 * @param platform - Target Desktop operating system.
 */
export function prepareDesktopCli(destination: string, platform: 'darwin' | 'win32'): void {
  const name = platform === 'win32' ? 'dsh.cmd' : 'dsh'
  const command = join(destination, 'bin', name)
  mkdirSync(join(destination, 'bin'), { recursive: true })
  const template = readFileSync(join(import.meta.dirname, '..', 'cli', name), 'utf8')
  writeFileSync(command, template.replace('@DESKTOP_PRODUCT_NAME@', desktopProductName))
  if (platform === 'darwin') chmodSync(command, 0o755)
}
