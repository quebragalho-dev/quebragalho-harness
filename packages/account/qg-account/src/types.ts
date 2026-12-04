/** Client-safe projections of the local QG credential and the account API. */
import type {} from '@deepseek-ai/cordis'
import type { Branded } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-typert-protocol'

/** Host control of Desktop device-login admission during local removal. */
export interface QgAccountLogin {
  /**
   * Refuse new attempts immediately and cancel the active one.
   * @returns completion of the cancellation or any previously admitted commit.
   */
  pause(): Promise<void>
  /** Reopen admission after verified removal. */
  resume(): void
}

declare module '@deepseek-ai/cordis' {
  interface Context { qgAccountLogin: QgAccountLogin }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A non-owner Peer attempted a Desktop QG account operation. */
    'qg-account/owner-required': Record<string, never>
  }
}

/** Credential presence is local and does not imply that QG still accepts the key. */
export type QgAccountState = { status: 'configured'; fileStorage: boolean }
  | { status: 'signed-out' } | { status: 'storage-error' } | { status: 'sign-out-pending' }

/** Money arrives in exact decimal strings; null is not a zero balance. */
export interface QgBalance {
  currency: 'BRL'
  available: string | null
  default: string | null
  bonus: string | null
}

/** Optional RFC 3339 bounds; QG defaults omitted bounds to its last 24 hours and omitted scope to the account. */
export interface QgUsageQuery {
  from?: string
  to?: string
  scope?: 'user' | 'key'
}

/** Response window and counters; cached tokens are already part of input tokens. */
export interface QgUsage {
  from: string
  to: string
  scope: 'user' | 'key'
  requests: number | null
  input_tokens: number | null
  output_tokens: number | null
  cached_input_tokens: number | null
  total_tokens: number | null
}

/** Identifier of a key, not an authenticator. */
export type QgKeyId = Branded<'QgKeyId'>

/** QG key metadata; null allowed_models means all plan models, zero limits mean unlimited. */
export interface QgKeyInfo {
  id: QgKeyId | null
  name: string | null
  key_prefix: string | null
  created_at: string | null
  allowed_models: string[] | null
  plan: { code: string | null; type: string | null } | null
  limits?: Record<string, number | null> | null
}

/** Stable read failures; the API's error text and request metadata are not exposed. */
export type QgReadFailure = 'invalid-range' | 'storage' | 'network' | 'timeout' | 'protocol'
  | 'invalid-key' | 'forbidden' | 'service-unavailable'

/** An on-demand read returns data, a failure, or the remaining server-directed cooldown. */
export type QgRead<T> = { status: 'ready'; value: T } | { status: 'failed'; code: QgReadFailure }
  | { status: 'rate-limited'; retryAfterMs: number | null } | { status: 'unavailable' }

/** A successful logout deletes the local key, not the key issued by the site. */
export type QgSignOut = { status: 'signed-out'; notice: 'key-still-valid' } | { status: 'failed'; code: 'storage' }
