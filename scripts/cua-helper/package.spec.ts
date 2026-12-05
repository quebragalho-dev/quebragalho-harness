/** Helper packaging retains redacted Apple failures independently of desktop installer startup. */
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ root: '', directory: '', requestedRoot: '', reject: false, architectureChecks: [] as string[][],
  childEnvironments: [] as NodeJS.ProcessEnv[], builds: [] as string[][] }))
vi.mock('../../apps/desktop/scripts/desktop-package-environment.mjs', () => ({
  loadDesktopPackageEnvironment: () => ({ APPLE_ID: 'private@example.test', APPLE_PASSWORD: 'secret-sentinel',
    QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64: 'certificate-sentinel', CSC_LINK: '/fixture/signing.p12',
    CSC_KEY_PASSWORD: 'certificate-password' }),
}))
vi.mock('../../apps/desktop/scripts/desktop-release-environment.mjs', () => ({
  resolveMacOSSigningEnvironment: () => ({ signingIdentity: 'Fixture (ABCDEFGHIJ)', teamId: 'ABCDEFGHIJ' }),
  resolveMacOSNotarizationEnvironment: () => ({ appleId: 'private@example.test', appleIdPassword: 'secret-sentinel', appleTeamId: 'ABCDEFGHIJ' }),
}))
vi.mock('../../apps/desktop/scripts/macos-package-settings.mjs', () => ({ resolveMacOSPackageSettings: () => ({}) }))
vi.mock('../../apps/desktop/scripts/macos-signing-keychain.mjs', () => ({
  withMacOSSigningKeychain: async (environment: object, action: (environment: object) => Promise<void>) => action(environment),
}))
vi.mock('../../apps/desktop/scripts/macos-notarization-proxy.ts', () => ({
  withMacOSNotarizationProxy: async (_settings: object, action: () => Promise<void>) => action(),
}))
vi.mock('../../apps/desktop/scripts/verify-macos-signature.mjs', () => ({ verifyMacOSRuntimeCode: () => {} }))
vi.mock('../../apps/desktop/scripts/packaging-run.mjs', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../apps/desktop/scripts/packaging-run.mjs')>()
  return { ...original, createPackagingRun: (...args: Parameters<typeof original.createPackagingRun>) => {
    state.requestedRoot = args[0]
    const run = original.createPackagingRun(join(state.root, 'records'), args[1], args[2])
    state.directory = run.directory
    return run
  } }
})
vi.mock('../../apps/desktop/scripts/notarize-macos.mjs', () => ({
  notarizeMacOS: async () => {
    const { runLoggedNotarytool } = await import('../../apps/desktop/scripts/logged-notarytool.mjs')
    const id = '11111111-2222-3333-4444-555555555555'
    await runLoggedNotarytool(['submit', '/fixture/helper.zip', '--apple-id', 'private@example.test',
      '--password', 'secret-sentinel', '--wait', '--output-format', 'json'], process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, async (args) => {
      if (state.reject) throw new Error('Apple transport failed: private@example.test secret-sentinel')
      return JSON.stringify(args[0] === 'submit' ? { id } : { id, status: 'Accepted' })
    })
  },
}))
vi.mock('execa', () => ({ execa: async (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
  state.childEnvironments.push(options.env)
  if (command === '/usr/bin/lipo') state.architectureChecks.push(args)
  if (args.includes('python3')) state.builds.push(args)
  const output = args.indexOf('--output-directory')
  if (output !== -1) await mkdir(args[output + 1]!, { recursive: true })
} }))
vi.mock('tar', () => ({
  create: async ({ file }: { file: string }) => writeFile(file, 'fixture archive'),
  extract: async () => {},
}))
vi.mock('./build-inputs.ts', () => ({ cuaHelperSourceDigest: () => 'a'.repeat(64), cuaHelperBuildKey: () => 'b'.repeat(64) }))
vi.mock('./payload.ts', async importOriginal => ({
  ...await importOriginal<typeof import('./payload.ts')>(),
  readCuaApplication: (directory: string, variant: string) => ({
    application: join(directory, `fixture/${variant === 'qg' ? 'QG Code Computer Use.app' : 'DSH Computer Use.app'}`),
  }),
  sealCuaApplication: () => 'fixture',
  verifyCuaHelperPayload: () => {},
}))

