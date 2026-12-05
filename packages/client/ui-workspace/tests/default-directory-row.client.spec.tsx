// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import {
  allowAllAccess, contextMenuHook, makeTranslate, responsiveHooks, themeHooks,
} from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { pt as commonPt } from '@deepseek-ai/dsh-client-locale/src/locales/pt.ts'
import { DefaultDirectoryController, type DefaultDirectoryState } from '../src/client/default-directory-store.ts'
import { DefaultDirectoryRow, type DefaultDirectoryRowProps } from '../src/client/DefaultDirectoryRow.tsx'
import { en, pt } from '../src/client/locales.ts'

const rowCss = readFileSync('packages/client/ui-workspace/src/client/DefaultDirectoryRow.module.css', 'utf8')

afterEach(cleanup)

// The seat's key domain is workspace ∪ common; the stub answers from the
// package dictionary and falls back to the key like the real chain.
const t = makeTranslate(pt, commonPt) as DefaultDirectoryRowProps['t']
const tEn = makeTranslate(en, commonEn) as DefaultDirectoryRowProps['t']

// Global standard kit stubs: the row consumes only its injected controller.
const unusedHook = (() => { throw new Error('unused by default-directory row') }) as never
type AttentionSnapshot = Parameters<Parameters<DefaultDirectoryRowProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: DefaultDirectoryRowProps['useSessionStatus'] = selector => selector(noAttention)
const useResource = (() => ({
  status: 'none' as const, value: undefined, failure: undefined, reload: () => {},
})) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })
const kit = {
  useSessions: unusedHook,
  useSessionStatus,
  usePanelInfo,
  useSessionRetainInfo: () => undefined,
  useResource,
  useWorkspaces: unusedHook,
  ...allowAllAccess,
  useContextMenu: contextMenuHook(),
  ...responsiveHooks(),
  ...themeHooks(),
}

function host(initial: { path: string; systemDefault: string; userOverridden: boolean } = {
  path: '/home/user',
  systemDefault: '/home/user',
  userOverridden: false,
}) {
  let view = { ...initial }
  return {
    get view() {
      return view
    },
    resolveDefaultDirectory: vi.fn(async () => ({ ...view })),
    setDefaultDirectory: vi.fn(async (path: string) => {
      if (path === '/missing') {
        const error = new Error('no such directory') as Error & { code: string }
        error.code = 'workspace/invalid-path'
        throw error
      }
      if (path === '/exploded') throw new Error('carrier down')
      view = { ...view, path, userOverridden: path !== view.systemDefault }
    }),
  }
}

function picker(picked: string | null = '/picked') {
  return { pickDirectory: vi.fn(async () => picked) }
}

function renderRow(controller: DefaultDirectoryController, translate = t) {
  const useSnapshot = <T,>(select: (state: DefaultDirectoryState) => T): T =>
    useSyncExternalStore(
      listener => controller.store.subscribe(listener),
      () => select(controller.store.getSnapshot()),
    )
  return render(<DefaultDirectoryRow {...kit} controller={controller} useSnapshot={useSnapshot} t={translate} />)
}

