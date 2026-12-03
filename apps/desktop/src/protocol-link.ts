/** Parse links delivered by the operating system, not the renderer scheme. */

/** System protocol registered for Desktop activation. */
export const DESKTOP_LINK_SCHEME = 'qg-desktop'

/**
 * Recognize only the activation URL, with an optional trailing slash and no payload.
 * @param url - URL supplied by the operating system.
 * @returns The open action, or undefined for any other URL.
 */
export function parseDesktopLink(url: string): { kind: 'open' } | undefined {
  const openUrl = `${DESKTOP_LINK_SCHEME}://open`
  return url === openUrl || url === `${openUrl}/` ? { kind: 'open' } : undefined
}
