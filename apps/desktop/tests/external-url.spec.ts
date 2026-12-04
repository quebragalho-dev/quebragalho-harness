import { shell } from 'electron'
import { beforeEach, expect, it, vi } from 'vitest'
import { openExternalUrl } from '../src/external-url.ts'

vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }))
beforeEach(() => { vi.mocked(shell.openExternal).mockReset() })

it.each(['https://app.quebragalho.dev/x', 'http://localhost:3000/'])('opens %s in the system browser', async (url) => {
  await expect(openExternalUrl(url)).resolves.toBe(true)
  expect(shell.openExternal).toHaveBeenCalledExactlyOnceWith(url)
})

it.each(['file:///etc/passwd', 'javascript:alert(1)', 'smb://x/y', 'ms-settings:', 'qg-code://open',
  'https://u:p@x', 'http://u@localhost:3000', 'não é url'])('rejects %s without opening it', async (url) => {
  await expect(openExternalUrl(url)).resolves.toBe(false)
  expect(shell.openExternal).not.toHaveBeenCalled()
})

it('reports an OS browser-launch failure without rejecting', async () => {
  vi.mocked(shell.openExternal).mockRejectedValueOnce(new Error('browser not available'))
  await expect(openExternalUrl('https://app.quebragalho.dev/x')).resolves.toBe(false)
})
