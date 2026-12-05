/** Qualify signed feed rejection with the real NSIS updater and no installer execution. */
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import electronUpdater from 'electron-updater'
import { signDesktopUpdate } from '@deepseek-ai/dsh-desktop-publisher/desktop-update-manifest.mjs'
import { DesktopUpdateCoordinator } from '../../../lib/types/update-coordinator.js'
import { DesktopUpdateHttpExecutor } from '../../../lib/types/updates/electron-updater/http-executor.js'
import { DesktopUpdateProvider } from '../../../lib/types/updates/electron-updater/provider.js'

/**
 * Run signed update acceptance, cache reuse and installer handoff checks with inert bytes.
 * @param {string} root Private qualification directory removed by the launcher.
 * @returns {Promise<void>} Resolves after the loopback server closes; no installer is executed.
 */
export async function qualifySignedUpdates(root) {
  await mkdir(root)
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const version = '2.0.0'
  const name = 'qg-code-2.0.0-win-x64.exe'
  const metadata = 'win-x64-stable.yml'
  const signatureName = 'win-x64-signature.json'
  const signedPath = join(root, name)
  let payload = Buffer.from('inert signed payload')
  await writeFile(signedPath, payload)
  const signed = await signDesktopUpdate(signedPath, { version, target: 'win-x64' }, privateKey)
  let manifest = signed
  let downloads = 0
  const digest = () => createHash('sha512').update(payload).digest('base64')
  const assets = [name, metadata, signatureName].map(name => ({ name, state: 'uploaded' }))
  const server = createServer((request, response) => {
    switch (request.url) {
      case '/releases': return response.end(JSON.stringify([{ tag_name: `v${version}`, draft: false, prerelease: false, assets }]))
      case `/download/v${version}/${metadata}`:
        return response.end(JSON.stringify({ version, files: [{ url: name, sha512: digest(), size: payload.length }] }))
      case `/download/v${version}/${signatureName}`: return response.end(manifest)
      case `/download/v${version}/${name}`:
        downloads++
        return response.writeHead(200, { 'Content-Length': payload.length }).end(payload)
      default: return response.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const coordinators = []
  try {
    const origin = `http://127.0.0.1:${server.address().port}/`
    const config = join(root, 'app-update.yml')
    await writeFile(config, 'updaterCacheDirName: manifest-cache\n')
    const forbidden = () => { throw new Error('Installer execution is forbidden') }
    const adapter = { version: '1.0.0', name: 'signed-qualification', isPackaged: true,
      appUpdateConfigPath: config, userDataPath: root, baseCachePath: root,
      whenReady: async () => {}, quit: forbidden, relaunch: forbidden, onQuit: forbidden }
    let installerCalls = 0
    const create = (beforeRestart = async () => true) => {
      const updater = new electronUpdater.NsisUpdater(undefined, adapter)
      updater.logger = null
      updater.disableDifferentialDownload = true
      updater.httpExecutor = new DesktopUpdateHttpExecutor(5000)
      updater.setFeedURL({ provider: 'custom', updateProvider: class extends DesktopUpdateProvider {
        constructor(_options, owner, runtimeOptions) {
          super(owner, { ...runtimeOptions, platform: 'win32' }, 'x64', {
            releases: new URL('releases', origin), downloads: new URL('download/', origin),
          }, publicKey)
        }
      } })
      updater.quitAndInstall = () => { installerCalls++; forbidden() }
      const coordinator = new DesktopUpdateCoordinator(state => state, beforeRestart, updater, () => true, () => adapter.version,
        undefined, 'stable')
      coordinators.push(coordinator)
      return { updater, coordinator }
    }
    const untrusted = create().coordinator
    const savedAsset = assets.pop()
    const missing = await untrusted.check(true)
    assert.equal(missing.failedOperation, 'check')
    assert.match(missing.message, /no signed manifest/)
    assets.push(savedAsset)
    manifest = signed.replace(/"signature":"./, '"signature":"!')
    assert.equal((await untrusted.check(true)).failedOperation, 'check')
    assert.equal(downloads, 0)
    await assert.rejects(untrusted.download(version), /no checked update/)
    manifest = signed

    const installedPath = () => first.updater.installerPath
    const first = create(async () => {
      payload = Buffer.alloc(payload.length, 0x78)
      await writeFile(installedPath(), payload)
      return true
    })
    assert.equal((await first.coordinator.check(true)).phase, 'available')
    assert.equal((await first.coordinator.download(version)).phase, 'ready')
    assert.equal(downloads, 1)
    const rejectedInstall = await first.coordinator.install(version)
    assert.equal(rejectedInstall.failedOperation, 'install')
    assert.match(rejectedInstall.message, /installer SHA-256 does not match/)
    await assert.rejects(first.coordinator.install(version), /not ready/)

    // An untrusted feed and cached checksum can agree with a tampered file, but cannot change the signed digest.
    const cacheInfo = join(first.updater.downloadedUpdateHelper.cacheDirForPendingUpdate, 'update-info.json')
    const cached = JSON.parse(await readFile(cacheInfo, 'utf8'))
    await writeFile(cacheInfo, JSON.stringify({ ...cached, sha512: digest() }))
    const second = create().coordinator
    assert.equal((await second.check(true)).phase, 'available')
    const rejected = await second.download(version)
    assert.equal(rejected.failedOperation, 'download')
    assert.match(rejected.message, /installer SHA-256 does not match/)
    assert.equal(downloads, 1)
    assert.equal(installerCalls, 0)
    console.log('PASS: missing and invalid signatures, tampered reused installer, and tampering during restart preparation rejected')
  } finally {
    for (const coordinator of coordinators) coordinator.dispose()
    server.closeAllConnections()
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}
