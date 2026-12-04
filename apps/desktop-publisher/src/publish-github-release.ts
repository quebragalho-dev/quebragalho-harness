/** Validate a complete QG installer set and publish it through a GitHub draft. */

import { createHash, createPublicKey } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { load } from 'js-yaml'
import { prerelease, valid } from 'semver'
import { z } from 'zod'
import { desktopGitHubMetadataName, desktopGitHubRepository } from './desktop-github-update.mjs'
import { desktopArtifactBase } from './desktop-product-names.mjs'
import { desktopSignedUpdateName, desktopUpdateManifestName, VerifiedDesktopUpdateManifest } from './desktop-update-manifest.mjs'
import { desktopUpdatePublicKey } from './desktop-update-public-key.mjs'

const targets = ['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64'] as const
const metadata = z.object({ version: z.string(), files: z.tuple([z.object({ url: z.string(), size: z.number(), sha512: z.string() })]) })
const releaseResponse = z.object({ id: z.number().int().positive(), tag_name: z.string(), draft: z.boolean(), prerelease: z.boolean() })
const assetResponse = z.object({ name: z.string(), state: z.literal('uploaded'), size: z.number() })

/** Immutable source and location of three complete build artifact directories. */
export interface DesktopGitHubRelease {
  readonly version: string
  readonly commit: string
  readonly directory: string
  readonly token: string
}

interface GitHubEndpoint {
  readonly api: string
  readonly uploads: string
}

interface ReleaseAsset { readonly name: string; readonly contents: Blob }

async function readAsset(directory: string, name: string): Promise<ReleaseAsset> {
  const file = join(directory, name)
  const details = await lstat(file)
  if (!details.isFile() || details.size === 0) throw new Error(`desktop release: not a regular, non-empty asset: ${name}`)
  const contents = await openAsBlob(file)
  if (contents.size !== details.size) throw new Error(`desktop release: asset changed before validation: ${name}`)
  return { name, contents }
}

async function collectAssets(release: DesktopGitHubRelease, isPrerelease: boolean): Promise<ReleaseAsset[]> {
  const channel = isPrerelease ? 'nightly' : 'stable'
  const publicKey = createPublicKey({ format: 'der', type: 'spki', key: Buffer.from(desktopUpdatePublicKey, 'base64') })
  const assets: ReleaseAsset[] = []
  for (const target of targets) {
    const dir = join(release.directory, target)
    const feed = await readAsset(dir, desktopGitHubMetadataName(target, channel))
    const info = metadata.parse(load(await feed.contents.text()))
    const updateName = target === 'mac-arm64' || target === 'mac-x64'
      ? `${desktopArtifactBase(release.version, target)}.zip` : desktopSignedUpdateName({ version: release.version, target })
    const installer = await readAsset(dir, updateName)
    const [expected] = info.files
    if (info.version !== release.version || expected.url !== updateName || expected.size !== installer.contents.size) {
      throw new Error(`desktop release: wrong version, asset or size in ${feed.name}`)
    }
    const sha512 = createHash('sha512')
    for await (const bytes of installer.contents.stream()) sha512.update(bytes)
    if (sha512.digest('base64') !== expected.sha512) throw new Error(`desktop release: incorrect SHA-512 in ${feed.name}`)
    assets.push(installer, feed)
    if (target === 'mac-arm64' || target === 'mac-x64') {
      assets.push(await readAsset(dir, `${desktopArtifactBase(release.version, target)}.dmg`))
    } else {
      const signature = await readAsset(dir, desktopUpdateManifestName(target))
      const manifest = VerifiedDesktopUpdateManifest.read(await signature.contents.text(), { version: release.version, target }, publicKey)
      await manifest.verifyFile(join(dir, updateName))
      assets.push(signature)
    }
  }
  return assets
}

/**
 * Publish all required assets from one checkout. An incomplete upload leaves an unpublished draft.
 * @param release Version, source commit, local package directories and GitHub authorization.
 * @param endpoint Fixed GitHub API and upload origins when omitted; loopback for local qualification only.
 * @returns GitHub release ID after publication is confirmed.
 */
