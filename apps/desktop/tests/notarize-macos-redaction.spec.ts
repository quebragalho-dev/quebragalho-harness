import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createPackagingRun } from '../scripts/packaging-run.mjs'
import { notarizeMacOS } from '../scripts/notarize-macos.mjs'

vi.mock('@electron/notarize', () => ({
  notarize: async () => { throw new Error('notary-issuer-sentinel team-sentinel certificate-sentinel') },
}))

it('redacts Apple option values and inherited QG credentials from notarization failures', async () => {
  const root = await mkdtemp(join(tmpdir(), 'notary-redaction-'))
  try {
    const run = createPackagingRun(root, {})
    vi.stubEnv('DSH_DESKTOP_PACKAGING_RUN_DIR', run.directory)
    vi.stubEnv('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64', 'certificate-sentinel')
    vi.stubEnv('DSH_DESKTOP_MACOS_TEAM_ID', 'team-sentinel')
    await expect(notarizeMacOS({ appPath: '/fixture/app', appleApiKey: '/fixture/key', appleApiKeyId: 'key-id',
      appleApiIssuer: 'notary-issuer-sentinel' })).rejects.toThrow()
    const events = await readFile(join(run.directory, 'events.jsonl'), 'utf8')
    for (const secret of ['notary-issuer-sentinel', 'team-sentinel', 'certificate-sentinel']) expect(events).not.toContain(secret)
    expect(events.match(/\[REDACTED\]/gu)).toHaveLength(3)
  } finally { vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }) }
})
