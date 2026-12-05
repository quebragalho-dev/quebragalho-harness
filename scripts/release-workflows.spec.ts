import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { createElectronBuilderConfig } from '../apps/desktop/scripts/electron-builder-config.mjs'
import { desktopArtifactBase } from '../apps/desktop-publisher/src/desktop-product-names.mjs'
import { desktopSignedUpdateName } from '../apps/desktop-publisher/src/desktop-update-manifest.mjs'

const root = resolve(import.meta.dirname, '..')
type Workflow = {
  readonly on: Record<string, unknown>
  readonly jobs: Record<string, {
    readonly ['runs-on']?: unknown
    readonly permissions?: unknown
    readonly env?: Record<string, unknown>
    readonly steps?: Array<{
      readonly id?: string
      readonly name?: string
      readonly if?: string
      readonly run?: string
      readonly uses?: string
      readonly with?: Record<string, unknown>
    }>
    readonly [key: string]: unknown
  }>
}

const load = (name: string): Workflow => yaml.load(readFileSync(resolve(root, '.github/workflows', name), 'utf8')) as Workflow

describe('QG GitHub workflows', () => {
  it('keeps the minimum CI on hosted Linux runners for push and pull requests', () => {
    const workflow = load('ci.yml')
    expect(workflow.on).toEqual({ push: null, pull_request: null })
    expect(Object.keys(workflow.jobs)).toEqual(['typecheck', 'lint', 'test', 'doc-sync', 'build'])
    for (const job of Object.values(workflow.jobs) as Array<Record<string, unknown>>) expect(job['runs-on']).toBe('ubuntu-latest')
  })

  it('keeps previews manual, artifact-only, and credential-free', () => {
    for (const name of ['macos-package.yml', 'macos-intel-package.yml', 'windows-package.yml', 'linux-package.yml']) {
      const workflow = load(name)
      expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
      expect(JSON.stringify(workflow)).not.toContain('secrets.')
      expect(JSON.stringify(workflow)).not.toContain('publish-github-release')
    }
  })

  it('publishes only from the manual hosted release workflow', () => {
    const workflow = load('desktop-release.yml')
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
    expect(workflow.jobs.publish?.permissions).toEqual({ contents: 'write' })
    expect(workflow.jobs['mac-arm64']?.['runs-on']).toBe('macos-latest')
    expect(workflow.jobs['mac-x64']).toBeUndefined()
    expect(workflow.jobs.publish?.needs).toEqual(['source', 'mac-arm64', 'windows', 'linux'])
    expect(workflow.jobs.publish?.steps?.find(step => step.name === 'Normalize target directories')?.run)
      .toContain('for target in mac-arm64 win-x64 linux-x64; do')
    expect(workflow.jobs.windows?.['runs-on']).toBe('windows-latest')
    expect(workflow.jobs.linux?.['runs-on']).toBe('ubuntu-24.04')
    for (const name of ['mac-arm64', 'windows', 'linux', 'publish']) {
      const checkout = workflow.jobs[name]?.steps?.find(step => step.uses?.includes('actions/checkout@'))
      expect(checkout?.with?.ref, `${name} must use the verified source commit`).toBe('${{ needs.source.outputs.commit }}')
    }
    expect(JSON.stringify(workflow.jobs.windows)).toContain('--ed25519-release')
    expect(JSON.stringify(workflow.jobs.publish)).toContain('QG_CODE_UPDATE_ED25519_PRIVATE_KEY')
    expect(workflow.jobs.publish?.env).not.toHaveProperty('QG_CODE_UPDATE_ED25519_PRIVATE_KEY')
    expect(JSON.stringify(workflow.jobs['mac-arm64'])).toContain('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64')
    expect(workflow.jobs['mac-arm64']?.env).not.toHaveProperty('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64')
    expect(JSON.stringify(workflow.jobs['mac-arm64'])).toContain('scripts/cua-helper/package.ts --out dist/cua-helper --variant qg')
    expect(JSON.stringify(workflow.jobs['mac-arm64'])).toContain('scripts/cua-helper/stage.ts --from dist/cua-helper/extracted --variant qg')
  })

  it('pins and validates Xcode before building the macOS helper', () => {
    const { jobs } = load('desktop-release.yml')
    const verification = jobs['mac-arm64']?.steps?.find(step => step.name === 'Verify Xcode')?.run
    for (const name of ['mac-arm64']) {
      const job = jobs[name]!
      expect(job.env?.DEVELOPER_DIR).toBe('/Applications/Xcode_26.6.app/Contents/Developer')
      const steps = job.steps!
      const selection = steps.findIndex(step => step.name === 'Verify Xcode')
      const helper = steps.findIndex(step => step.name === 'Build and stage notarized Computer Use helpers when shipped')
      expect(selection).toBeGreaterThanOrEqual(0)
      expect(selection).toBeLessThan(helper)
      expect(steps[selection]?.run).toBe(verification)
      expect(steps[selection]?.run).toContain('xcodebuild -version')
      expect(steps[selection]?.run).toContain('Xcode 26.6')
    }
  })

  it.skipIf(process.platform === 'win32')('fails before packaging when the pinned Xcode is missing or wrong', () => {
    const run = load('desktop-release.yml').jobs['mac-arm64']?.steps?.find(step => step.name === 'Verify Xcode')?.run
    if (run === undefined) throw new Error('Missing Xcode verification step')
    const directory = mkdtempSync(join(tmpdir(), 'desktop-release-xcode-'))
    try {
      const xcodebuild = join(directory, 'xcodebuild')
      writeFileSync(xcodebuild, '#!/bin/sh\nprintf "Xcode %s\\nBuild version fixture\\n" "$FAKE_XCODE_VERSION"\n')
      chmodSync(xcodebuild, 0o755)
      const verify = (developerDir: string, version: string) => spawnSync('bash', ['-c', run], {
        encoding: 'utf8', env: { ...process.env, PATH: `${directory}:${process.env.PATH ?? ''}`,
          DEVELOPER_DIR: developerDir, FAKE_XCODE_VERSION: version },
      })
      expect(verify(join(directory, 'missing'), '26.6').status).not.toBe(0)
      expect(verify(directory, '26.3').status).not.toBe(0)
      expect(verify(directory, '26.6').status).toBe(0)
    } finally { rmSync(directory, { recursive: true, force: true }) }
  })

  it('uploads only packaging journals on macOS failure', () => {
    const { jobs } = load('desktop-release.yml')
    for (const target of ['mac-arm64']) {
      const steps = jobs[target]?.steps ?? []
      const upload = steps.find(step => step.name === 'Upload packaging diagnostics')
      expect(steps.findIndex(step => step.name === 'Remove temporary Apple credentials')).toBeGreaterThanOrEqual(0)
      expect(steps.findIndex(step => step.name === 'Upload packaging diagnostics'))
        .toBeGreaterThan(steps.findIndex(step => step.name === 'Remove temporary Apple credentials'))
      expect(upload?.if).toBe('failure()')
      expect(upload?.uses).toContain('actions/upload-artifact@')
      expect(upload?.with).toMatchObject({ name: `desktop-packaging-diagnostics-${target}`,
        'include-hidden-files': true, 'if-no-files-found': 'warn' })
      expect(String(upload?.with?.path).trim().split('\n')).toEqual(
        ['run.json', 'result.json', 'fatal.json', 'events.jsonl', 'stdout.log', 'stderr.log']
          .map(file => `apps/desktop/.desktop-build/packaging-runs/**/${file}`),
      )
    }
  })

  it('uploads one named archive per target into the publisher’s download directories', () => {
    const { jobs } = load('desktop-release.yml')
    for (const [job, target] of [['mac-arm64', 'mac-arm64'], ['windows', 'win-x64'], ['linux', 'linux-x64']] as const) {
      const upload = jobs[job]?.steps?.find(step => step.uses?.includes('actions/upload-artifact@'))
      expect(upload?.with).toMatchObject({ name: `desktop-release-${target}`,
        path: `apps/desktop/.desktop-build/targets/${target}/artifacts/*`, 'include-hidden-files': true })
      expect(upload?.with?.archive).not.toBe(false)
    }
    const download = jobs.publish?.steps?.find(step => step.uses?.includes('actions/download-artifact@'))
    expect(download?.with).toMatchObject({ pattern: 'desktop-release-*', path: 'dist/desktop-release', 'merge-multiple': false })
  })

  it('matches publisher names to electron-builder artifact expansion', () => {
    const require = createRequire(resolve(root, 'apps/desktop/package.json'))
    const builderRequire = createRequire(require.resolve('app-builder-lib/package.json'))
    const { Arch, getArtifactArchName } = builderRequire('builder-util') as {
      Arch: { x64: number; arm64: number }
      getArtifactArchName: (arch: number, extension: string) => string
    }
    const pattern = createElectronBuilderConfig({ DSH_DESKTOP_APP_ID: 'dev.quebragalho.code',
      DSH_DESKTOP_AUTO_UPDATE_ENV: 'production' }, 'linux', 'x64').artifactName
    const builderName = (os: string, arch: number, ext: string) => pattern.replace('${version}', '1.2.3')
      .replace('${os}', os).replace('${arch}', getArtifactArchName(arch, ext)).replace('${ext}', ext)
    expect(builderName('linux', Arch.x64, 'AppImage')).toBe(desktopSignedUpdateName({ version: '1.2.3', target: 'linux-x64' }))
    expect(builderName('win', Arch.x64, 'exe')).toBe(desktopSignedUpdateName({ version: '1.2.3', target: 'win-x64' }))
    for (const [target, arch] of [['mac-arm64', Arch.arm64], ['mac-x64', Arch.x64]] as const) {
      for (const ext of ['zip', 'dmg']) {
        expect(builderName('mac', arch, ext)).toBe(`${desktopArtifactBase('1.2.3', target)}.${ext}`)
      }
    }
  })

  it.skipIf(process.platform === 'win32')('passes each signed target’s exact installer name to the signer', () => {
    const run = load('desktop-release.yml').jobs.publish?.steps?.find(step => step.name === 'Sign Windows and Linux update manifests')?.run
    if (run === undefined) throw new Error('Missing update manifest signing step')
    const directory = mkdtempSync(join(tmpdir(), 'desktop-release-signing-'))
    try {
      const node = join(directory, 'node')
      const capture = join(directory, 'calls')
      writeFileSync(node, `#!/bin/sh\nif [ "$1" = "--input-type=module" ]; then exec '${process.execPath}' "$@"; fi\nprintf '%s\\n' "$*" >> "$CAPTURE"\n`)
      chmodSync(node, 0o755)
      const result = spawnSync('bash', ['-c', run], { cwd: root, encoding: 'utf8', env: {
        ...process.env, PATH: `${directory}:${process.env.PATH ?? ''}`, CAPTURE: capture,
        DESKTOP_RELEASE_VERSION: '1.2.3', KEY_FILE: join(directory, 'key'), QG_CODE_UPDATE_ED25519_PRIVATE_KEY: 'fixture',
      } })
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
      const calls = readFileSync(capture, 'utf8').trimEnd().split('\n')
      expect(calls).toHaveLength(2)
      expect(calls[0]).toContain('--target win-x64 --version 1.2.3 --installer dist/desktop-release/win-x64/qg-code-1.2.3-win-x64.exe')
      expect(calls[1]).toContain('--target linux-x64 --version 1.2.3 --installer dist/desktop-release/linux-x64/qg-code-1.2.3-linux-x86_64.AppImage')
    } finally { rmSync(directory, { recursive: true, force: true }) }
  })

  it.skipIf(process.platform === 'win32').each([
    ['0.2.3-alpha.3', 'nightly', undefined],
    ['0.2.3-alpha.3', 'stable', 'update_channel=nightly'],
    ['0.2.3', 'stable', undefined],
    ['0.2.3', 'nightly', 'update_channel=stable'],
    ['0.2.3-01', 'nightly', 'exact release SemVer'],
  ] as const)('checks release %s with channel %s before exposing the source commit', (version, channel, error) => {
    const run = load('desktop-release.yml').jobs.source?.steps?.find(step => step.id === 'source')?.run
    if (run === undefined) throw new Error('Missing source validation step')
    const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' }).trimEnd()
    const directory = mkdtempSync(join(tmpdir(), 'desktop-release-source-'))
    try {
      const output = join(directory, 'github-output')
      writeFileSync(output, '')
      writeFileSync(join(directory, 'package.json'), JSON.stringify({ version }))
      const result = spawnSync('bash', ['-c', run], { cwd: directory, encoding: 'utf8', env: {
        ...process.env, GIT_DIR: gitDir, GITHUB_OUTPUT: output, EXPECTED_VERSION: version, DSH_DESKTOP_UPDATE_CHANNEL: channel,
      } })
      if (result.error !== undefined) throw result.error
      if (error === undefined) {
        expect(result.stderr).toBe('')
        expect(result.status).toBe(0)
        expect(readFileSync(output, 'utf8')).toMatch(/^commit=[0-9a-f]{40}\n$/u)
      } else {
        expect(result.status).toBe(1)
        expect(result.stderr).toContain(error)
        expect(readFileSync(output, 'utf8')).toBe('')
      }
    } finally { rmSync(directory, { recursive: true, force: true }) }
  })
})
