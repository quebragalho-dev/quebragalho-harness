/** GitHub issue URL construction for Desktop bug reports. */

/** Public issue form owned by the QG Harness project. */
export const BUG_REPORT_ISSUE_URL = 'https://github.com/quebragalho-dev/quebragalho-harness/issues/new'

/** User-authored bug report draft. */
export interface BugReportDraft {
  readonly title: string
  readonly description: string
}

/** Draft plus metadata safe to prefill in a public issue. */
export interface BugReportEnvironment extends BugReportDraft {
  readonly version: string | undefined
  /** Sanitized Desktop device description; never a path, account value, hostname, or serial number. */
  readonly deviceInfo: string
}

/**
 * Build the browser-confirmed issue URL. The body carries only the user's draft,
 * the application version, and Desktop's sanitized device description; account,
 * credential, session, and path values are never added here.
 * @param report - title and description typed by the user, plus public build and machine metadata.
 * @returns the pre-filled GitHub new-issue URL.
 */
export function buildBugReportUrl(report: BugReportEnvironment): string {
  const url = new URL(BUG_REPORT_ISSUE_URL)
  url.searchParams.set('title', report.title.trim())
  url.searchParams.set('body', [
    report.description.trim(),
    '',
    '---',
    `App version: ${report.version ?? 'unknown'}`,
    `Device: ${report.deviceInfo || 'unavailable'}`,
  ].join('\n'))
  return url.href
}
