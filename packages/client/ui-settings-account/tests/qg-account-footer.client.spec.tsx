// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { QgAccountFooter, type QgAccountFooterInjected, type QgAccountFooterSnapshot } from '../src/client/QgAccountFooter.tsx'
import type { QgBalance, QgRead } from '@deepseek-ai/dsh-qg-account/types'

const copy = {
  signedIn: 'Conta QG', signedOut: 'Entrar com a conta QG', loading: 'Carregando saldo…',
  unavailable: 'Saldo indisponível', retry: 'Tentar novamente', signOut: 'Sair da conta',
  signingOut: 'Saindo…', signOutFailed: 'Não foi possível sair da conta.', balance: 'Saldo', currency: 'R$',
}

afterEach(() => { cleanup() })

function mount(snapshot: QgAccountFooterSnapshot, injected?: Partial<QgAccountFooterInjected>, wide = true) {
  const operations: QgAccountFooterInjected = {
    useAccount: selector => selector(snapshot),
    refresh: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(async () => {}),
    ...injected,
  }
  render(<QgAccountFooter {...({} as GlobalStandardProps)} {...operations} wide={wide}
    t={key => copy[key as keyof typeof copy] ?? key} />)
  return operations
}

it('starts the existing device flow while signed out', () => {
  const operations = mount({ status: 'signed-out', balance: undefined, signOutBusy: false, signOutError: false })
  fireEvent.click(screen.getByRole('button', { name: copy.signedOut }))
  expect(operations.signIn).toHaveBeenCalledOnce()
})

it('renders a live balance and signs out through the QG Remote', async () => {
  const balance: QgRead<QgBalance> = { status: 'ready', value: { currency: 'BRL', available: '27.10', default: '17.50', bonus: '9.60' } }
  const signOut = vi.fn(async () => {})
  mount({ status: 'configured', balance, signOutBusy: false, signOutError: false }, { signOut })
  expect(screen.getByText('R$ 27,10')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: copy.signedIn }))
  await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: copy.signOut })) })
  expect(signOut).toHaveBeenCalledOnce()
})

it('shows a sign-out alert and disables the sign-out action while busy', () => {
  mount({ status: 'configured', balance: { status: 'unavailable' }, signOutBusy: true, signOutError: true })
  fireEvent.click(screen.getByRole('button', { name: copy.signedIn }))
  const item = screen.getByRole('menuitem', { name: copy.signingOut })
  expect(item.hasAttribute('disabled') || item.getAttribute('aria-disabled') === 'true').toBe(true)
  expect(screen.getByRole('alert').textContent).toBe(copy.signOutFailed)
})

it.each([
  [{ status: 'ready', value: { currency: 'BRL', available: null, default: null, bonus: null } }, '—'],
  [{ status: 'ready', value: { currency: 'BRL', available: '-1.23', default: null, bonus: null } }, '-R$ 1,23'],
  [{ status: 'failed', code: 'network' }, copy.unavailable],
  [{ status: 'rate-limited', retryAfterMs: 1000 }, copy.unavailable],
  [{ status: 'unavailable' }, copy.unavailable],
] as const)('renders the balance result %s', (balance, text) => {
  mount({ status: 'configured', balance, signOutBusy: false, signOutError: false })
  expect(screen.getByText(text)).toBeTruthy()
})

it('keeps the account row compact when the sidebar is narrow', () => {
  mount({ status: 'configured', balance: { status: 'ready', value: { currency: 'BRL', available: '27.10', default: null, bonus: null } },
    signOutBusy: false, signOutError: false }, undefined, false)
  expect(screen.getByRole('button', { name: copy.signedIn }).getAttribute('data-wide')).toBe('false')
  expect(screen.queryByText('R$ 27,10')).toBeNull()
})

it('keeps loading and error states visible with retry', () => {
  const refresh = vi.fn()
  mount({ status: 'loading', balance: undefined, signOutBusy: false, signOutError: false }, { refresh })
  expect(screen.getByRole('status').textContent).toBe(copy.loading)
  cleanup()
  mount({ status: 'error', balance: undefined, signOutBusy: false, signOutError: false }, { refresh })
  fireEvent.click(screen.getByRole('button', { name: copy.retry }))
  expect(refresh).toHaveBeenCalledOnce()
})
