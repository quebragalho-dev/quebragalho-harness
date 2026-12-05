import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { signDesktopUpdate, VerifiedDesktopUpdateManifest } from '../src/desktop-update-manifest.mjs'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')

it.each([
  { target: 'win-x64', name: 'qg-code-1.2.3-win-x64.exe' },
  { target: 'linux-x64', name: 'qg-code-1.2.3-linux-x86_64.AppImage' },
] as const)('authorizes only the selected $target release and its exact bytes', async ({ target, name }) => {
  const root = await mkdtemp(join(tmpdir(), 'qg-update-manifest-'))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const path = join(root, name)
  const update = { version: '1.2.3', target }
  await writeFile(path, 'valid fixture')
  const text = await signDesktopUpdate(path, update, privateKey)
  const verified = VerifiedDesktopUpdateManifest.read(text, update, publicKey)
  expect(verified.name).toBe(name)
  expect(verified.size).toBe(13)
  await expect(verified.verifyFile(path)).resolves.toBeUndefined()
  const wrongKey = generateKeyPairSync('ed25519').publicKey
  expect(() => VerifiedDesktopUpdateManifest.read(text, update, wrongKey)).toThrow('manifest signature verification failed')
  expect(() => VerifiedDesktopUpdateManifest.read(text, { ...update, version: '1.2.4' }, publicKey)).toThrow('signed manifest does not match')
  const wrongTarget = target === 'win-x64' ? 'linux-x64' : 'win-x64'
  expect(() => VerifiedDesktopUpdateManifest.read(text, { version: '1.2.3', target: wrongTarget }, publicKey))
    .toThrow('signed manifest does not match')
  const signed = JSON.parse(text) as { manifest: string; signature: string }
  const altered = Buffer.from(signed.manifest, 'base64').toString('utf8').replace(name, 'other.bin')
  expect(() => VerifiedDesktopUpdateManifest.read(
    JSON.stringify({ ...signed, manifest: Buffer.from(altered).toString('base64') }), update, publicKey,
  )).toThrow('manifest signature verification failed')
  await writeFile(path, 'other fixture')
  await expect(verified.verifyFile(path)).rejects.toThrow('installer SHA-256 does not match')
  await writeFile(path, 'truncated')
  await expect(verified.verifyFile(path)).rejects.toThrow('expected size')
})
