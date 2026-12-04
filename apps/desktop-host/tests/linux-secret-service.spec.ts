/** Fake only the external D-Bus diagnostic process; exercise the absence policy with real paths. */
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { beforeEach, expect, it, vi } from 'vitest'
import { linuxSecretServiceAbsent } from '../src/linux-secret-service.ts'

vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util')
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: vi.fn() }) }
})

const execute = vi.mocked(promisify(execFile))
const session = { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/session/bus' }
const bus = 'org.freedesktop.DBus'
const secrets = 'org.freedesktop.secrets'

function reply(...names: string[]) {
  const values = names.map(name => `      string "${name}"\n`).join('')
  return { stdout: `method return time=1.2 sender=${bus} -> destination=:1.1 serial=3 reply_serial=2\n   array [\n${values}   ]\n`, stderr: '' }
}

beforeEach(() => { execute.mockReset() })

it('accepts a successful session-bus report with no running or activatable Secret Service', async () => {
  execute.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply(bus, ':1.1'))
  await expect(linuxSecretServiceAbsent(session, 1000)).resolves.toBe(true)
})

it.each(['activatable', 'running', 'malformed', 'permission denied', 'timeout', 'unknown failure'])('does not infer absence from %s', async (condition) => {
  if (condition === 'activatable') execute.mockResolvedValueOnce(reply(secrets))
  else if (condition === 'running') execute.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply(bus, secrets))
  else if (condition === 'malformed') execute.mockResolvedValueOnce({ stdout: 'not a bus reply', stderr: '' })
  else execute.mockRejectedValueOnce(new Error(condition))
  await expect(linuxSecretServiceAbsent(session, 1000)).resolves.toBe(false)
})

it('requires more than an unset D-Bus address when a session socket might exist', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'qg-dbus-smoke-'))
  try {
    await expect(linuxSecretServiceAbsent({ XDG_RUNTIME_DIR: runtime }, 1000)).resolves.toBe(true)
    await writeFile(join(runtime, 'bus'), 'fault fixture')
    await expect(linuxSecretServiceAbsent({ XDG_RUNTIME_DIR: runtime }, 1000)).resolves.toBe(false)
    await expect(linuxSecretServiceAbsent({ DISPLAY: ':0', XDG_RUNTIME_DIR: runtime }, 1000)).resolves.toBe(false)
    await expect(linuxSecretServiceAbsent({ DBUS_SESSION_BUS_ADDRESS: 'autolaunch:' }, 1000)).resolves.toBe(false)
    expect(execute).not.toHaveBeenCalled()
  } finally {
    await rm(runtime, { recursive: true, force: true })
  }
})
