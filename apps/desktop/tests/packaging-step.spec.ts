import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createPackagingRun, recordPackagingEvent } from '../scripts/packaging-run.mjs'
import { packagingStep } from '../scripts/packaging-step.mjs'

it('retains nested failures without credentials and includes the restored proxy in the final summary', async () => {
  const root = await mkdtemp(join(tmpdir(), 'packaging-step-'))
  try {
    const run = createPackagingRun(root, { target: 'fixture' })
    const work = packagingStep(run.directory, 'notarization', async () => {
      throw new AggregateError([new Error('secret-sentinel'), new Error('outer', { cause: new Error('secret-sentinel') })], 'Apple refused')
    }, ['secret-sentinel'])
    await expect(work).rejects.toThrow('Apple refused')
    recordPackagingEvent(run.directory, { type: 'notarization-proxy', status: 'restored' })
    run.finish(false)
    const events = await readFile(join(run.directory, 'events.jsonl'), 'utf8')
    const summary = await readFile(join(run.directory, 'result.json'), 'utf8')
    expect(events).toContain('[REDACTED]')
    expect(events).toContain('outer')
    expect(events).not.toContain('secret-sentinel')
    expect(summary).not.toContain('secret-sentinel')
    expect(JSON.parse(summary)).toMatchObject({ success: false, proxy: 'restored', stages: [{ stage: 'notarization', success: false }] })
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('prints redacted aggregate causes while retaining the original failure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'packaging-diagnostics-'))
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    const run = createPackagingRun(root, {})
    const error = new AggregateError([new Error('codesign file.node: denied secret-sentinel')], 'signing failed')
    await expect(packagingStep(run.directory, 'sign', async () => { throw error }, ['secret-sentinel'])).rejects.toBe(error)
    const output = stderr.mock.calls.map(([text]) => String(text)).join('')
    expect(output).toContain('codesign file.node: denied [REDACTED]')
    expect(output).not.toContain('secret-sentinel')
  } finally { stderr.mockRestore(); await rm(root, { recursive: true, force: true }) }
})

it('redacts credentials from the actual release environment in diagnostics', async () => {
  const root = await mkdtemp(join(tmpdir(), 'packaging-qg-credentials-'))
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  const credentials = {
    QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64: 'fixture-p12-base64',
    QG_MACOS_DEVELOPER_ID_CERTIFICATE_PASSWORD: 'fixture-p12-password',
    QG_MACOS_SIGNING_IDENTITY: 'fixture-signing-identity',
    QG_MACOS_TEAM_ID: 'fixture-team-id',
    QG_MACOS_NOTARY_API_ISSUER: 'fixture-issuer',
    QG_MACOS_NOTARY_API_KEY_BASE64: 'fixture-notary-base64',
  }
  for (const [name, value] of Object.entries(credentials)) vi.stubEnv(name, value)
  try {
    const run = createPackagingRun(root, {})
    await expect(packagingStep(run.directory, 'sign', async () => {
      throw new AggregateError([new Error(Object.values(credentials).join(' '))], 'signing failed')
    })).rejects.toThrow('signing failed')
    const output = stderr.mock.calls.map(([text]) => String(text)).join('')
    const events = await readFile(join(run.directory, 'events.jsonl'), 'utf8')
    for (const value of Object.values(credentials)) {
      expect(output).not.toContain(value)
      expect(events).not.toContain(value)
    }
    expect(output.match(/\[REDACTED\]/gu)).toHaveLength(Object.keys(credentials).length)
  } finally { vi.unstubAllEnvs(); stderr.mockRestore(); await rm(root, { recursive: true, force: true }) }
})

it('preserves unrecorded callers and records successful return values without persisting them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'packaging-step-result-'))
  try {
    const run = createPackagingRun(root, {})
    expect(await packagingStep(undefined, 'plain', async () => 42)).toBe(42)
    expect(await packagingStep(run.directory, 'logged', async () => 'private-return-value')).toBe('private-return-value')
    run.finish(true)
    const events = await readFile(join(run.directory, 'events.jsonl'), 'utf8')
    expect(events).toContain('"success":true')
    expect(events).not.toContain('private-return-value')
  } finally { await rm(root, { recursive: true, force: true }) }
})
