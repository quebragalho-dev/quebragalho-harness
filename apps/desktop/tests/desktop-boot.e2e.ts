/** Built Desktop boot over the real Electron protocol handler and owned Host connection. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execa } from 'execa'
import { afterEach, expect, it, vi } from 'vitest'
import { prepareDesktopHome, repository } from './harness.ts'

const require = createRequire(import.meta.url)
const hasDisplay = process.platform !== 'linux' || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
const launchEnvironment = new Set([
  'PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT',
  'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS',
])

afterEach(() => { vi.unstubAllEnvs() })

it.skipIf(!hasDisplay)('boots the owned Desktop renderer and denies its Host bundle to another window', { retry: 0 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-desktop-boot-'))
  try {
    const { home, project, paths } = await prepareDesktopHome(root)
    const runtime = join(root, 'runtime')
    const userData = join(root, 'user-data')
    await Promise.all([mkdir(runtime), mkdir(userData)])
    await writeFile(join(paths.profile, 'cordis.patch.yml'), '- id: webserver\n  config:\n    host: 127.0.0.1\n    port: 0\n')
    const electron: unknown = require('electron')
    if (typeof electron !== 'string') throw new Error('Electron executable is unavailable')
    const fixture = fileURLToPath(new URL('./fixtures/desktop-boot.mjs', import.meta.url))
    const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => launchEnvironment.has(name.toUpperCase())))
    const result = await execa(electron, [fixture, join(repository, 'apps/desktop'), userData], {
      cwd: root, extendEnv: false, timeout: 35_000, forceKillAfterDelay: 5_000, reject: false, windowsHide: false,
      env: { ...environment, HOME: root, USERPROFILE: root, DSH_HOME: home,
        DSH_DESKTOP_DSH_DIR: project, DSH_DESKTOP_PRIMARY_RUNTIME_DIR: runtime, DSH_DESKTOP_OPEN_DEVTOOLS: '0' },
    })
    expect(result.exitCode, result.stderr).toBe(0)
    const line = result.stdout.split('\n').find(value => value.startsWith('DESKTOP_BOOT_RESULT '))
    if (line === undefined) throw new Error('Electron did not report a Desktop boot result')
    expect(JSON.parse(line.slice('DESKTOP_BOOT_RESULT '.length))).toEqual({
      bundle: 200, socket: 101, unownedBundle: 'ERR_BLOCKED_BY_CLIENT',
    })
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
