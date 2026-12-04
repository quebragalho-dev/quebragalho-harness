/** Desktop-only account data and local credential removal. */
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { credentialKey, normalizeApiKey } from '@deepseek-ai/dsh-credentials'
import { principalOf, Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import Schema from '@deepseek-ai/schemastery'
import type { ZodType } from 'zod'
import { balance, keyInfo, resolveAccountConfig, retryAfter, usage, usagePath, type Config, type Spec } from './protocol.ts'
import type { QgAccountState, QgBalance, QgKeyInfo, QgRead, QgReadFailure, QgSignOut, QgUsage, QgUsageQuery } from './types.ts'

const key = credentialKey('qg-account', 'default')
const MAX_RESPONSE_BYTES = 1024 * 1024
const millis = () => Schema.number().required().min(1).max(2_147_483_647).step(1)
const Config = Schema.object({ baseUrl: Schema.string().required(), requestTimeoutMs: millis(), maxCooldownMs: millis() })

interface Generation {
  controller: AbortController
  fingerprint?: string
  cooldown: number
  pending: Map<string, Promise<QgRead<unknown>>>
}

function generation(): Generation {
  return { controller: new AbortController(), cooldown: 0, pending: new Map() }
}

function failed(code: QgReadFailure): { status: 'failed'; code: QgReadFailure } { return { status: 'failed', code } }

/** Owner-facing account operations for the credential held by the Desktop Host. */
export default class QgAccount extends TypertRemoteService {
  static inject = ['credentials', 'qgAccountLogin']
  static Config = Config
  private readonly spec: Spec
  private current = generation()
  private closed = false
  private blocked = false
  private removal: Promise<QgSignOut> | undefined

  /** @param ctx - Desktop Host with credential storage and device login. @param config - validated account settings. */
  constructor(ctx: Context, config: Config) {
    const spec = resolveAccountConfig(config)
    super(ctx, 'qgAccount')
    this.spec = spec
    ctx.on('credentials/record-updated', (updated) => { if (updated === key) this.invalidate() })
    ctx.effect(() => async () => {
      this.closed = true
      this.invalidate()
      await this.removal
    }, 'QG account lifetime')
  }

  /**
   * Inspect local credential storage without contacting QG.
   * @returns credential presence, storage failure, or a pending sign-out.
   */
  @Remote
  async state(): Promise<QgAccountState> {
    this.requireOwner()
    if (this.blocked) return { status: 'sign-out-pending' }
    if (this.closed) return { status: 'storage-error' }
    const current = this.current
    try {
      const info = await this.ctx.credentials.describeRecord(key)
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- sign-out can close admission while the vault read awaits.
      if (this.blocked) return { status: 'sign-out-pending' }
      if (current !== this.current) return { status: 'storage-error' }
      if (info.error === 'CREDENTIAL_LOGOUT_PENDING') return { status: 'sign-out-pending' }
      if (info.error !== undefined) return { status: 'storage-error' }
      return info.configured ? { status: 'configured', fileStorage: info.storage === 'file' } : { status: 'signed-out' }
    } catch (_storageFailure) { return { status: 'storage-error' } }
  }

  /**
   * Read the live wallet without caching a settled response.
   * @returns wallet balances with their original decimal precision.
   */
  @Remote
  balance(): Promise<QgRead<QgBalance>> {
    this.requireOwner()
    return this.read('balance', balance)
  }

  /**
   * Read token usage for the account or this key.
   * @param query - optional window and scope; omitted fields use QG defaults.
   * @returns usage counters with the input-plus-output total, or `null` for an unknown total.
   */
  @Remote
  usage(query: QgUsageQuery): Promise<QgRead<QgUsage>> {
    this.requireOwner()
    const path = usagePath(query, Date.now())
    return path === undefined ? Promise.resolve(failed('invalid-range')) : this.read(path, usage)
  }

  /**
   * Read non-secret metadata for the current QG key.
   * @returns the key's metadata without the credential value.
   */
  @Remote
  keyInfo(): Promise<QgRead<QgKeyInfo>> {
    this.requireOwner()
    return this.read('key', keyInfo)
  }

  /**
   * Close admission, cancel local login and reads, and verify credential removal.
   * @returns the local removal result and a notice that site deletion is separate.
   */
  @Remote
  signOut(): Promise<QgSignOut> {
    this.requireOwner()
    if (this.removal !== undefined) return this.removal
    if (this.closed) return Promise.resolve({ status: 'failed', code: 'storage' })
    this.blocked = true
    this.invalidate()
    const login = this.ctx.qgAccountLogin
    this.removal = (async (): Promise<QgSignOut> => {
      try {
        await login.pause()
        await this.ctx.credentials.deleteRecord(key)
        if (!this.closed) login.resume()
        this.blocked = false
        return { status: 'signed-out', notice: 'key-still-valid' }
      } catch (_removalFailure) { return { status: 'failed', code: 'storage' } }
    })().finally(() => { this.removal = undefined })
    return this.removal
  }

  private requireOwner(): void {
    if (principalOf(this.ctx.invocation) !== undefined) {
      throw new RemoteError('qg-account/owner-required', 'QG account requires the Desktop owner.', {})
    }
  }

  private invalidate(): void {
    const previous = this.current
    this.current = generation()
    previous.controller.abort()
  }

  private async read<T>(path: string, projection: ZodType<T>): Promise<QgRead<T>> {
    if (this.blocked || this.closed) return { status: 'unavailable' }
    let current = this.current
    let secret: string | undefined
    try {
      const record = await this.ctx.credentials.readRecord(key)
      if (record === undefined) return { status: 'unavailable' }
      secret = record.kind === 'api-key' ? record.key : undefined
    } catch (_storageFailure) { return current !== this.current ? { status: 'unavailable' } : failed('storage') }
    if (current !== this.current) return { status: 'unavailable' }
    if (secret === undefined || !secret.startsWith('qg-sk-') || secret.length === 6) return failed('storage')
    const normalized = normalizeApiKey(secret)
    if (!normalized.ok || normalized.value !== secret) return failed('storage')

    const fingerprint = createHash('sha256').update(secret).digest('hex')
    if (current.fingerprint !== undefined && current.fingerprint !== fingerprint) {
      this.invalidate()
      current = this.current
    }
    current.fingerprint = fingerprint
    let pending = current.pending.get(path)
    if (pending === undefined) {
      const remaining = Math.ceil(current.cooldown - performance.now())
      if (remaining > 0) return { status: 'rate-limited', retryAfterMs: remaining }
      const pendingReads = current.pending
      pending = this.request(current, path, secret).finally(() => { pendingReads.delete(path) })
      pendingReads.set(path, pending)
    }
    const result = await pending
    if (current !== this.current) return { status: 'unavailable' }
    if (result.status !== 'ready') return result
    const parsed = projection.safeParse(result.value)
    if (!parsed.success || JSON.stringify(parsed.data).includes(JSON.stringify(secret).slice(1, -1))) return failed('protocol')
    return { status: 'ready', value: parsed.data }
  }

  private async request(current: Generation, path: string, secret: string): Promise<QgRead<unknown>> {
    const timeout = AbortSignal.timeout(this.spec.requestTimeoutMs)
    const signal = AbortSignal.any([timeout, current.controller.signal])
    let response: Response
    try {
      response = await fetch(new URL(path, this.spec.base), {
        redirect: 'manual', signal, headers: { authorization: `Bearer ${secret}`, accept: 'application/json' },
      })
    } catch (_networkFailure) { return failed(timeout.aborted ? 'timeout' : 'network') }
    if (!response.ok) {
      void response.body?.cancel().catch((_bodyFailure: unknown) => undefined) // No error body is consumed.
      switch (response.status) {
        case 401: return failed('invalid-key')
        case 403: return failed('forbidden')
        case 429: {
          const delay = retryAfter(response.headers.get('retry-after'), Date.now(), this.spec.maxCooldownMs)
          if (delay !== null) current.cooldown = Math.max(current.cooldown, performance.now() + delay)
          return { status: 'rate-limited', retryAfterMs: delay }
        }
        case 503: return failed('service-unavailable')
        default: return failed('protocol')
      }
    }
    try {
      const reader = response.body?.getReader()
      if (reader === undefined) return failed('protocol')
      const decoder = new TextDecoder('utf-8', { fatal: true })
      let bytes = 0
      let text = ''
      try {
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          bytes += chunk.value.byteLength
          if (bytes > MAX_RESPONSE_BYTES) return failed('protocol')
          text += decoder.decode(chunk.value, { stream: true })
        }
        const value: unknown = JSON.parse(text + decoder.decode())
        return { status: 'ready', value }
      } finally {
        void reader.cancel().catch((_bodyFailure: unknown) => undefined)
      }
    } catch (_bodyFailure) { return failed(timeout.aborted ? 'timeout' : 'protocol') }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context { qgAccount: QgAccount }
}
