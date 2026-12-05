import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readDesktopIssueUrl } from '../../desktop-host/src/issue-url.ts'
import { prepareRuntimeManifests } from '../scripts/prepare-runtime-manifests.ts'
import { verifyDesktopRuntime, writeDesktopRuntime } from '../src/runtime-tree.ts'
import { runtimeFixture } from './runtime-fixture.ts'

it('seals dependency metadata that remains unchanged by archive preparation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'runtime-manifests-'))
  const fixture = runtimeFixture(root)
  try {
    const directory = join(root, 'node_modules/example/node_modules/nested')
    mkdirSync(directory, { recursive: true })
    const manifest = join(directory, 'package.json')
    writeFileSync(manifest, JSON.stringify({ name: 'nested', version: '1.0.0',
      scripts: { test: 'vitest' }, keywords: ['example'], bugs: 'https://example.com',
      main: 'index.js', dependencies: { runtime: '1.0.0' } }))
    await expect(verifyDesktopRuntime(root, fixture.release.version)).rejects.toThrow('integrity')
    await prepareRuntimeManifests(root)
    expect(JSON.parse(readFileSync(manifest, 'utf8'))).toEqual({ name: 'nested', version: '1.0.0',
      main: 'index.js', dependencies: { runtime: '1.0.0' } })
    writeDesktopRuntime(root, fixture.release, fixture.sharedPackages.map(entry => entry.name))
    await prepareRuntimeManifests(root)
    await verifyDesktopRuntime(root, fixture.release.version)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('reads the Host issue tracker after packaging cleans the dependency manifest', async () => {
  const root = mkdtempSync(join(tmpdir(), 'runtime-host-manifest-'))
  try {
    const directory = join(root, 'node_modules', '@deepseek-ai', 'dsh-desktop-host')
    mkdirSync(directory, { recursive: true })
    const manifest = join(directory, 'package.json')
    copyFileSync(new URL('../../desktop-host/package.json', import.meta.url), manifest)
    await prepareRuntimeManifests(root)
    expect(readDesktopIssueUrl(manifest)).toBe('https://github.com/quebragalho-dev/quebragalho-harness/issues')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each([
  ['non-object manifest', null],
  ['missing settings', {}],
  ['non-object settings', { dsh: null }],
  ['missing URL', { dsh: {} }],
  ['non-string URL', { dsh: { issueUrl: 42 } }],
  ['malformed URL', { dsh: { issueUrl: 'not a URL' } }],
  ['non-HTTPS URL', { dsh: { issueUrl: 'http://example.org/issues' } }],
])('names the Host manifest field for a %s', (_label, contents) => {
  const root = mkdtempSync(join(tmpdir(), 'runtime-host-issue-url-'))
  try {
    const manifest = join(root, 'package.json')
    writeFileSync(manifest, JSON.stringify(contents))
    expect(() => readDesktopIssueUrl(manifest)).toThrow(/dsh\.issueUrl must be an HTTPS URL string/u)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
