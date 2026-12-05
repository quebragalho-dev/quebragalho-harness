// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Welcome } from '../src/client/WelcomePage.tsx'
import { resolveDesktopLocale } from '../src/locale.ts'
import type { WelcomeState } from '../src/welcome-api.ts'

afterEach(cleanup)

function mount(language = 'en') {
  const stop = vi.fn()
  let listener: ((state: WelcomeState) => void) | undefined
  const api = {
    ...resolveDesktopLocale(language),
    onAccountState: (receive: (state: WelcomeState) => void) => { listener = receive; return stop },
    startSignIn: vi.fn(() => Promise.resolve()),
    cancelSignIn: vi.fn(() => Promise.resolve()),
    openBrowser: vi.fn(() => Promise.resolve(true)),
    openCreateAccount: vi.fn(() => Promise.resolve(true)),
  }
  const { unmount } = render(<Welcome api={api} />)
  return { api, stop, unmount, publish: (state: WelcomeState) => { act(() => listener?.(state)) } }
}

const challenge = { userCode: 'QG-TEST', verificationUri: 'https://app.quebragalho.dev/connect' }

it.each(['en', 'zh-CN'])('shows the %s entry without a key field or bypass', async (language) => {
  mount(language)
  expect(document.documentElement.lang).toBe(language)
  expect(document.querySelector('input')).toBeNull()
  const view = [document.title, screen.getByRole('img').getAttribute('alt'), screen.getByRole('heading').textContent,
    document.querySelector('#welcome-description')?.textContent, ...screen.getAllByRole('button').map(button => button.textContent), '',
  ].join('\n')
  await expect(view).toMatchFileSnapshot(`./expected/welcome/${language}.expected.txt`)
})

it('opens the QG account creation link through the native external opener', () => {
  const view = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
  expect(view.api.openCreateAccount).toHaveBeenCalledExactlyOnceWith()
})

it('keeps the code visible on browser failure and leaves only sign-in actions', async () => {
  const view = mount()
  fireEvent.click(screen.getByRole('button', { name: view.api.messages.welcomeSignIn }))
  expect(view.api.startSignIn).toHaveBeenCalledExactlyOnceWith()
  view.publish({ phase: 'waiting', ...challenge })
  expect(screen.getByText(challenge.userCode).closest('[hidden]')).toBeNull()
  view.api.openBrowser.mockResolvedValueOnce(false)
  fireEvent.click(screen.getByRole('button', { name: 'Open browser' }))
  expect(view.api.openBrowser).toHaveBeenCalledExactlyOnceWith()
  await screen.findByRole('alert')
  expect(screen.getByText(challenge.userCode).closest('[hidden]')).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain(challenge.verificationUri)
  fireEvent.click(screen.getByRole('button', { name: view.api.messages.welcomeAuthCancel }))
  expect(view.api.cancelSignIn).toHaveBeenCalledExactlyOnceWith()
  await act(async () => {})
  view.unmount()
  expect(view.stop).toHaveBeenCalledOnce()
})

it.each([
  ['en', 'error', 'A key may have been created. If you approved sign-in, delete the key on the Quebra-Galho site.'],
  ['pt-BR', 'cancelled', 'Uma chave pode ter sido criada. Se você autorizou o login, apague a chave no site do Quebra-Galho.'],
] as const)('shows the potential key warning in %s on %s', (locale, phase, warning) => {
  const view = mount(locale)
  view.publish({ phase, ...challenge, mayHaveIssued: true })
  expect(screen.getByText(challenge.userCode).closest('[hidden]')).toBeNull()
  expect(screen.getByRole('alert').textContent).toBe(warning)
  expect(screen.getByRole('button', { name: view.api.messages.welcomeAuthRetry })).toBeDefined()
})

it.each(['denied', 'expired', 'cancelled', 'error'] as const)('allows retry after %s with no warning before exposure', (phase) => {
  const view = mount()
  view.publish({ phase, mayHaveIssued: false })
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: view.api.messages.welcomeAuthRetry }))
  expect(view.api.startSignIn).toHaveBeenCalledOnce()
})
