// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { DesktopReadyCard } from '../src/client/DesktopUpdateIndicator.tsx'
import { en } from '../src/client/locales.ts'
import type { DesktopUpdateView } from '../src/types.ts'

afterEach(cleanup)

const messages: Readonly<Record<string, string>> = en
const t: PropsLocale<'settings'>['t'] = (key, params) => Object.entries(params ?? {})
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), messages[key] ?? key)

it('shows only a downloaded update and opens the existing shell action', () => {
  let state: DesktopUpdateView = { failed: false, opening: false, presentation: { phase: 'downloading', version: '1.2.0' } }
  const useDesktopUpdate = <T,>(select: (value: DesktopUpdateView) => T): T => select(state)
  const openDesktopUpdate = vi.fn()
  const view = render(<DesktopReadyCard wide useDesktopUpdate={useDesktopUpdate} openDesktopUpdate={openDesktopUpdate} t={t} />)
  expect(screen.queryByRole('status')).toBeNull()
  state = { failed: false, opening: false, presentation: { phase: 'ready', version: '1.2.0' } }
  view.rerender(<DesktopReadyCard wide useDesktopUpdate={useDesktopUpdate} openDesktopUpdate={openDesktopUpdate} t={t} />)
  expect(screen.getByRole('status').textContent).toContain('Update ready')
  expect(screen.getByRole('status').textContent).toContain('Version 1.2.0')
  fireEvent.click(screen.getByRole('button', { name: 'Install and restart' }))
  expect(openDesktopUpdate).toHaveBeenCalledOnce()
  state = { ...state, failed: true }
  view.rerender(<DesktopReadyCard wide useDesktopUpdate={useDesktopUpdate} openDesktopUpdate={openDesktopUpdate} t={t} />)
  expect(screen.getByRole('button', { name: 'Retry update' })).toBeTruthy()
  view.rerender(<DesktopReadyCard wide={false} useDesktopUpdate={useDesktopUpdate} openDesktopUpdate={openDesktopUpdate} t={t} />)
  expect(screen.queryByRole('status')).toBeNull()
})
