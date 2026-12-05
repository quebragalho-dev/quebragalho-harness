/** Read the issue tracker URL used in Desktop plugin guidance. */

import { readFileSync } from 'node:fs'

/**
 * Read the configured issue tracker from the installed Host manifest.
 * @param installAnchor - Path to the installed Host package.json.
 * @returns The issue tracker HTTPS URL.
 * @throws If the manifest cannot be read or `dsh.issueUrl` is missing or invalid.
 */
export function readDesktopIssueUrl(installAnchor: string): string {
  const manifest: unknown = JSON.parse(readFileSync(installAnchor, 'utf8'))
  const dsh = typeof manifest === 'object' && manifest !== null && 'dsh' in manifest ? manifest.dsh : undefined
  const value = typeof dsh === 'object' && dsh !== null && 'issueUrl' in dsh ? dsh.issueUrl : undefined
  const issueUrl = typeof value === 'string' ? URL.parse(value) : null
  if (issueUrl?.protocol !== 'https:') {
    throw new Error(`Desktop Host manifest ${installAnchor}: dsh.issueUrl must be an HTTPS URL string`)
  }
  return issueUrl.href
}