it.each([[false, 'release'], [true, 'release'], [false, 'qg']] as const)('helper rejects=%s variant=%s', async (reject, variant) => {
  state.root = await mkdtemp(join(tmpdir(), 'cua-package-log-'))
  state.directory = ''
  state.reject = reject
  state.architectureChecks.length = 0
  state.childEnvironments.length = 0
  state.builds.length = 0
  const output = join(state.root, 'dist', 'cua-helper')
  const savedPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const savedArgv = process.argv
  const savedDirectory = process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
  const inherited = reject ? join(state.root, 'outer-record') : undefined
  const listeners = ['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal))
  try {
    Object.defineProperty(process, 'platform', { ...savedPlatform, value: 'darwin' })
    process.argv = [process.execPath, resolve('scripts/cua-helper/package.ts'), '--out', output, '--variant', variant]
    if (inherited === undefined) delete process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
    else process.env.DSH_DESKTOP_PACKAGING_RUN_DIR = inherited
    vi.resetModules()
    const work = import('./package.ts')
    if (reject) await expect(work).rejects.toThrow('CUA helper packaging failed; see')
    else {
      try { await work } catch (error) {
        throw new Error(stderr.mock.calls.map(([chunk]) => String(chunk)).join(''), { cause: error })
      }
    }
    expect(state.builds[0]).toContain(variant)
    expect(state.childEnvironments.length).toBeGreaterThan(0)
    for (const child of state.childEnvironments) {
      expect(child).not.toHaveProperty('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64')
      expect(child).not.toHaveProperty('CSC_LINK')
      expect(child).not.toHaveProperty('CSC_KEY_PASSWORD')
      expect(child).not.toHaveProperty('APPLE_PASSWORD')
    }
    expect(state.requestedRoot).toBe(resolve('apps/desktop/.desktop-build/packaging-runs'))
    expect(state.directory).not.toBe('')
    const events = await readFile(join(state.directory, 'events.jsonl'), 'utf8')
    const result = await readFile(join(state.directory, 'result.json'), 'utf8')
    const terminal = stderr.mock.calls.map(([chunk]) => String(chunk)).join('')
    expect(JSON.parse(result)).toMatchObject({ success: !reject })
    expect(events).toContain('notarytool:upload:helper.zip')
    for (const diagnostic of [events, result, terminal]) {
      expect(diagnostic).not.toContain('private@example.test')
      expect(diagnostic).not.toContain('secret-sentinel')
    }
    if (reject) {
      expect(events).toContain('Apple transport failed: [REDACTED] [REDACTED]')
      expect(terminal).toContain('Apple transport failed: [REDACTED] [REDACTED]')
      expect(events).not.toContain('notarytool:wait')
      await expect(stat(join(output, 'cua-helper.tgz'))).rejects.toMatchObject({ code: 'ENOENT' })
    } else {
      expect(events).toContain('"status":"Accepted"')
      expect(await readFile(join(output, 'cua-helper.tgz'), 'utf8')).toBe('fixture archive')
      const verify = (tree: string, directory: string, arch: string): readonly unknown[] => [
        expect.stringContaining(join(tree, 'native', 'bin', directory, 'fixture',
          variant === 'qg' ? 'QG Code Computer Use.app' : 'DSH Computer Use.app', 'Contents', 'MacOS', 'dsh-cua-native')),
        '-verify_arch', arch,
      ]
      expect(state.architectureChecks).toEqual([
        verify('payload', 'darwin-arm64', 'arm64'), verify('payload', 'darwin-x64', 'x86_64'),
        verify('extracted', 'darwin-arm64', 'arm64'), verify('extracted', 'darwin-x64', 'x86_64'),
      ])
    }
    expect(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR).toBe(inherited)
    expect(['SIGINT', 'SIGTERM'].map(signal => process.listenerCount(signal))).toEqual(listeners)
  } finally {
    Object.defineProperty(process, 'platform', savedPlatform)
    process.argv = savedArgv
    if (savedDirectory === undefined) delete process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
    else process.env.DSH_DESKTOP_PACKAGING_RUN_DIR = savedDirectory
    stderr.mockRestore()
    consoleLog.mockRestore()
    await rm(state.root, { recursive: true, force: true })
  }
})
