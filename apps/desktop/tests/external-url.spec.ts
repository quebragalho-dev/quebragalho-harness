import { beforeEach, expect, it, vi } from 'vitest'
import { openExternalUrl } from '../src/external-url.ts'

const openExternal = vi.hoisted(() => vi.fn<(url: string) => Promise<void>>())
vi.mock('electron', () => ({ shell: { openExternal } }))
beforeEach(() => { openExternal.mockReset() })

it.each(['https://app.quebragalho.dev/x', 'http://localhost:3000/'])('opens %s in the system browser', async (url) => {
  await expect(openExternalUrl(url)).resolves.toBe(true)
  expect(openExternal).toHaveBeenCalledExactlyOnceWith(url)
})

it('accepts an exact approved HTTPS origin', async () => {
  const url = 'https://app.quebragalho.dev/r/A738P886'
  await expect(openExternalUrl(url, 'https://app.quebragalho.dev')).resolves.toBe(true)
  expect(openExternal).toHaveBeenCalledExactlyOnceWith(url)
})

it.each([
  'https://other.quebragalho.dev/r/A738P886',
  'http://app.quebragalho.dev/r/A738P886',
  'https://app.quebragalho.dev.evil.com/r/A738P886',
  'https://app.quebragalho.dev@evil.com/r/A738P886',
  'https://app.quebragalho.dev:444/r/A738P886',
])('rejects %s against an approved origin', async (url) => {
  await expect(openExternalUrl(url, 'https://app.quebragalho.dev')).resolves.toBe(false)
  expect(openExternal).not.toHaveBeenCalled()
})

it.each(['file:///etc/passwd', 'javascript:alert(1)', 'smb://x/y', 'ms-settings:', 'qg-code://open',
  'https://u:p@x', 'http://u@localhost:3000', 'não é url'])('rejects %s without opening it', async (url) => {
  await expect(openExternalUrl(url)).resolves.toBe(false)
  expect(openExternal).not.toHaveBeenCalled()
})

it('reports an OS browser-launch failure without rejecting', async () => {
  openExternal.mockRejectedValueOnce(new Error('browser not available'))
  await expect(openExternalUrl('https://app.quebragalho.dev/x')).resolves.toBe(false)
})