describe('DefaultDirectoryController', () => {
  it('loads the effective directory and restores the personal folder', async () => {
    const remote = host()
    const controller = new DefaultDirectoryController(remote, picker())
    expect(controller.store.getSnapshot().status).toBe('idle')
    await controller.load()
    expect(controller.store.getSnapshot()).toMatchObject({
      status: 'ready', path: '/home/user', systemDefault: '/home/user', userOverridden: false,
    })
    remote.setDefaultDirectory.mockClear()
    await controller.restore()
    // Restoring the already-effective folder still commits it as the default.
    expect(remote.setDefaultDirectory).toHaveBeenCalledWith('/home/user')
  })

  it('switches on choose and keeps picker cancellation silent', async () => {
    const remote = host()
    const choosing = new DefaultDirectoryController(remote, picker('/picked'))
    await choosing.load()
    await choosing.choose()
    expect(remote.setDefaultDirectory).toHaveBeenCalledWith('/picked')
    expect(choosing.store.getSnapshot()).toMatchObject({ path: '/picked', userOverridden: true, busy: false, error: null })

    const cancelling = new DefaultDirectoryController(remote, picker(null))
    await cancelling.load()
    remote.setDefaultDirectory.mockClear()
    await cancelling.choose()
    expect(remote.setDefaultDirectory).not.toHaveBeenCalled()
    expect(cancelling.store.getSnapshot().error).toBeNull()
  })

  it('maps an invalid directory to the invalid key and other failures to save', async () => {
    const remote = host()
    const invalid = new DefaultDirectoryController(remote, picker('/missing'))
    await invalid.load()
    await invalid.choose()
    expect(invalid.store.getSnapshot()).toMatchObject({ error: 'defaultDirectory.error.invalid', busy: false })
    const broken = new DefaultDirectoryController(remote, picker('/exploded'))
    await broken.load()
    await broken.choose()
    expect(broken.store.getSnapshot()).toMatchObject({ error: 'defaultDirectory.error.save', busy: false })
  })

  it('reports unavailable when the Host read fails and collapses concurrent gestures', async () => {
    const remote = host()
    remote.resolveDefaultDirectory.mockRejectedValueOnce(new Error('wire down'))
    const controller = new DefaultDirectoryController(remote, picker())
    await controller.load()
    expect(controller.store.getSnapshot().status).toBe('unavailable')
    await controller.load()
    expect(controller.store.getSnapshot().status).toBe('ready')
    const picking = picker('/picked')
    const collapsing = new DefaultDirectoryController(remote, picking)
    await collapsing.load()
    remote.resolveDefaultDirectory.mockClear()
    const pending = collapsing.choose()
    await collapsing.choose()
    await pending
    expect(picking.pickDirectory).toHaveBeenCalledTimes(1)
  })
})

describe('DefaultDirectoryRow', () => {
  it('shows the current folder, switches on choose, and restores on demand', async () => {
    const remote = host({ path: '/picked', systemDefault: '/home/user', userOverridden: true })
    const controller = new DefaultDirectoryController(remote, picker('/other'))
    renderRow(controller)
    await waitFor(() => { expect(screen.getByText(/\/picked/)).toBeDefined() })
    expect(screen.getByText('Restaurar padrão')).toBeDefined()
    fireEvent.click(screen.getByText('Escolher'))
    await waitFor(() => { expect(screen.getByText(/\/other/)).toBeDefined() })
    fireEvent.click(screen.getByText('Restaurar padrão'))
    await waitFor(() => { expect(screen.getByText(/\/home\/user/)).toBeDefined() })
  })

  it('hides restore while on the personal folder and alerts on failure', async () => {
    const remote = host()
    const controller = new DefaultDirectoryController(remote, picker('/missing'))
    renderRow(controller)
    await waitFor(() => { expect(screen.getByText(/\/home\/user/)).toBeDefined() })
    expect(screen.queryByText('Restaurar padrão')).toBeNull()
    fireEvent.click(screen.getByText('Escolher'))
    await waitFor(() => { expect(screen.getByRole('alert')).toBeDefined() })
    expect(screen.getByRole('alert').textContent).toContain('não está disponível')
  })

  it('renders English copy under the English locale', async () => {
    const controller = new DefaultDirectoryController(host(), picker())
    renderRow(controller, tEn)
    await act(async () => { await controller.load() })
    expect(screen.getByText('Default folder')).toBeDefined()
    expect(screen.getByText('Choose')).toBeDefined()
  })
})

it('uses the QG settings-card treatment without changing row behavior', () => {
  expect(rowCss).toMatch(/\.row\s*\{[^}]*padding: 14px 16px;[^}]*border: 0\.5px solid var\(--dsw-alias-border-l2\);/s)
  expect(rowCss).toMatch(/\.row\s*\{[^}]*border-radius: var\(--dsw-radius-md\);[^}]*background: var\(--dsw-alias-card-fill\);/s)
  expect(rowCss).toMatch(/\.title\s*\{[^}]*font-weight: 500;/s)
})
