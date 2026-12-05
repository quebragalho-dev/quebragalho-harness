/** Sign and verify QG update manifests and installer bytes. */

import { createHash, sign, verify } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { valid } from 'semver'
import { z } from 'zod'

const signedTarget = z.enum(['win-x64', 'linux-x64'])
const sha256 = z.string().regex(/^[a-f0-9]{64}$/u)
const version = z.string().refine(value => valid(value) === value)
const manifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  version,
  target: signedTarget,
  name: z.string(),
  size: z.number().int().positive(),
  sha256,
})
const envelope = z.strictObject({
  manifest: z.string().min(1).max(2048).regex(/^[A-Za-z0-9+/]+={0,2}$/u),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/u),
})

/** @typedef {{version: string, target: 'win-x64' | 'linux-x64'}} DesktopSignedUpdate */

/**
 * @param {DesktopSignedUpdate} update Release version and target.
 * @returns Exact installer filename for the signed update.
 */
export function desktopSignedUpdateName(update) {
  return update.target === 'win-x64'
    ? `qg-code-${update.version}-win-x64.exe`
    : `qg-code-${update.version}-linux-x86_64.AppImage`
}

/**
 * @param {DesktopSignedUpdate['target']} target Target carrying a signed installer.
 * @returns Manifest asset name, including its signature envelope.
 */
export function desktopUpdateManifestName(target) {
  return `${target}-signature.json`
}

async function fileDigest(path, expectedSize) {
  const entry = await lstat(path)
  if (!entry.isFile() || (expectedSize !== undefined && entry.size !== expectedSize)) {
    throw new Error('desktop update: installer is not a regular file of the expected size')
  }
  const mode = process.platform === 'win32' ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW
  const file = await open(path, mode)
  try {
    const before = await file.stat()
    if (!before.isFile() || entry.dev !== before.dev || entry.ino !== before.ino || entry.size !== before.size) {
      throw new Error('desktop update: installer changed before verification')
    }
    const hash = createHash('sha256')
    let size = 0
    for await (const chunk of file.createReadStream({ autoClose: false, end: before.size })) {
      size += chunk.length
      hash.update(chunk)
    }
    const after = await lstat(path)
    if (!after.isFile() || after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size
      || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs || size !== before.size) {
      throw new Error('desktop update: installer changed during verification')
    }
    return { size, sha256: hash.digest('hex') }
  } finally { await file.close() }
}

/** A manifest whose signature and release identity have been checked. */
export class VerifiedDesktopUpdateManifest {
  #manifest

  constructor(manifest) { this.#manifest = manifest }

  /** Exact filename named by the verified manifest. */
  get name() { return this.#manifest.name }

  /** Exact byte size named by the verified manifest. */
  get size() { return this.#manifest.size }

  /**
   * @param {string} text Manifest envelope text from the selected GitHub release.
   * @param {DesktopSignedUpdate} update Expected version and target from selection, not from the manifest.
   * @param {import('node:crypto').KeyObject} publicKey Ed25519 public key pinned by the caller.
   * @returns An authorization for one file identity, or throws before any executable download.
   */
  static read(text, update, publicKey) {
    if (text.length > 4096 || publicKey.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') {
      throw new Error('desktop update: invalid manifest envelope or signing key')
    }
    const { manifest, signature } = envelope.parse(JSON.parse(text))
    const bytes = Buffer.from(manifest, 'base64')
    if (!verify(null, bytes, publicKey, Buffer.from(signature, 'base64'))) {
      throw new Error('desktop update: manifest signature verification failed')
    }
    const data = manifestSchema.parse(JSON.parse(bytes.toString('utf8')))
    if (data.version !== update.version || data.target !== update.target || data.name !== desktopSignedUpdateName(update)) {
      throw new Error('desktop update: signed manifest does not match the selected release')
    }
    return new VerifiedDesktopUpdateManifest(data)
  }

  /**
   * @param {string} path Local installer returned by the updater, including a reused cache entry.
   * @returns Resolves only if the complete file matches the signed size and SHA-256 digest.
   */
  async verifyFile(path) {
    const actual = await fileDigest(path, this.#manifest.size)
    if (actual.sha256 !== this.#manifest.sha256) throw new Error('desktop update: installer SHA-256 does not match the signed manifest')
  }
}

/**
 * @param {string} path Absolute or working-directory-relative path to the finished installer.
 * @param {DesktopSignedUpdate} update Release version and installer target.
 * @param {import('node:crypto').KeyObject} privateKey Ed25519 private key; never persisted by this function.
 * @returns Detached-signature envelope over the exact manifest bytes.
 */
export async function signDesktopUpdate(path, update, privateKey) {
  if (privateKey.type !== 'private' || privateKey.asymmetricKeyType !== 'ed25519') throw new Error('desktop update: expected an Ed25519 private key')
  const bytes = Buffer.from(JSON.stringify(manifestSchema.parse({
    schemaVersion: 1, version: update.version, target: update.target, name: desktopSignedUpdateName(update), ...await fileDigest(path),
  })))
  return `${JSON.stringify({ manifest: bytes.toString('base64'), signature: sign(null, bytes, privateKey).toString('base64') })}\n`
}
