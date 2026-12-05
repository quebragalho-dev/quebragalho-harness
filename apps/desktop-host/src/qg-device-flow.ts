/** QG device grant transport. Only the Host sees the device code and the resulting key. */
import { performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import type { DeviceChallenge, DeviceOutcome } from './types.ts'

const QG_ORIGIN = 'https://app.quebragalho.dev'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'
const MAX_BODY = 1024 * 1024
const MAX_TIMER = 2_147_483_647

/** Cordis configuration for the Desktop-only device grant. */
export interface DeviceConfig {
  /** Registered OAuth client; defaults to the CLI's client. */
  clientId?: string
  /** Exact approved HTTPS origin for both endpoints and browser destinations. */
  trustedOrigin?: string
  /** Form POST endpoint that starts the grant. */
  deviceCodeUrl?: string
  /** Form POST endpoint that polls for the grant result. */
  deviceTokenUrl?: string
  /** Maximum time for one request, including its response body. */
  requestTimeoutMs?: number
}

interface DeviceSpec {
  clientId: string
  trustedOrigin: string
  deviceCodeUrl: URL
  deviceTokenUrl: URL
  requestTimeoutMs: number
}

function safeUrl(raw: unknown, origin?: string): URL | undefined {
  if (typeof raw !== 'string' || raw.length > 2048) return undefined
  const url = URL.parse(raw)
  return url?.protocol === 'https:' && url.username === '' && url.password === ''
    && (origin === undefined || url.origin === origin) ? url : undefined
}

/**
 * Resolve the Desktop device grant settings without retaining unvalidated URLs.
 * @param config - Settings from the Desktop Cordis row.
 * @returns The approved origin and both validated endpoints.
 */
export function resolveDeviceConfig(config: DeviceConfig): DeviceSpec {
  const clientId = config.clientId ?? 'quebragalho-cli'
  const origin = safeUrl(config.trustedOrigin ?? QG_ORIGIN)
  const code = safeUrl(config.deviceCodeUrl ?? `${QG_ORIGIN}/api/cli/v1/auth/device/code`, origin?.origin)
  const token = safeUrl(config.deviceTokenUrl ?? `${QG_ORIGIN}/api/cli/v1/auth/device/token`, origin?.origin)
  if (!origin || origin.href !== `${origin.origin}/` || !code || !token || code.search || code.hash || token.search || token.hash) {
    throw new Error('QG device login requires HTTPS endpoints on its configured origin, without credentials, query or fragment.')
  }
  if (!/^[A-Za-z0-9._~-]{1,128}$/u.test(clientId)) throw new Error('QG device login clientId is invalid.')
  const requestTimeoutMs = config.requestTimeoutMs ?? 15_000
  if (!Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs < 1 || requestTimeoutMs > MAX_TIMER) {
    throw new Error('QG device login requestTimeoutMs is invalid.')
  }
  return { clientId, trustedOrigin: origin.origin, deviceCodeUrl: code, deviceTokenUrl: token, requestTimeoutMs }
}

interface DeviceClock {
  now(): number
  wait(ms: number, signal: AbortSignal): Promise<void>
}

/** Monotonic clock for poll spacing and expiration. */
export const deviceClock: DeviceClock = {
  now: () => performance.now(),
  wait: async (ms, signal) => { await sleep(ms, undefined, { signal }) },
}

interface DeviceSession {
  signal: AbortSignal
  challenge(view: DeviceChallenge): void
  accepts(key: string): boolean
  commit(key: string): Promise<void>
}

function positiveSeconds(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.min(MAX_TIMER, raw * 1000) : fallback
}

async function post(url: URL, form: Record<string, string>, signal: AbortSignal, timeout: number) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  })
  const retry = response.headers.get('retry-after')?.trim() ?? ''
  if (response.status === 429) {
    await response.body?.cancel()
    return { status: 429, body: {}, retryAfter: /^\d+$/u.test(retry) ? Math.min(MAX_TIMER, Number(retry) * 1000) : 0 }
  }
  const reader = response.body?.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let json = ''
  if (reader !== undefined) {
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      bytes += next.value.byteLength
      if (bytes > MAX_BODY) {
        await reader.cancel()
        throw new Error('Device login response is too large')
      }
      json += decoder.decode(next.value, { stream: true })
    }
  }
  const value: unknown = JSON.parse(json + decoder.decode())
  const body = typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return { status: response.status, body, retryAfter: 0 }
}

