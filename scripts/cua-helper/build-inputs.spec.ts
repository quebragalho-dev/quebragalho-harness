/** Byte-level source reuse survives unrelated releases and invalidates changed build inputs. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { loadDesktopPackageEnvironment } from '../../apps/desktop/scripts/desktop-package-environment.mjs'
import { cuaHelperBuildKey, cuaHelperSourceDigest, cuaHelperSourceMatches, readCuaSigningSettings } from './build-inputs.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'cua-inputs-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const git = (...args: string[]): void => { execFileSync('git', args, { cwd: root, stdio: 'pipe' }) }
  const files = {
    'package.json': JSON.stringify({ version: '1.0.0', packageManager: 'pnpm@11.28.5' }),
    'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    'packages/experimental/cua-macos/native/Package.swift': '// swift package\n',
    'packages/experimental/cua-macos/native/Sources/Main.swift': 'print("one")\n',
    'scripts/cua-helper/package.ts': 'build helper',
    'apps/desktop/scripts/notarize-macos.mjs': 'notarize helper',
    '.github/workflows/desktop-release.yml': 'release configuration',
  }
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  git('init', '--quiet')
  git('add', '.')
  return { root, git, source: join(root, 'packages/experimental/cua-macos/native/Sources/Main.swift') }
}

it('keeps identical source bytes across product versions and unrelated edits', () => {
  const f = fixture()
  const before = cuaHelperSourceDigest(f.root)
  writeFileSync(join(f.root, 'package.json'), JSON.stringify({ version: '2.0.0', packageManager: 'pnpm@11.28.5' }))
  utimesSync(f.source, new Date('2001-01-01'), new Date('2001-01-01'))
  expect(cuaHelperSourceDigest(f.root)).toBe(before)
  writeFileSync(f.source, 'print("two")\n')
  expect(cuaHelperSourceDigest(f.root)).not.toBe(before)
})

it('resolves the configured signing file outside Desktop dependencies', () => {
  const f = fixture()
  const config = join(f.root, 'config')
  mkdirSync(join(config, 'secrets'), { recursive: true })
  writeFileSync(join(config, 'secrets/macos-signing.env'), 'CSC_LINK=./signing.p12\nDSH_DESKTOP_MACOS_TEAM_ID=ABCDEFGHIJ\n')
  const environment = { DSH_PACKAGING_CONFIG_DIR: config, DSH_PACKAGING_PRESET: 'production' }
  expect(readCuaSigningSettings(environment)).toMatchObject({ CSC_LINK: join(config, 'secrets/signing.p12') })
  expect(() => readCuaSigningSettings({ ...environment, DSH_PACKAGING_PRESET: 'invalid' })).toThrow('preset')
})

it('compares the tracked helper source with a GitHub commit tree', async () => {
  const f = fixture()
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--quiet', '-m', 'fixture')
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: f.root, encoding: 'utf8' }).trim()
  const tree = execFileSync('git', ['ls-tree', '-r', '--format=%(objectname) %(path)', commit], { cwd: f.root, encoding: 'utf8' })
    .trim().split('\n').map((line) => {
      const [sha, path] = line.split(' ')
      if (!sha || !path) throw new Error('invalid fixture tree')
      return { path, mode: '100644', type: 'blob', sha }
    })
  const api = async (path: string): Promise<unknown> => {
    if (path.endsWith(`git/trees/${commit}?recursive=1`)) return { truncated: false, tree }
    throw new Error(`unexpected GitHub fixture request ${path}`)
  }
  expect(await cuaHelperSourceMatches(f.root, 'owner/repo', commit, api)).toBe(true)
})

it('uses the same signing inputs for the helper and Desktop package key', () => {
  const f = fixture()
  const config = join(f.root, 'config')
  mkdirSync(join(config, 'presets'), { recursive: true })
  mkdirSync(join(config, 'secrets'))
  writeFileSync(join(config, 'presets/production.env'), 'DSH_DESKTOP_AUTO_UPDATE_ENV=production\n')
  writeFileSync(join(config, 'secrets/signing.p12'), 'fixture certificate')
  writeFileSync(join(config, 'secrets/macos-signing.env'), 'CSC_LINK=./signing.p12\nDSH_DESKTOP_MACOS_TEAM_ID=ABCDEFGHIJ\nDSH_DESKTOP_MACOS_SIGNING_IDENTITY=Fixture (ABCDEFGHIJ)\n')
  const environment = { DSH_PACKAGING_CONFIG_DIR: config, DSH_PACKAGING_PRESET: 'production' }
  const source = cuaHelperSourceDigest(f.root)
  const run = (_command: string, args: string[]): string => args.join(' ')
  expect(cuaHelperBuildKey(source, readCuaSigningSettings(environment), run))
    .toBe(cuaHelperBuildKey(source, loadDesktopPackageEnvironment('darwin', environment), run))
})
