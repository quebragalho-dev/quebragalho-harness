// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { QgAccountSection } from '../src/client/QgAccountSection.tsx'
import type { QgAccountFooterInjected, QgAccountFooterSnapshot } from '../src/client/QgAccountFooter.tsx'

const copy: Record<string, string> = {
  signedIn: 'Conta QG', signedOut: 'Entrar com a conta QG', balance: 'Saldo', currency: 'R$',
  loading: 'Carregando saldo…', unavailable: 'Saldo indisponível', retry: 'Tentar novamente',
  signOut: 'Sair da conta', signingOut: 'Saindo…', signOutFailed: 'Não foi possível sair da conta.',
  connected: 'Conectado', disconnected: 'Desconectado', signIn: 'Entrar',
  signedOutNotice: 'A chave foi removida deste dispositivo.',
}
afterEach(cleanup)

function mount(snapshot: QgAccountFooterSnapshot) {
  const actions: QgAccountFooterInjected = {
    useAccount: selector => selector(snapshot), refresh: vi.fn(), signIn: vi.fn(), signOut: vi.fn(async () => {}),
  }
  render(<QgAccountSection {...({} as GlobalStandardProps)} {...actions} close={() => {}} t={key => copy[key] ?? key} />)
  return actions
}

it('shows the disconnected state and opens sign-in', () => {
  const actions = mount({ status: 'signed-out', balance: undefined, signOutBusy: false, signOutError: false })
  expect(screen.getByText('Desconectado')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  expect(actions.signIn).toHaveBeenCalledOnce()
})

it('shows connected balance and signs out', () => {
  const actions = mount({ status: 'configured', balance: { status: 'ready', value: { currency: 'BRL', available: '27.10', default: null, bonus: null } }, signOutBusy: false, signOutError: false })
  expect(screen.getByText('Conectado')).toBeTruthy()
  expect(screen.getByText('R$ 27,10')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }))
  expect(actions.signOut).toHaveBeenCalledOnce()
})

it('shows the local sign-out notice', () => {
  mount({ status: 'signed-out', balance: undefined, signOutBusy: false, signOutError: false, signOutNotice: true })
  expect(screen.getByRole('status').textContent).toBe(copy.signedOutNotice)
})

it('shows a balance error while keeping the connected state', () => {
  mount({ status: 'configured', balance: { status: 'failed', code: 'network' }, signOutBusy: false, signOutError: false })
  expect(screen.getByText('Conectado')).toBeTruthy()
  expect(screen.getByText('Saldo indisponível')).toBeTruthy()
})

it('shows errors and a retry action', () => {
  const actions = mount({ status: 'error', balance: undefined, signOutBusy: false, signOutError: false })
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(actions.refresh).toHaveBeenCalledOnce()
})
