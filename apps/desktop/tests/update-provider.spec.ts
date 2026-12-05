import { createHash } from 'node:crypto'
import { createServer, type IncomingHttpHeaders, type RequestOptions } from 'node:http'
import { parse } from 'semver'
import type { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor.js'
import { expect, it } from 'vitest'
import { DesktopUpdateProvider } from '../src/updates/electron-updater/provider.ts'

const target = 'mac-arm64'
const digest = createHash('sha512').update('fixture').digest('base64')
const release = (version: string, draft = false, prerelease = false, arch = target) => ({
  tag_name: `v${version}`, draft, prerelease,
  assets: [`qg-code-${version}-${arch}.zip`, `${arch}-${prerelease ? 'nightly' : 'stable'}.yml`]
    .map(name => ({ state: 'uploaded', name })),
})

it('leaves an Intel installation unchanged when the new release has only Apple Silicon assets', async () => {
  const executor = { async request() { return JSON.stringify([release('0.2.3-alpha.3', false, true)]) } } as object as ElectronHttpExecutor
  const provider = new DesktopUpdateProvider({ currentVersion: parse('0.2.3-alpha.2')!, channel: 'nightly' },
    { executor, isUseMultipleRangeRequest: false, platform: 'darwin' }, 'x64')
  const result = await provider.getLatestVersion()
  expect(result.version).toBe('0.2.3-alpha.2')
  expect(provider.resolveFiles(result)).toEqual([])
})

it('selects a newer GitHub release for the installed target and channel without sending a staging identifier', async () => {
  const requests: { path: string; headers: IncomingHttpHeaders }[] = []
  const listing = [release('9.0.0', true), release('8.0.0-rc.1', false, true), release('7.0.0', false, false, 'mac-x64'),
    release('4.0.0'), release('5.0.0'), release('6.0.0-rc.1'), release('2.0.0')]
  let wrongAsset = false
  const server = createServer((req, res) => {
    const path = req.url ?? ''
    requests.push({ path, headers: req.headers })
    if (path === '/releases') { res.end(JSON.stringify(listing)); return }
    const version = /\/download\/v([^/]+)\//u.exec(path)?.[1]
    const name = wrongAsset ? 'https://other.example/' : `qg-code-${version}-${target}.zip`
    res.end(JSON.stringify({ version, files: [{ url: name, sha512: digest, size: 7 }] }))
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('missing loopback address')
    const origin = `http://127.0.0.1:${address.port}`
    const executor = { async request(options: RequestOptions) {
      const res = await fetch(`${origin}${options.path}`, { headers: new Headers(Object.entries(options.headers ?? {})
        .map(([name, value]): [string, string] => [name, String(value)])) })
      return res.text()
    } } as object as ElectronHttpExecutor
    const updater = { currentVersion: parse('3.0.0')!, channel: 'stable' }
    const provider = new DesktopUpdateProvider(updater, { executor, isUseMultipleRangeRequest: false, platform: 'darwin' }, 'arm64', {
      releases: new URL(`${origin}/releases`), downloads: new URL(`${origin}/download/`),
    })
    provider.setRequestHeaders({ 'x-user-staging-id': 'do-not-send' })
    const stable = await provider.getLatestVersion()
    expect(stable.version).toBe('5.0.0')
    expect(provider.resolveFiles(stable)[0]?.url.href).toBe(`${origin}/download/v5.0.0/qg-code-5.0.0-mac-arm64.zip`)
    updater.channel = 'nightly'
    expect((await provider.getLatestVersion()).version).toBe('8.0.0-rc.1')
    expect(requests.map(request => request.path)).toEqual([
      '/releases', '/download/v5.0.0/mac-arm64-stable.yml', '/releases', '/download/v8.0.0-rc.1/mac-arm64-nightly.yml',
    ])
    expect(requests.every(request => request.headers['x-user-staging-id'] === undefined)).toBe(true)
    wrongAsset = true
    await expect(provider.getLatestVersion()).rejects.toThrow('release metadata does not match the tagged asset')
    updater.currentVersion = parse('9.0.0')!
    expect(provider.resolveFiles(await provider.getLatestVersion())).toEqual([])
  } finally {
    await new Promise<void>((resolve, reject) => { server.close((error) => { if (error) reject(error); else resolve() }) })
  }
})
