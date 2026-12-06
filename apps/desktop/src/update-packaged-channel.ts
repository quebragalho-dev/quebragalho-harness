/** Packaged update channel sealed into app-update.yml by electron-builder at packaging time. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { load } from 'js-yaml'
import type { DesktopUpdateChannel } from './update-channel.ts'

/**
 * Read the update channel this App was packaged with.
 * @param resourcesPath - Electron process.resourcesPath holding app-update.yml in packaged builds.
 * @returns The packaged channel; `stable` when no packaged configuration exists (development and unsigned builds).
 * Invalid or unreadable configurations fall back to `stable`; electron-updater reports the same file's failure independently.
 */
export async function readPackagedUpdateChannel(resourcesPath: string): Promise<DesktopUpdateChannel> {
  let raw: string
  try { raw = await readFile(join(resourcesPath, 'app-update.yml'), 'utf8') } catch (error) {
    // A missing file is the normal development and unsigned-build case; anything worse also leaves
    // electron-updater without a configuration, which surfaces through its own update-check failure.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('desktop updates: cannot read packaged channel', error)
    return 'stable'
  }
  let parsed: unknown
  try { parsed = load(raw) } catch (error) {
    console.error('desktop updates: cannot parse packaged channel', error)
    return 'stable'
  }
  if (typeof parsed === 'object' && parsed !== null && (parsed as { channel?: unknown }).channel === 'nightly') return 'nightly'
  return 'stable'
}
