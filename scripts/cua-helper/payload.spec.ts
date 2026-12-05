import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import { CUA_QG_APPLICATION, cuaApplicationDigest, readCuaApplication, sealCuaApplication, verifyCuaHelperPayload } from './payload.ts'

it('seals and validates QG receipts and rejects a mismatched payload variant', () => {
  const root = mkdtempSync(join(tmpdir(), 'cua-payload-'))
  try {
    const applications = (['arm64', 'x64'] as const).map((architecture) => {
      const dir = join(root, 'native/bin', `darwin-${architecture}`)
      const application = join(dir, 'staging', CUA_QG_APPLICATION)
      for (const file of ['Contents/Info.plist', 'Contents/MacOS/dsh-cua-native',
        'Contents/Resources/DSHComputerUse.icns', 'Contents/_CodeSignature/CodeResources']) {
        const path = join(application, file)
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, `fixture-${architecture}-${file}`)
      }
      chmodSync(join(application, 'Contents/MacOS/dsh-cua-native'), 0o755)
      const expected = cuaApplicationDigest(application)
      expect(sealCuaApplication(dir, application, 'qg')).toBe(expected)
      expect(readCuaApplication(dir, 'qg').bundle).toBe(expected)
      expect(() => readCuaApplication(dir)).toThrow('wrong application variant')
      return { architecture, bundle: expected }
    })
    const sourceDigest = 'a'.repeat(64)
    writeFileSync(join(root, 'cua-helper.json'), JSON.stringify({ schemaVersion: 2, variant: 'qg', sourceDigest,
      buildKey: 'b'.repeat(64), version: '1.0.0', commit: 'c'.repeat(40), teamId: 'ABC1234567', applications }))
    expect(verifyCuaHelperPayload(root, { sourceDigest, variant: 'qg' }).variant).toBe('qg')
    expect(() => verifyCuaHelperPayload(root, { sourceDigest })).toThrow('wrong application variant')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
