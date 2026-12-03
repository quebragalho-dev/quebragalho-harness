/** Run the packaged runtime check against the unsigned QG Desktop layout. */

import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { smokePreparedRuntime } from '../scripts/smoke-prepared-runtime.ts'

vi.mock('node:util', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:util')>()
  return { ...original, parseArgs: (config: import('node:util').ParseArgsConfig) => original.parseArgs({ ...config, args: ['--unsigned'] }) }
})
vi.mock('../src/runtime-tree.ts', () => ({
  readDesktopRuntime: () => ({ release: { version: '1.0.0' } }),
  verifyDesktopRuntime: async () => ({}),
}))
vi.mock('../scripts/smoke-prepared-runtime.ts', () => ({ smokePreparedRuntime: vi.fn() }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each([
  ['darwin', 'arm64', ['mac-arm64', 'QG Desktop.app', 'Contents', 'MacOS', 'QG Desktop']],
  ['win32', 'x64', ['win-unpacked', 'QG Desktop.exe']],
])('opens the unsigned %s packaged executable from its actual application directory', async (platform, arch, executable) => {
  vi.resetModules()
  vi.stubEnv('DSH_DESKTOP_TARGET_PLATFORM', platform)
  vi.stubEnv('DSH_DESKTOP_TARGET_ARCH', arch)
  vi.stubGlobal('process', { ...process, platform, arch })
  await import('../scripts/smoke-packaged-runtime.ts')
  const path = vi.mocked(smokePreparedRuntime).mock.calls[0]?.[1]
  expect(path).toEqual(expect.stringMatching(/unsigned-artifacts/u))
  expect(path?.slice(-join(...executable).length)).toBe(join(...executable))
})
