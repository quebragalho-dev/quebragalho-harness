/** Create a GitHub Release signature asset from a finished QG installer. */

import { createPrivateKey, createPublicKey } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { desktopUpdatePublicKey } from '@deepseek-ai/dsh-desktop-publisher/desktop-update-public-key.mjs'
import {
  desktopSignedUpdateName, desktopUpdateManifestName, signDesktopUpdate, type DesktopSignedUpdate,
} from '@deepseek-ai/dsh-desktop-publisher/desktop-update-manifest.mjs'

const { values } = parseArgs({ options: {
  target: { type: 'string' }, version: { type: 'string' }, installer: { type: 'string' }, 'key-file': { type: 'string' },
} })
const { target, version, installer, 'key-file': keyFile } = values
if ((target !== 'win-x64' && target !== 'linux-x64') || version === undefined || installer === undefined || keyFile === undefined) {
  throw new Error('Usage: sign-update-manifest --target win-x64|linux-x64 --version <version> --installer <file> --key-file <file>')
}
const update: DesktopSignedUpdate = { target, version }
if (basename(installer) !== desktopSignedUpdateName(update)) throw new Error('desktop update: installer name does not match the version and target')
const details = await lstat(keyFile)
if (!details.isFile() || (process.platform !== 'win32' && (details.mode & 0o777) !== 0o600)) {
  throw new Error('desktop update: private key must be a regular file with permissions 0600 on POSIX')
}
let key
try { key = createPrivateKey(await readFile(keyFile)) } catch (_invalidKey) {
  // Do not propagate parser diagnostics from a file containing private key bytes.
  throw new Error('desktop update: cannot read Ed25519 private key')
}
const actual = createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64')
if (actual !== desktopUpdatePublicKey) throw new Error('desktop update: private key does not match the public key pinned by QG Code')
const manifest = join(dirname(installer), desktopUpdateManifestName(target))
await writeFile(manifest, await signDesktopUpdate(installer, update, key), { flag: 'wx' })
console.log(`desktop update: wrote ${manifest}`)
