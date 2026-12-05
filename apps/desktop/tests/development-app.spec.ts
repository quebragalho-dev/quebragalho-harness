/** Cold-start launcher preserves workspace paths without evaluating shell syntax. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { developmentLauncher, prepareDevelopmentApp } from '../scripts/development-app.ts'

vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:child_process')>()
  return {
    ...original,
    execFileSync: (file: string, args: readonly string[] = [], options?: Parameters<typeof original.execFileSync>[2]) =>
      file === '/usr/bin/codesign' || file.endsWith('/lsregister') ? Buffer.alloc(0) : original.execFileSync(file, args, options),
  }
})

it.skipIf(process.platform !== 'darwin')('declares the QG Code dev bundle identity and activation scheme on macOS', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-development-app-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const contents = join(root, 'Electron.app', 'Contents')
  const electron = join(contents, 'MacOS', 'Electron')
  mkdirSync(join(contents, 'MacOS'), { recursive: true })
  mkdirSync(join(contents, 'Resources'))
  writeFileSync(electron, '', { mode: 0o755 })
  writeFileSync(join(contents, 'Info.plist'), '<?xml version="1.0"?><plist version="1.0"><dict/></plist>')
  const executable = prepareDevelopmentApp({ electron, appRoot: root, directory: root, home: root, userData: root,
    mainPort: 9229, rendererPort: 9222, hostPort: 9230, openDevtools: '0' })
  const plist = join(executable, '..', '..', 'Info.plist')
  const json = execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8' })
  const metadata: unknown = JSON.parse(json)
  expect(metadata).toHaveProperty('CFBundleIdentifier', expect.stringMatching(/^dev\.quebragalho\.code\.dev\.[a-f0-9]{12}$/u))
  expect(metadata).toMatchObject({
    CFBundleName: 'QG Code Dev',
    CFBundleDisplayName: 'QG Code Dev',
    CFBundleURLTypes: [{ CFBundleURLName: 'QG Code', CFBundleURLSchemes: ['qg-code'], CFBundleTypeRole: 'Viewer' }],
  })
})

it.skipIf(process.platform === 'win32')('passes literal workspace paths and cold-start settings to Electron', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-development-app-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const bundle = join(root, "Harness ' $(false).app")
  const binary = join(bundle, 'Contents', 'MacOS', 'Electron')
  mkdirSync(join(bundle, 'Contents', 'MacOS'), { recursive: true })
  writeFileSync(binary, '#!/bin/sh\nprintf "%s\\n" "$DSH_HOME" "$DSH_DESKTOP_DEV_APP" "$DSH_DESKTOP_OPEN_DEVTOOLS" "$@"\n', { mode: 0o755 })
  const launcher = join(root, 'launcher')
  const home = join(root, "home ' $(false)")
  writeFileSync(launcher, developmentLauncher({ electron: binary, appRoot: root, directory: root,
    home, userData: join(root, 'browser data'), mainPort: 9229, rendererPort: 9222, hostPort: 9230, openDevtools: '0' }, bundle))
  const result = execFileSync('/bin/sh', [launcher, '--test-launch-argument'], { encoding: 'utf8' })
  expect(result.trimEnd().split('\n')).toEqual([home, '1', '0', '--inspect=127.0.0.1:9229',
    '--remote-debugging-port=9222', `--user-data-dir=${join(root, 'browser data')}`, root, '--test-launch-argument'])
})
