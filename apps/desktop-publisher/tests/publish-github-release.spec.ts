import { createHash, createPrivateKey } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { signDesktopUpdate } from '../src/desktop-update-manifest.mjs'
import { publishDesktopGitHubRelease } from '../src/publish-github-release.ts'

vi.mock('../src/desktop-update-public-key.mjs', () => ({
  desktopUpdatePublicKey: 'MCowBQYDK2VwAyEAd1sbzQDpfiJqQCN7GNXewFJM2CN3IXshOo+VDF1EBoo=',
}))

it('publishes the three available targets without an Intel feed or installer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-release-publisher-'))
  const version = '0.2.3-alpha.3'
  const contents = 'fixture'
  const sha512 = createHash('sha512').update(contents).digest('base64')
  const privateKey = createPrivateKey({ format: 'der', type: 'pkcs8',
    key: Buffer.from('MC4CAQAwBQYDK2VwBCIEIKnHlES4xrwz2bw+dZtcDnGgrSTVkUXV2HI3xb/PHs5+', 'base64') })
  const uploaded: string[] = []
  try {
    for (const target of ['mac-arm64', 'win-x64', 'linux-x64'] as const) {
      const dir = join(root, target)
      await mkdir(dir)
      const name = `qg-code-${version}-${target === 'linux-x64' ? 'linux-x86_64' : target}.${target === 'mac-arm64' ? 'zip' : target === 'win-x64' ? 'exe' : 'AppImage'}`
      const file = join(dir, name)
      await writeFile(file, contents)
      await writeFile(join(dir, `${target}-nightly.yml`), JSON.stringify({ version, files: [{ url: name, size: contents.length, sha512 }] }))
      if (target === 'mac-arm64') await writeFile(join(dir, `qg-code-${version}-${target}.dmg`), contents)
      else await writeFile(join(dir, `${target}-signature.json`), await signDesktopUpdate(file, { version, target }, privateKey))
    }
    vi.stubGlobal('fetch', async (url: string, options: { method: string; body: string | Blob }) => {
      if (options.method === 'PATCH') return Response.json({ id: 1, tag_name: `v${version}`, draft: false, prerelease: true })
      if (typeof options.body === 'string') return Response.json({ id: 1, tag_name: `v${version}`, draft: true, prerelease: true })
      const name = new URL(url).searchParams.get('name')!
      uploaded.push(name)
      return Response.json({ name, state: 'uploaded', size: options.body.size })
    })
    await expect(publishDesktopGitHubRelease({ version, commit: 'a'.repeat(40), directory: root, token: 'fixture' }))
      .resolves.toBe(1)
    expect(uploaded).toHaveLength(9)
    expect(uploaded.some(name => name.includes('mac-x64'))).toBe(false)
    expect(uploaded).toContain('mac-arm64-nightly.yml')
  } finally { vi.unstubAllGlobals(); await rm(root, { recursive: true, force: true }) }
})
