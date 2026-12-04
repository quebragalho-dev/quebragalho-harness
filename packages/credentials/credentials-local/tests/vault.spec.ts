import { Context } from '@deepseek-ai/cordis'
import * as atomic from '@deepseek-ai/dsh-atomic-write'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { inspect } from 'node:util'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { LocalCredentialProvider, type CredentialVault } from '../src/index.ts'

const key = credentialKey('qg-account', 'default')
const other = credentialKey('other', 'default')
const secret = 'qg-sk-synthetic-fixture'
const record = { kind: 'api-key', key: secret } as const

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'qg-vault-'))
  const path = join(dir, '.credentials.yaml')
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  let password: string | undefined
  const read = vi.fn(async () => password)
  const write = vi.fn(async (value: string) => { password = value })
  const remove = vi.fn(async () => { password = undefined })
  const open = vi.fn<CredentialVault['open']>().mockResolvedValue({ read, write, remove })
  const vault: CredentialVault = { key, accepts: value => value.startsWith('qg-sk-'), open }
  const events: string[] = []
  const logs: unknown[] = []
  let dispose: (() => Promise<void>) | undefined
  const boot = async (native = true, watch = false) => {
    const ctx = new Context()
    ctx.on('credentials/record-updated', (changed) => { events.push(changed) })
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation((...args) => { logs.push(args) })
    onTestFinished(() => { warn.mockRestore() })
    if (native) LocalCredentialProvider.provideVault(ctx, vault)
    const fiber = ctx.plugin(LocalCredentialProvider, { path, watch })
    dispose = async () => { await fiber.dispose() }
    onTestFinished(dispose)
    await fiber
    return ctx.credentials
  }
  const seed = async () => {
    const file = await boot(false)
    await file.modifyRecord(other, async () => ({ kind: 'api-key', key: 'unrelated' }))
    await file.modifyRecord(key, async () => record)
  }
  return { path, boot, seed, read, write, remove, open, events, logs, close: () => dispose?.() }
}

