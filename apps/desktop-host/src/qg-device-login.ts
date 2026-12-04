/** Desktop profile plugin owning one QG sign-in attempt and its secret-free projection. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-authorization'
import type { QgAccountLogin } from '@deepseek-ai/dsh-qg-account/types'
import z from '@deepseek-ai/schemastery'
import { deviceClock, resolveDeviceConfig, runDeviceFlow, type DeviceConfig } from './qg-device-flow.ts'
import { qgCredentialVault } from './qg-vault.ts'
import type { DesktopDeviceState, DeviceChallenge, DeviceOutcome } from './types.ts'

/** Stable Desktop Cordis row name. */
export const name = 'desktop-qg-device-login'
/** The Host authorizes and commits through the existing credential services. */
export const inject = ['authorization', 'credentials']
/** Device grant settings, validated before the flow is registered. */
export type Config = DeviceConfig
/** YAML fields accepted by the Desktop device grant. */
export const Config: z<Config> = z.object({
  clientId: z.string(), trustedOrigin: z.string(), deviceCodeUrl: z.string(), deviceTokenUrl: z.string(),
  requestTimeoutMs: z.number().min(1).max(2_147_483_647).step(1),
})

/** Private entry consumed by the Desktop Host's parent channel. */
interface DeviceLogin {
  status(): Promise<DesktopDeviceState>
  start(publish: (state: DesktopDeviceState) => void): boolean
  cancel(): Promise<void>
}

interface Attempt {
  cancel: AbortController
  publish: (state: DesktopDeviceState) => void
  done: Promise<void>
  network?: Promise<DeviceOutcome>
  challenge?: DeviceChallenge
  outcome?: DeviceOutcome
}

/** This registration is not part of the public Cordis catalog. */
export type DeviceLoginContext = Context & { readonly desktopDeviceLogin: DeviceLogin }

/**
 * Register the Desktop flow and its process-local control surface.
 * @param ctx - the Desktop profile's plugin context.
 * @param config - the validated device grant settings.
 */
export function apply(ctx: Context, config: Config): void {
  const spec = resolveDeviceConfig(config)
  const { key } = qgCredentialVault
  let active: Attempt | undefined
  let paused = false
  const status: DeviceLogin['status'] = async () => {
    const state = await ctx.credentials.describeRecord(key)
    return { phase: 'idle', configured: state.configured, fileStorage: state.storage === 'file' }
  }
  const cancel = async (): Promise<void> => {
    const attempt = active
    if (attempt === undefined) return
    attempt.cancel.abort()
    await attempt.done
  }
  ctx.effect(() => ctx.authorization.registerFlow({
    key, label: 'QG Code', methods: [{ id: 'device', label: 'QG Code' }],
    async run(session) {
      const attempt = active
      if (attempt === undefined) throw new Error('Start QG sign-in in the Desktop welcome window')
      attempt.network = runDeviceFlow(spec, deviceClock, {
        signal: session.signal, accepts: key => qgCredentialVault.accepts(key),
        commit: key => session.commit({ kind: 'api-key', key }),
        challenge(view) { attempt.challenge = view; attempt.publish({ phase: 'waiting', challenge: view, origin: spec.trustedOrigin }) },
      })
      attempt.outcome = await attempt.network
      if (attempt.outcome !== 'approved') throw new Error('QG device sign-in did not complete')
    },
  }), 'Desktop QG device authorization')
  const start: DeviceLogin['start'] = (publish) => {
    if (paused || active !== undefined) return false
    const controller = new AbortController()
    const attempt: Attempt = { cancel: controller, publish, done: Promise.resolve() }
    active = attempt
    attempt.done = (async () => {
      publish({ phase: 'waiting', origin: spec.trustedOrigin })
      let fileStorage = false
      try {
        const before = await ctx.credentials.describeRecord(key)
        if (controller.signal.aborted) { publish({ phase: 'cancelled', fileStorage: false, mayHaveIssued: false }); return }
        if (before.error !== undefined) { publish({ phase: 'error', fileStorage: false, mayHaveIssued: false }); return }
        if (before.configured) { publish({ phase: 'approved', fileStorage: before.storage === 'file', mayHaveIssued: false }); return }
        const result = await ctx.authorization.begin({ key, signal: controller.signal, interaction: {
          notify() {}, prompt: () => Promise.reject(new Error('QG device sign-in does not prompt for input')),
        } })
        if (result.status !== 'authorized') {
          await attempt.network
          attempt.outcome = 'cancelled'
        } else {
          fileStorage = (await ctx.credentials.describeRecord(key)).storage === 'file'
        }
      } catch (_authorizationFailure) {
        if (attempt.outcome === undefined || attempt.outcome === 'approved') attempt.outcome = 'error'
      }
      const phase = attempt.outcome ?? 'error'
      publish({ phase, ...(attempt.challenge === undefined ? {} : { challenge: attempt.challenge }), fileStorage,
        mayHaveIssued: attempt.challenge !== undefined && (phase === 'error' || phase === 'cancelled') })
    })().finally(() => { active = undefined })
    return true
  }
  const service: DeviceLogin = { start, status, cancel }
  const privateContext = ctx as DeviceLoginContext
  privateContext.provide('desktopDeviceLogin', service)
  const admission: QgAccountLogin = {
    pause() { paused = true; return cancel() },
    resume() { paused = false },
  }
  ctx.provide('qgAccountLogin', admission)
  ctx.effect(() => cancel, 'Desktop QG device login teardown')
}
