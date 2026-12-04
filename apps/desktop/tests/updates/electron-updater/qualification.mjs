/** Real updater channel/cache qualification with inert files; no installer is executed. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { writeFile, readFile, access } from 'node:fs/promises'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import updaterModule from 'electron-updater'
import { selectUpdateChannel } from '../../../lib/types/updates/electron-updater/channel.js'
import { discardDesktopUpdate } from '../../../lib/types/updates/electron-updater/discard.js'
import { DesktopUpdateHttpExecutor } from '../../../lib/types/updates/electron-updater/http-executor.js'
import { DesktopUpdateProvider } from '../../../lib/types/updates/electron-updater/provider.js'
import { signDesktopUpdate } from '@deepseek-ai/dsh-desktop-publisher/desktop-update-manifest.mjs'
import { qualifySignedUpdates } from './signed-qualification.mjs'

async function main() {
  await app.whenReady()
  const root = process.env.DSH_CHANNEL_TEST_ROOT
  assert.ok(root)
  const requests = []
  let version = '2.0.0'
  let payload = Buffer.from('inert channel-switch qualification payload')
  let sha512 = createHash('sha512').update(payload).digest('base64')
  const arch = process.arch
  const os = process.platform === 'darwin' ? 'mac' : 'win'
  const type = os === 'mac' ? 'zip' : 'exe'
  const key = os === 'win' ? generateKeyPairSync('ed25519') : undefined
  const signatureName = 'win-x64-signature.json'
  let signature
  const refreshSignature = async () => {
    if (key === undefined) return
    const fixture = join(root, 'signed-payload-fixture')
    await writeFile(fixture, payload)
    signature = await signDesktopUpdate(fixture, { target: 'win-x64', version }, key.privateKey)
  }
  await refreshSignature()
  const server = createServer((request, response) => {
    const path = request.url.split('?')[0]
    requests.push({ path, headers: request.headers })
    const prerelease = version.includes('-')
    const metadata = `${os}-${arch}-${prerelease ? 'nightly' : 'stable'}.yml`
    const artifact = `qg-code-${version}-${os}-${arch}.${type}`
    if (path === '/releases') {
      response.end(JSON.stringify([{ tag_name: `v${version}`, draft: false, prerelease,
        assets: [metadata, artifact, ...(key === undefined ? [] : [signatureName])].map(name => ({ name, state: 'uploaded' })) }]))
    } else if (key !== undefined && path === `/download/v${version}/${signatureName}`) {
      response.end(signature)
    } else if (path === `/download/v${version}/${artifact}`) {
      response.writeHead(200, { 'Content-Length': payload.length })
      response.end(payload)
    } else if (path === `/download/v${version}/${metadata}`) {
      response.end(JSON.stringify({ version, files: [{ url: artifact, sha512, size: payload.length }] }))
    } else response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}/`
  const setProvider = updater => updater.setFeedURL({ provider: 'custom', updateProvider: class extends DesktopUpdateProvider {
    constructor(_options, owner, runtimeOptions) {
      super(owner, runtimeOptions, arch, { releases: new URL('releases', origin), downloads: new URL('download/', origin) }, key?.publicKey)
    }
  } })
  const forbidden = () => { throw new Error('Installer execution is forbidden') }
  let ownedUpdater
  try {
    const config = join(root, 'app-update.yml')
    await writeFile(config, `provider: generic\nurl: ${origin}\nchannel: stable\nupdaterCacheDirName: cache\n`)
    const adapter = { version: '1.0.0', name: 'channel-test', isPackaged: true,
      appUpdateConfigPath: config, userDataPath: root, baseCachePath: root,
      whenReady: async () => {}, quit: forbidden, relaunch: forbidden, onQuit: forbidden }
    const Target = process.platform === 'darwin' ? updaterModule.MacUpdater : updaterModule.NsisUpdater
    const target = new Target(undefined, adapter)
    ownedUpdater = target
    target.logger = null
    target.autoDownload = false
    target.autoInstallOnAppQuit = false
    target.disableDifferentialDownload = true
    target.httpExecutor = new DesktopUpdateHttpExecutor(5000)
    setProvider(target)
    target.quitAndInstall = forbidden
    target.on('error', () => {}) // Awaited check/download promises report failures.

    selectUpdateChannel(target, 'stable')
    assert.equal((await target.checkForUpdates()).isUpdateAvailable, true)
    assert.ok(requests.at(-1).path.endsWith(`/${os}-${arch}-stable.yml`))
    assert.equal(target.allowDowngrade, false)
    assert.equal(target.allowPrerelease, false)
    version = '2.1.0-rc.1'
    await refreshSignature()
    await discardDesktopUpdate(target)
    assert.equal((await target.checkForUpdates()).isUpdateAvailable, false)
    selectUpdateChannel(target, 'nightly')
    assert.equal((await target.checkForUpdates()).isUpdateAvailable, true)
    assert.ok(requests.at(-1).path.endsWith(`/${os}-${arch}-nightly.yml`))
    await target.downloadUpdate()
    assert.ok(requests.at(-1).path.endsWith(`/qg-code-${version}-${os}-${arch}.${type}`))
    assert.ok(requests.every(request => request.headers['x-user-staging-id'] === undefined))
    const helper = target.downloadedUpdateHelper
    const file = helper.file
    assert.ok(file)
    assert.deepEqual(await readFile(file), payload)
    const pending = helper.cacheDirForPendingUpdate
    const cachedInfo = await readFile(join(pending, 'update-info.json'))
    const oldPayload = Buffer.from(payload)
    const proxy = target.server
    if (process.platform === 'darwin') assert.equal(proxy.listening, true)
    await discardDesktopUpdate(target)
    selectUpdateChannel(target, 'stable')
    if (proxy) assert.equal(proxy.listening, false)
    assert.equal(helper.file, null)
    assert.equal(helper.packageFile, null)
    assert.equal(target.updateInfoAndProvider, null)
    await assert.rejects(access(file), { code: 'ENOENT' })
    await assert.rejects(target.downloadUpdate())
    // A later process can encounter files that a previous process could not remove.
    await writeFile(file, oldPayload)
    await writeFile(join(pending, 'update-info.json'), cachedInfo)
    version = '2.2.0-rc.1'
    payload = Buffer.from('different release after obsolete cache survived')
    sha512 = createHash('sha512').update(payload).digest('base64')
    await refreshSignature()
    const recovered = new Target(undefined, adapter)
    ownedUpdater = recovered
    recovered.logger = null
    recovered.autoDownload = false
    recovered.autoInstallOnAppQuit = false
    recovered.disableDifferentialDownload = true
    recovered.httpExecutor = new DesktopUpdateHttpExecutor(5000)
    setProvider(recovered)
    recovered.quitAndInstall = forbidden
    recovered.on('error', () => {})
    selectUpdateChannel(recovered, 'nightly')
    await recovered.checkForUpdates()
    await recovered.downloadUpdate()
    assert.ok(requests.every(request => request.headers['x-user-staging-id'] === undefined))
    assert.deepEqual(await readFile(recovered.downloadedUpdateHelper.file), payload)
    assert.equal(recovered.downloadedUpdateHelper.versionInfo.version, '2.2.0-rc.1')
    console.log('PASS: obsolete cache rejected by a new updater instance; current payload verified')
    console.log('PASS: real provider channel switching, eligible GitHub metadata, identifier-free requests, and proxy retirement')
  } finally {
    try {
      if (ownedUpdater) await discardDesktopUpdate(ownedUpdater)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
  }
}
void main().then(() => qualifySignedUpdates(join(process.env.DSH_CHANNEL_TEST_ROOT, 'signed')))
  .then(() => app.exit(0), error => { console.error(error); app.exit(1) })
