/** Launches the system browser without invoking non-Web OS protocol handlers. */
import { shell } from 'electron'

/**
 * Open an HTTP(S) URL without embedded credentials.
 * @param url - Untrusted destination from a renderer or service.
 * @param approvedOrigin - When provided, require HTTPS on precisely this origin.
 * @returns Whether the OS accepted the request; invalid URLs and launch failures return false.
 */
export async function openExternalUrl(url: string, approvedOrigin?: string): Promise<boolean> {
  const destination = URL.parse(url)
  if (destination === null || (destination.protocol !== 'https:' && destination.protocol !== 'http:')
    || destination.username !== '' || destination.password !== ''
    || (approvedOrigin !== undefined && (destination.protocol !== 'https:' || destination.origin !== approvedOrigin))) return false
  try {
    await shell.openExternal(destination.href)
    return true
  } catch {
    return false
  }
}
