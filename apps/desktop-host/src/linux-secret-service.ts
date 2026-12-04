/** In-process policy for proving absence of the Linux Secret Service without inspecting a native error. */
import { execFile } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

const bus = 'org.freedesktop.DBus'
const service = 'org.freedesktop.secrets'
const exec = promisify(execFile)
const BUS_REPLY_TIMEOUT_MS = 2_000

/**
 * Probe only the session bus; neither arguments nor the child environment carry credentials.
 * @param environment - Desktop Host process environment, not used as a credential source.
 * @param uid - Host OS user id.
 * @returns True only when there is no local session bus, or the bus confirms no registered or activatable service.
 */
export async function linuxSecretServiceAbsent(environment: NodeJS.ProcessEnv, uid: number): Promise<boolean> {
  const { DBUS_SESSION_BUS_ADDRESS, DISPLAY, XDG_RUNTIME_DIR } = environment
  if (DBUS_SESSION_BUS_ADDRESS === undefined) {
    if (DISPLAY !== undefined) return false
    const runtime = XDG_RUNTIME_DIR ?? `/run/user/${String(uid)}`
    if (!isAbsolute(runtime)) return false
    try {
      await lstat(join(runtime, 'bus'))
      return false
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ENOENT'
    }
  }
  // Never autolaunch a second session bus to check for a service on the current one.
  if (!/^unix:(?:path|abstract)=[^;]+$/u.test(DBUS_SESSION_BUS_ADDRESS)) return false
  try {
    const env = { DBUS_SESSION_BUS_ADDRESS }
    const names = async (method: 'ListNames' | 'ListActivatableNames'): Promise<string[]> => {
      const { stdout } = await exec('/usr/bin/dbus-send', [
        '--session', '--print-reply', `--reply-timeout=${String(BUS_REPLY_TIMEOUT_MS)}`,
        `--dest=${bus}`, '/org/freedesktop/DBus', `${bus}.${method}`,
      ], { env, encoding: 'utf8', timeout: BUS_REPLY_TIMEOUT_MS, maxBuffer: 64 * 1024 })
      const reply = /^method return [^\n]*\n +array \[\n((?: +string "[\w.:-]+"\n)*) +\]\s*$/u.exec(stdout)
      if (reply?.[1] === undefined) throw new Error('Unrecognized session bus reply')
      return [...reply[1].matchAll(/"[\w.:-]+"/gu)].map(match => match[0].slice(1, -1))
    }
    if ((await names('ListActivatableNames')).includes(service)) return false
    const running = await names('ListNames')
    return running.includes(bus) && !running.includes(service)
  } catch (_probeFailure) {
    // A failed probe proves nothing. The native backend must answer or fail closed.
    return false
  }
}