it('reports failed file cleanup and finishes it after restart without rewriting the native key', async () => {
  const f = await fixture()
  await f.seed()
  const writeAtomic = atomic.writeFileAtomic
  const failure = vi.spyOn(atomic, 'writeFileAtomic').mockImplementation((path, contents, options) => {
    if (path === f.path) return Promise.reject(new Error(secret))
    return writeAtomic(path, contents, options)
  })
  onTestFinished(() => { failure.mockRestore() })
  const credentials = await f.boot()
  expect(await credentials.describeRecord(key)).toMatchObject({ configured: false, error: 'CREDENTIAL_MIGRATION_PENDING' })
  expect(await readFile(f.path, 'utf8')).toContain(secret)
  expect(await f.read()).toBe(secret)
  expect(f.write).toHaveBeenCalledOnce()

  const store = await f.open(f.path)
  f.open.mockResolvedValue(undefined)
  await expect(credentials.readRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_VAULT_UNAVAILABLE' })
  f.open.mockResolvedValue(store)
  failure.mockRestore()
  const restarted = await f.boot()
  expect(await restarted.readRecord(key)).toEqual(record)
  expect(f.write).toHaveBeenCalledOnce()
  expect(await readFile(f.path, 'utf8')).not.toContain(secret)
  expect(await restarted.readRecord(other)).toEqual({ kind: 'api-key', key: 'unrelated' })
  const state = await restarted.describeRecord(key)
  expect(state).toMatchObject({ configured: true, storage: 'vault' })
  const list = await restarted.listRecords()
  expect(list).toContainEqual({ key, kind: 'api-key' })
  expect(JSON.stringify({ state, list, events: f.events })).not.toContain(secret)
  expect(inspect(f.logs, { depth: null })).not.toContain(secret)
})

it('preserves both sources on conflict, and keeps the file until a native write is verified', async () => {
  const f = await fixture()
  await f.seed()
  await f.write('qg-sk-conflict')
  const credentials = await f.boot()
  expect(await credentials.describeRecord(key)).toMatchObject({ error: 'CREDENTIAL_VAULT_CONFLICT' })
  await expect(credentials.readRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_VAULT_CONFLICT' })
  expect(await f.read()).toBe('qg-sk-conflict')
  expect(await readFile(f.path, 'utf8')).toContain(secret)

  await f.remove()
  f.write.mockResolvedValueOnce(undefined)
  await expect(credentials.readRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_VAULT_UNAVAILABLE' })
  expect(await readFile(f.path, 'utf8')).toContain(secret)
  expect(await credentials.readRecord(key)).toEqual(record)
  expect(await readFile(f.path, 'utf8')).not.toContain(secret)
})

it('blocks reads during and after unfinished sign-out, and permits retry after restart', async () => {
  const f = await fixture()
  await f.seed()
  const credentials = await f.boot()
  // A legacy writer restored a file copy and left an uncommitted replacement.
  await f.seed()
  const scratch = `${f.path}.0123456789ab.tmp`
  await writeFile(scratch, await readFile(f.path), { mode: 0o600 })
  const removalStarted = Promise.withResolvers<undefined>()
  const failRemoval = Promise.withResolvers<undefined>()
  let fallbackWasGone = false
  f.remove.mockImplementationOnce(async () => {
    const scratchRemoved = await stat(scratch).then(() => false, (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT')
    fallbackWasGone = !(await readFile(f.path, 'utf8')).includes(secret) && scratchRemoved
    removalStarted.resolve(undefined)
    await failRemoval.promise
    throw new Error(secret)
  })
  const signout = credentials.deleteRecord(key)
  const duplicate = credentials.deleteRecord(key)
  const failures = Promise.allSettled([signout, duplicate])
  await removalStarted.promise
  const read = credentials.readRecord(key)
  const deniedWrite = expect(credentials.modifyRecord(key, async () => record))
    .rejects.toMatchObject({ code: 'CREDENTIAL_LOGOUT_PENDING' })
  failRemoval.resolve(undefined)
  expect(fallbackWasGone).toBe(true)
  for (const outcome of await failures) {
    expect(outcome).toMatchObject({ status: 'rejected', reason: { code: 'CREDENTIAL_VAULT_UNAVAILABLE' } })
    expect(inspect(outcome)).not.toContain(secret)
  }
  await deniedWrite
  expect(await read).toBeUndefined()

  const restarted = await f.boot()
  expect(await restarted.readRecord(key)).toBeUndefined()
  expect(await restarted.describeRecord(key)).toMatchObject({ configured: false, error: 'CREDENTIAL_LOGOUT_PENDING' })
  f.open.mockResolvedValueOnce(undefined)
  await expect(restarted.deleteRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_VAULT_UNAVAILABLE' })
  expect(await restarted.listRecords()).toEqual([{ key: other, kind: 'api-key' }])
  await restarted.deleteRecord(key)
  expect(await f.read()).toBeUndefined()
  expect(await restarted.describeRecord(key)).toMatchObject({ configured: false, storage: 'vault' })
})

it('uses an owner-only file only on confirmed absence and migrates when the service returns', async () => {
  const f = await fixture()
  const store = await f.open(f.path)
  f.open.mockResolvedValue(undefined)
  const credentials = await f.boot()
  await credentials.modifyRecord(key, async () => record)
  if (process.platform !== 'win32') expect((await stat(f.path)).mode & 0o777).toBe(0o600)
  expect(await credentials.describeRecord(key)).toMatchObject({ configured: true, storage: 'file' })
  expect(await credentials.listRecords()).toEqual([{ key, kind: 'api-key' }])
  f.open.mockRejectedValueOnce(new Error(secret))
  await expect(credentials.readRecord(key)).rejects.toSatisfy((error: Error & { code: string }) =>
    error.code === 'CREDENTIAL_VAULT_UNAVAILABLE' && !inspect(error).includes(secret))
  const restarted = await f.boot()
  expect(await restarted.describeRecord(key)).toMatchObject({ configured: true, storage: 'file' })
  await restarted.deleteRecord(key)
  expect(await restarted.readRecord(key)).toBeUndefined()
  await restarted.modifyRecord(key, async () => record)
  f.open.mockResolvedValue(store)
  expect(await restarted.readRecord(key)).toEqual(record)
  expect(await readFile(f.path, 'utf8')).not.toContain(secret)
})

it('does not read an unrelated record or accept an unrelated key format', async () => {
  const f = await fixture()
  const credentials = await f.boot()
  await credentials.modifyRecord(other, async () => record)
  await expect(credentials.modifyRecord(key, async () => ({ ...record, key: 'not-a-qg-key' })))
    .rejects.toMatchObject({ code: 'CREDENTIAL_INVALID_RECORD' })
  expect(await credentials.readRecord(key)).toBeUndefined()
  expect(await f.read()).toBeUndefined()
  expect(await credentials.readRecord(other)).toEqual(record)
})

it('does not release an in-flight native read once sign-out starts', async () => {
  const f = await fixture()
  const credentials = await f.boot()
  expect(await credentials.modifyRecord(key, async () => record)).toEqual(record)
  expect(await credentials.modifyRecord(key, async () => undefined)).toEqual(record)
  const entered = Promise.withResolvers<undefined>()
  const resume = Promise.withResolvers<string>()
  f.read.mockImplementationOnce(() => {
    entered.resolve(undefined)
    return resume.promise
  })
  const reading = credentials.readRecord(key)
  await entered.promise
  const signout = credentials.deleteRecord(key)
  resume.resolve(secret)
  expect(await reading).toBeUndefined()
  await signout
  expect(await f.read()).toBeUndefined()
  await f.close()
  await expect(credentials.readRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_FILE_UNAVAILABLE' })
})

it('keeps a failed file-only sign-out pending and checks the returned vault before confirming', async () => {
  const f = await fixture()
  const store = await f.open(f.path)
  await f.seed()
  f.open.mockResolvedValue(undefined)
  const credentials = await f.boot()
  const obstacle = `${f.path}.0123456789ab.tmp`
  await mkdir(obstacle)
  await expect(credentials.deleteRecord(key)).rejects.toMatchObject({ code: 'CREDENTIAL_FILE_UNAVAILABLE' })
  expect(await readFile(f.path, 'utf8')).toContain(secret)
  await rm(obstacle, { recursive: true })
  f.open.mockResolvedValue(store)
  await f.write(secret)
  const restarted = await f.boot()
  expect(await restarted.describeRecord(key)).toMatchObject({ error: 'CREDENTIAL_LOGOUT_PENDING' })
  await restarted.deleteRecord(key)
  expect(await f.read()).toBeUndefined()
  expect(await readFile(f.path, 'utf8')).not.toContain(secret)
})

it.each(['corrupt', 'unreadable'])('does not use or replace a key when the persisted vault state is %s', async (fault) => {
  const f = await fixture()
  await f.seed()
  const statePath = `${f.path}.vault-state`
  if (fault === 'corrupt') await writeFile(statePath, secret, { mode: 0o600 })
  else await mkdir(statePath)
  const credentials = await f.boot()
  expect(await credentials.describeRecord(key)).toMatchObject({ error: 'CREDENTIAL_FILE_UNAVAILABLE' })
  expect(await readFile(f.path, 'utf8')).toContain(secret)
  expect(await f.read()).toBeUndefined()
  expect(inspect(f.logs)).not.toContain(secret)
})

it('does not quote protected document data at startup or in a reload failure', async () => {
  const f = await fixture()
  const invalid = `version: 1\nrecords:\n  ${key}:\n    kind: ${secret}\n`
  await writeFile(f.path, invalid, { mode: 0o600 })
  await expect(f.boot()).rejects.toSatisfy((error: Error & { code: string }) =>
    error.code === 'CREDENTIAL_FILE_UNAVAILABLE' && !inspect(error).includes(secret))
  await writeFile(f.path, `version: 1\n${secret}: unknown\n`)
  await f.boot(true, true)
  await writeFile(f.path, invalid)
  await vi.waitFor(() => {
    expect(inspect(f.logs)).toContain('reload failed')
  })
  expect(inspect(f.logs)).not.toContain(secret)
})
