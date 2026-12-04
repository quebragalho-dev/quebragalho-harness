/** Verified native storage and the restartable transition from the local credential file. */
import type { ApiKeyRecord, CredentialKey, CredentialRecord, CredentialRecordErrorCode } from '@deepseek-ai/dsh-credentials'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { readFile, readdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

/** One native password slot. A missing item is not a failed read or delete. */
export interface VaultEntry {
  /** @returns The password, or `undefined` only when the item is absent. */
  read(): Promise<string | undefined>
  /** @param password - replacement to store, without logging it. */
  write(password: string): Promise<void>
  /** Removes the item or confirms it was absent. Rejects an uncertain outcome. */
  remove(): Promise<void>
}

/** In-process native adapter for exactly one record; never supplied by YAML. */
export interface CredentialVault {
  /** The only record the adapter owns. */
  readonly key: CredentialKey
  /**
   * Check the owner's password format before a read or write.
   * @param value - candidate password.
   * @returns Whether it belongs to this record's owner.
   */
  accepts(value: string): boolean
  /**
   * Open the slot without reading its password.
   * @param filename - absolute credential document path, also the namespace of its writer lock.
   * @returns A native slot, or `undefined` only after confirming that the OS service is absent and file storage is permitted.
   */
  open(filename: string): Promise<VaultEntry | undefined>
}

/** Private launch provision, excluded from the model-facing Cordis catalog. */
export type VaultContext = Context & { readonly credentialVault: CredentialVault }

const messages: Record<CredentialRecordErrorCode, string> = {
  CREDENTIAL_FILE_UNAVAILABLE: 'Cannot access the protected credential file. Check its permissions and retry.',
  CREDENTIAL_INVALID_RECORD: 'The protected credential is not a valid API key. Remove it and sign in again.',
  CREDENTIAL_LOGOUT_PENDING: 'Local sign-out is unfinished. Retry sign-out before using this account.',
  CREDENTIAL_MIGRATION_PENDING: 'The key is in the system vault, but its file copy could not be removed. Check file permissions and retry.',
  CREDENTIAL_VAULT_CONFLICT: 'The vault and file contain different keys. Neither was replaced. Sign out before signing in again.',
  CREDENTIAL_VAULT_UNAVAILABLE: 'The system vault could not complete the operation. Unlock or restore it and retry.',
}

/** A protected credential failure safe to report without leaking native or filesystem diagnostics. */
export class CredentialVaultError extends HarnessError {
  constructor(override readonly code: CredentialRecordErrorCode) {
    super(messages[code], code)
  }
}

/** An attempt to write in the vault pins the record there until verified sign-out. */
type Phase = 'vault' | 'logout-vault' | 'logout-file' | undefined

type Location = { storage: 'file' } | { storage: 'vault'; entry: VaultEntry }

/** A fresh read under the document lock. Never retained by the provider. */
interface VaultState {
  location: Location
  record: ApiKeyRecord | undefined
}

/** One protected-record operation; the caller keeps the document lock for its entire lifetime. */
export class VaultTransaction {
  private readonly phasePath: string

  constructor(
    private readonly vault: CredentialVault,
    private readonly filename: string,
    private readonly legacy: CredentialRecord | undefined,
    private readonly writeFileRecord: (record: ApiKeyRecord | undefined) => Promise<void>,
  ) {
    this.phasePath = `${filename}.vault-state`
  }

  /**
   * Resolve the protected record and reconcile a valid legacy copy before use.
   * @returns The active location and record after any verified migration.
   */
  async read(): Promise<VaultState> {
    const phase = await this.readPhase()
    if (phase === 'logout-vault' || phase === 'logout-file') {
      throw new CredentialVaultError('CREDENTIAL_LOGOUT_PENDING')
    }
    const entry = await this.native(() => this.vault.open(this.filename))
    const legacy = this.legacy === undefined ? undefined : this.validated(this.legacy)
    if (entry === undefined) {
      if (phase === 'vault') throw new CredentialVaultError('CREDENTIAL_VAULT_UNAVAILABLE')
      return { location: { storage: 'file' }, record: legacy }
    }
    const location = { storage: 'vault', entry } as const
    const password = await this.native(() => entry.read())
    const stored = password === undefined ? undefined : this.validated({ kind: 'api-key', key: password })
    if (stored !== undefined) {
      if (phase !== 'vault') await this.writePhase('vault')
      if (legacy !== undefined && legacy.key !== stored.key) {
        throw new CredentialVaultError('CREDENTIAL_VAULT_CONFLICT')
      }
    }
    if (legacy === undefined) return { location, record: stored }
    if (stored === undefined) await this.writeVerified(entry, legacy, phase)
    try {
      await this.removeTemporaryCopies()
      await this.writeFileRecord(undefined)
    } catch (_fileCleanupFailure) {
      throw new CredentialVaultError('CREDENTIAL_MIGRATION_PENDING')
    }
    return { location, record: legacy }
  }

  /**
   * Replace the protected record without switching storage modes mid-operation.
   * @param location - location established by {@link read} while holding the same lock.
   * @param record - replacement to validate and persist.
   * @returns The record after the write is verified.
   */
  async write(location: Location, record: CredentialRecord): Promise<ApiKeyRecord> {
    const next = this.validated(record)
    if (location.storage === 'file') await this.writeFileRecord(next)
    else await this.writeVerified(location.entry, next, await this.readPhase())
    return next
  }

  /** Block future reads durably before removing the file copy and then the vault item. */
  async remove(): Promise<void> {
    const phase = await this.readPhase()
    const pending = phase === 'vault' || phase === 'logout-vault' ? 'logout-vault' : 'logout-file'
    if (phase !== pending) await this.writePhase(pending)
    await this.removeTemporaryCopies()
    if (this.legacy !== undefined) await this.writeFileRecord(undefined)
    const entry = await this.native(() => this.vault.open(this.filename))
    if (entry === undefined) {
      if (pending === 'logout-vault') throw new CredentialVaultError('CREDENTIAL_VAULT_UNAVAILABLE')
    } else {
      if (pending === 'logout-file') await this.writePhase('logout-vault')
      await this.native(() => entry.remove())
    }
    await rm(this.phasePath, { force: true })
  }

  private validated(record: CredentialRecord): ApiKeyRecord & { readonly key: string } {
    if (record.kind !== 'api-key' || record.key === undefined || record.env !== undefined || !this.vault.accepts(record.key)) {
      throw new CredentialVaultError('CREDENTIAL_INVALID_RECORD')
    }
    return { kind: 'api-key', key: record.key }
  }

  private async writeVerified(entry: VaultEntry, record: ApiKeyRecord & { readonly key: string }, phase: Phase): Promise<void> {
    if (phase !== 'vault') await this.writePhase('vault')
    await this.native(async () => {
      await entry.write(record.key)
      if (await entry.read() !== record.key) throw new CredentialVaultError('CREDENTIAL_VAULT_UNAVAILABLE')
    })
  }

  private async removeTemporaryCopies(): Promise<void> {
    const dir = dirname(this.filename)
    const prefix = `${basename(this.filename)}.`
    // Under the writer lock, any remaining atomic-write scratch copy is uncommitted and has no writer.
    for (const name of await readdir(dir)) {
      if (name.startsWith(prefix) && /^[a-f0-9]{12}\.tmp$/u.test(name.slice(prefix.length))) {
        await rm(join(dir, name), { force: true })
      }
    }
  }

  private async readPhase(): Promise<Phase> {
    let phase: string
    try {
      phase = await readFile(this.phasePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
    switch (phase) {
      case 'vault\n': return 'vault'
      case 'logout-vault\n': return 'logout-vault'
      case 'logout-file\n': return 'logout-file'
      default: throw new CredentialVaultError('CREDENTIAL_FILE_UNAVAILABLE')
    }
  }

  private async writePhase(phase: Exclude<Phase, undefined>): Promise<void> {
    await writeFileAtomic(this.phasePath, `${phase}\n`, { mode: 0o600, dirMode: 0o700 })
  }

  private async native<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (_nativeFailure) {
      // Native errors can embed the password. Do not retain their cause.
      throw new CredentialVaultError('CREDENTIAL_VAULT_UNAVAILABLE')
    }
  }
}
