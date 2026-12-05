/** Opt-in integration test against the current user's macOS Keychain. */
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { qgCredentialVault } from '../src/qg-vault.ts'

it('accepts only a nonempty QG key that can be sent verbatim in an HTTP header', () => {
  expect(qgCredentialVault.accepts('qg-sk-synthetic')).toBe(true)
  for (const value of ['sk-synthetic', 'qg-sk-', 'qg-sk-synthetic\n', 'qg-sk-invalid\r\nheader']) {
    expect(qgCredentialVault.accepts(value)).toBe(false)
  }
})

it.runIf(process.platform === 'darwin' && process.env.QG_TEST_KEYCHAIN === '1')(
  'creates, reopens and deletes an isolated synthetic Desktop item', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'qg-keychain-smoke-'))
    const filename = join(directory, '.credentials.yaml')
    try {
      const entry = await qgCredentialVault.open(filename)
      if (entry === undefined) throw new Error('macOS Keychain has no file mode')
      expect(await entry.read()).toBeUndefined()
      const synthetic = `qg-sk-${randomUUID()}`
      try {
        await entry.write(synthetic)
        const reopened = await qgCredentialVault.open(filename)
        expect(await reopened?.read() === synthetic).toBe(true)
      } finally {
        await entry.remove()
      }
      expect(await entry.read()).toBeUndefined()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }, 30_000,
)
