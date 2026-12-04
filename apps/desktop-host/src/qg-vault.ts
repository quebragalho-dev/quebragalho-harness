/** QG Code's private OS credential slot, owned by the Desktop Host. */
import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { credentialKey, normalizeApiKey } from '@deepseek-ai/dsh-credentials'
import type { CredentialVault } from '@deepseek-ai/dsh-credentials-local'
import { linuxSecretServiceAbsent } from './linux-secret-service.ts'

/** The native item is separate from the CLI's service and from other Desktop homes. */
export const qgCredentialVault: CredentialVault = {
  key: credentialKey('qg-account', 'default'),
  accepts(value) {
    const check = normalizeApiKey(value)
    return value.startsWith('qg-sk-') && value.length > 'qg-sk-'.length && check.ok && check.value === value
  },
  async open(filename) {
    const linux = process.platform === 'linux'
    if (!linux && process.platform !== 'darwin' && process.platform !== 'win32') {
      throw new Error('No supported system vault on this platform')
    }
    // Require a working native payload even when this Linux session has no service.
    const { AsyncEntry } = await import('@napi-rs/keyring')
    if (linux && process.getuid !== undefined && await linuxSecretServiceAbsent(process.env, process.getuid())) {
      return undefined
    }
    const storePath = join(await realpath(dirname(filename)), basename(filename))
    const account = createHash('sha256').update(storePath).digest('hex')
    const entry = new AsyncEntry('QG Code Desktop', account, linux ? { linux: { store: 'secret-service' } } : undefined)
    return {
      read: async () => (await entry.getPassword()) ?? undefined,
      write: value => entry.setPassword(value),
      async remove() { await entry.deleteCredential() },
    }
  },
}