/**
 * Run one device grant. The site may have issued a key even if local commit fails.
 * @param spec - Validated endpoints and client.
 * @param clock - Monotonic polling clock.
 * @param session - Host-owned cancellation, display notification and credential commit.
 * @returns A terminal state without HTTP bodies, secrets, or upstream error text.
 */
export async function runDeviceFlow(spec: DeviceSpec, clock: DeviceClock, session: DeviceSession): Promise<DeviceOutcome> {
  const { clientId, trustedOrigin, requestTimeoutMs } = spec
  const { signal } = session
  let expires = Infinity
  let committing = false
  try {
    const { status, body } = await post(spec.deviceCodeUrl, { client_id: clientId }, signal, requestTimeoutMs)
    const deviceCode = body['device_code']
    const userCode = body['user_code']
    const verification = safeUrl(body['verification_uri'], trustedOrigin)
    if (status < 200 || status >= 300 || typeof deviceCode !== 'string' || deviceCode.trim() === '' || deviceCode.length > 4096
      || typeof userCode !== 'string' || !/^[A-Za-z0-9-]{1,32}$/u.test(userCode) || userCode.startsWith('qg-sk-')
      || userCode === deviceCode || !verification) return 'error'
    const complete = safeUrl(body['verification_uri_complete'], trustedOrigin)
    // Do not project a link carrying the private code or a QG key.
    const safeDisplay = (url: URL): boolean => {
      try {
        const text = decodeURIComponent(url.href)
        return !text.includes(deviceCode) && !text.includes('qg-sk-')
      } catch (_malformedUrl) {
        return false
      }
    }
    if (!safeDisplay(verification)) return 'error'
    const browser = complete && safeDisplay(complete) ? complete : verification
    expires = clock.now() + positiveSeconds(body['expires_in'], 600_000)
    let interval = Math.max(1000, positiveSeconds(body['interval'], 5000))
    let delay = interval
    signal.throwIfAborted()
    session.challenge({ userCode, verificationUri: verification.href, browserUrl: browser.href })
    for (;;) {
      await clock.wait(Math.min(delay, Math.max(0, expires - clock.now())), signal)
      signal.throwIfAborted()
      const remaining = Math.floor(expires - clock.now())
      if (remaining <= 0) return 'expired'
      const { status, body, retryAfter } = await post(spec.deviceTokenUrl, {
        grant_type: DEVICE_GRANT, client_id: clientId, device_code: deviceCode,
      }, signal, Math.min(remaining, requestTimeoutMs))
      signal.throwIfAborted()
      if (clock.now() >= expires) return 'expired'
      if (status >= 200 && status < 300) {
        const key = [body['api_key'], body['key'], body['access_token']]
          .find((candidate): candidate is string => typeof candidate === 'string' && session.accepts(candidate))
        if (key === undefined) return 'error'
        committing = true
        await session.commit(key)
        return 'approved'
      }
      if (status === 429) { delay = Math.max(retryAfter, interval); continue }
      switch (body['error']) {
        case 'slow_down': interval = Math.min(MAX_TIMER, interval + 5000); break
        case 'authorization_pending': break
        case 'expired_token': return 'expired'
        case 'access_denied': return 'denied'
        default: return 'error'
      }
      delay = interval
    }
  } catch (_requestOrCommitFailure) {
    if (!committing && signal.aborted) return 'cancelled'
    return !committing && clock.now() >= expires ? 'expired' : 'error'
  }
}