export async function publishDesktopGitHubRelease(release: DesktopGitHubRelease, endpoint: GitHubEndpoint = {
  api: 'https://api.github.com', uploads: 'https://uploads.github.com',
}): Promise<number> {
  if (valid(release.version) !== release.version || !/^[a-f0-9]{40}$/u.test(release.commit) || !release.token) {
    throw new Error('desktop release: require an exact SemVer version, source commit and GitHub token')
  }
  const isPrerelease = prerelease(release.version) !== null
  const assets = await collectAssets(release, isPrerelease)
  const route = `/repos/${desktopGitHubRepository}/releases`
  const tag = `v${release.version}`
  const headers = { Authorization: `Bearer ${release.token}`, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28' }
  type RequestOptions = { method: string; body: string | Blob; headers?: Record<string, string> }
  async function request(url: string, options: RequestOptions): Promise<unknown> {
    const response = await fetch(url, { ...options, headers: { ...headers, 'Content-Type': 'application/json', ...options.headers },
      redirect: 'error', signal: AbortSignal.timeout(10 * 60_000) })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`desktop release: GitHub ${options.method} failed (HTTP ${response.status})`)
    }
    return response.json()
  }
  const createURL = `${endpoint.api}${route}`
  const draft = releaseResponse.parse(await request(createURL, { method: 'POST', body: JSON.stringify({
    tag_name: tag, target_commitish: release.commit, draft: true, prerelease: isPrerelease, name: `QG Code ${release.version}`,
  }) }))
  if (!draft.draft || draft.tag_name !== tag || draft.prerelease !== isPrerelease) throw new Error('desktop release: GitHub did not create the expected draft')
  try {
    for (const asset of assets) {
      const url = new URL(`${endpoint.uploads}${route}/${draft.id}/assets`)
      url.searchParams.set('name', asset.name)
      const uploaded = assetResponse.parse(await request(url.href, { method: 'POST', body: asset.contents,
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(asset.contents.size) },
      }))
      if (uploaded.name !== asset.name || uploaded.size !== asset.contents.size) throw new Error(`desktop release: GitHub did not retain ${asset.name}`)
    }
  } catch (error) {
    throw new Error(`desktop release: upload failed; inspect unpublished draft ${draft.id} before retrying`, { cause: error })
  }
  const published = releaseResponse.parse(await request(`${createURL}/${draft.id}`,
    { method: 'PATCH', body: JSON.stringify({ draft: false, make_latest: isPrerelease ? 'false' : 'true' }) }))
  if (published.id !== draft.id || published.draft || published.tag_name !== tag || published.prerelease !== isPrerelease) {
    throw new Error(`desktop release: publication of draft ${draft.id} could not be confirmed; inspect GitHub before retrying`)
  }
  return draft.id
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  const { values } = parseArgs({ options: {
    directory: { type: 'string' }, version: { type: 'string' }, commit: { type: 'string' }, token: { type: 'string' },
  } })
  const directory = values.directory ?? process.env.DESKTOP_RELEASE_DIRECTORY
  const version = values.version ?? process.env.DESKTOP_RELEASE_VERSION
  const commit = values.commit ?? process.env.DESKTOP_RELEASE_COMMIT
  const token = values.token ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN
  if (directory === undefined || version === undefined || commit === undefined || token === undefined) {
    throw new Error('Usage: publish-github-release --directory <root> --version <version> --commit <40-char SHA> (token from GITHUB_TOKEN)')
  }
  const loopback = process.env.DESKTOP_RELEASE_API_ORIGIN
  const endpoint = loopback === undefined ? undefined : (() => {
    const origin = new URL(loopback)
    if (origin.hostname !== '127.0.0.1' && origin.hostname !== '::1' && origin.hostname !== 'localhost') {
      throw new Error('desktop release: DESKTOP_RELEASE_API_ORIGIN is restricted to loopback qualification')
    }
    return { api: origin.origin, uploads: origin.origin }
  })()
  const id = await publishDesktopGitHubRelease({ directory, version, commit, token }, endpoint)
  process.stdout.write(`desktop release: published GitHub Release ${id}\n`)
}
