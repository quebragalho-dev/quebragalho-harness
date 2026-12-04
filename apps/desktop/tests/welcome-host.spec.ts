/** Native preferences use the private Host cookie only for settings lookup. */
import { expect, it, vi } from 'vitest'
import { connectDesktopWelcome } from '../src/welcome-backend.ts'

const url = 'http://127.0.0.1:3100/'
const cookie = 'dsh-desktop-session=fixture'
const binding = 'fixture-binding'

function connect(namespaces: object[]) {
  const send = vi.fn<typeof fetch>(async (_input, init) => {
    if (typeof init?.body !== 'string') throw new Error('missing settings request')
    const { rpcId } = JSON.parse(init.body) as { rpcId: string }
    return Response.json({ type: 'server-response', rpcId, result: { ok: true, value: { namespaces } } })
  })
  return { send, preferences: connectDesktopWelcome(url, cookie, binding, send) }
}

it('reads native appearance and language without requesting account or credential references', async () => {
  const f = connect([{ ns: 'locale', value: { preference: 'pt' } }, { ns: 'ui-theme', value: { preference: 'dark' } }])
  expect(await f.preferences.read()).toEqual({ localePreference: 'pt', themePreference: 'dark' })
  expect(f.send).toHaveBeenCalledExactlyOnceWith(`${url}api/settings/describe`, expect.objectContaining({ headers: { 'content-type': 'application/json', cookie, 'x-dsh-desktop-binding': binding }, redirect: 'error' }))
})

it('refuses invalid locale metadata rather than opening Welcome with untrusted settings', async () => {
  const f = connect([{ ns: 'locale', value: { preference: 1 } }])
  await expect(f.preferences.read()).rejects.toThrow('invalid locale preference')
})
