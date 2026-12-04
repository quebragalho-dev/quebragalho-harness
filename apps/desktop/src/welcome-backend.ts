/** Read the native window's language and theme preferences from the authenticated Host. */
import { randomUUID } from 'node:crypto'

interface WelcomePreferences {
  localePreference: string | null
  themePreference: 'light' | 'dark' | 'system'
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Connect native preferences to the installed Host; the cookie stays in Main.
 * @param hostUrl - URL of the owned Desktop Host.
 * @param cookie - Main's private authentication header.
 * @param binding - Main-process proof bound to the application renderer.
 * @param send - HTTP client for Host requests.
 * @returns Reader for native language and theme preferences.
 */
export function connectDesktopWelcome(hostUrl: string, cookie: string, binding: string, send: typeof fetch = fetch): {
  read(): Promise<WelcomePreferences>
  readLocalePreference(): Promise<string | null>
} {
  const read = async (): Promise<WelcomePreferences> => {
    const rpcId = randomUUID()
    const method = 'settings/describe'
    const response = await send(new URL(`/api/${method}`, hostUrl).href, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', cookie, 'x-dsh-desktop-binding': binding },
      body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args: {} } }),
    })
    if (!response.ok) throw new Error('desktop welcome: Host settings request failed')
    const envelope: unknown = await response.json()
    if (!record(envelope) || envelope.type !== 'server-response' || envelope.rpcId !== rpcId
      || !record(envelope.result) || envelope.result.ok !== true || !record(envelope.result.value)
      || !Array.isArray(envelope.result.value.namespaces)) throw new Error('desktop welcome: invalid Host settings reply')
    const namespaces: unknown[] = envelope.result.value.namespaces
    const locale = namespaces.find(item => record(item) && item.ns === 'locale')
    if (!record(locale) || !record(locale.value)
      || (locale.value.preference !== undefined && typeof locale.value.preference !== 'string')) {
      throw new Error('desktop welcome: invalid locale preference')
    }
    const theme = namespaces.find(item => record(item) && item.ns === 'ui-theme')
    const preference = record(theme) && record(theme.value) ? theme.value.preference : undefined
    if (theme !== undefined && preference !== 'dark' && preference !== 'light' && preference !== 'system') {
      console.warn('desktop appearance: invalid Host theme preference; using system appearance')
    }
    return { localePreference: locale.value.preference ?? null,
      themePreference: preference === 'dark' || preference === 'light' ? preference : 'system' }
  }
  return { read, readLocalePreference: async () => (await read()).localePreference }
}

/** The preferences reader used by the Desktop shell. */
export type DesktopWelcomeBackend = ReturnType<typeof connectDesktopWelcome>
