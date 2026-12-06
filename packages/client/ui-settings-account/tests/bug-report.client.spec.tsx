// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { buildBugReportUrl } from '../src/client/bug-report-url.ts'
import { BugReportDialog } from '../src/client/BugReportDialog.tsx'
import { en, type AccountKey } from '../src/client/locales.ts'

afterEach(cleanup)

describe('Desktop bug report', () => {
  it('requires a title and description before forwarding the draft', () => {
    const submit = vi.fn()
    render(<BugReportDialog {...({} as GlobalStandardProps)} useBugReport={selector => selector({ open: true, seq: 1 })}
      close={() => {}} submit={submit} t={key => en[key as AccountKey]} />)
    const button = screen.getByRole('button', { name: en.bugReportSubmit })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText(en.bugReportTitleLabel), { target: { value: 'Composer does not send' } })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText(en.bugReportDescriptionLabel), { target: { value: 'Enter never submits the draft.' } })
    expect(button.hasAttribute('disabled')).toBe(false)
    fireEvent.click(button)
    expect(submit).toHaveBeenCalledWith({ title: 'Composer does not send', description: 'Enter never submits the draft.' })
  })

  it('builds a GitHub issue URL with only the draft, app version, and sanitized device metadata', () => {
    const url = new URL(buildBugReportUrl({
      title: 'Composer does not send',
      description: 'Enter never submits the draft.',
      version: '0.2.3-alpha.3.qg.1',
      deviceInfo: 'platform=darwin; os=15.6; app_arch=arm64',
    }))
    expect(url.origin).toBe('https://github.com')
    expect(url.pathname).toBe('/quebragalho-dev/quebragalho-harness/issues/new')
    expect(url.searchParams.get('title')).toBe('Composer does not send')
    const body = url.searchParams.get('body') ?? ''
    expect(body).toContain('Enter never submits the draft.')
    expect(body).toContain('App version: 0.2.3-alpha.3.qg.1')
    expect(body).toContain('Device: platform=darwin; os=15.6; app_arch=arm64')
    expect(body).not.toContain('qg-sk-')
    expect(body).not.toContain('/Users/')
    expect(body).not.toContain('session')
  })
})
