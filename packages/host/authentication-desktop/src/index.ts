/** Desktop's private credential verifier, registered as an ordinary Connection provider. */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'

/** Stable plugin name. */
export const name = 'host-authentication-desktop'
/** Connection creates Peers; ConnectionAuthentication owns credential verifiers. */
export const inject = ['connection', 'connection.authentication']

/** In-memory startup input supplied by the Desktop process owner. */
export interface Config {
  /** Read the credential already validated on the private parent IPC channel. */
  readSecret: () => string
  /** Read the per-Host generation delivered over the private parent IPC channel. */
  readGeneration: () => string
}

/**
 * Own one Desktop Peer and the verifier accepting its private credential.
 * The credential flows only between the Electron main process and its owned Host, never into the browser cookie jar.
 * @param ctx - plugin scope owning the Peer and registration.
 * @param config - in-memory credential reader from the Desktop startup owner.
 */
export function apply(ctx: Context, config: Config): void {
  const secret = config.readSecret()
  const expected = Buffer.from(secret, 'ascii')
  const generation = config.readGeneration()
  const peer = ctx.connection.createPeer({ principal: { kind: 'owner' } })
  ctx.connection.authentication.register({
    authenticate(request) {
      const cookie = request.headers instanceof Headers ? request.headers.get('cookie') : request.headers.cookie
      if (typeof cookie !== 'string') return undefined
      let value: string | undefined
      for (const part of cookie.split(';')) {
        const equals = part.indexOf('=')
        if (equals < 0 || part.slice(0, equals).trim() !== 'dsh-desktop-session') continue
        if (value !== undefined) return undefined
        value = part.slice(equals + 1).trim()
      }
      if (value === undefined || !/^[A-Za-z0-9_-]{43}$/u.test(value)) return undefined
      const actual = Buffer.from(value, 'ascii')
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined
      const binding = request.headers instanceof Headers ? request.headers.get('x-dsh-desktop-binding') : request.headers['x-dsh-desktop-binding']
      const internal = request.headers instanceof Headers ? request.headers.get('x-dsh-desktop-internal') : request.headers['x-dsh-desktop-internal']
      if (typeof internal === 'string') {
        const actualInternal = Buffer.from(internal, 'ascii')
        if (actualInternal.length === expected.length && timingSafeEqual(actualInternal, expected)) return peer
      }
      if (typeof binding !== 'string') return undefined
      const parts = binding.split('.')
      const [bindingGeneration, webContentsId, bindingMac] = parts
      if (parts.length !== 3 || bindingGeneration !== generation || !/^\d+$/u.test(webContentsId ?? '')
        || !/^[A-Za-z0-9_-]{43}$/u.test(bindingMac ?? '')) return undefined
      const message = `${bindingGeneration}:${webContentsId}`
      const expectedBinding = createHmac('sha256', secret).update(message).digest('base64url')
      const actualBinding = Buffer.from(bindingMac ?? '', 'ascii')
      const expectedBytes = Buffer.from(expectedBinding, 'ascii')
      return actualBinding.length === expectedBytes.length && timingSafeEqual(actualBinding, expectedBytes) ? peer : undefined
    },
  })
}
