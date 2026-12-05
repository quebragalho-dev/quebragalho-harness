/** Select QG release assets by version, channel, and installed Desktop target. */
import { createPublicKey, type KeyObject } from 'node:crypto'
import type { OutgoingHttpHeaders } from 'node:http'
import type { AppUpdater, UpdateInfo } from 'electron-updater'
import { Provider, parseUpdateInfo, resolveFiles, type ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import { gt, prerelease, rcompare, valid } from 'semver'
import { z } from 'zod'
import { desktopGitHubMetadataName, desktopGitHubRepository, desktopGitHubUpdateUrl } from '@deepseek-ai/dsh-desktop-publisher/desktop-github-update.mjs'
import { desktopUpdatePublicKey } from '@deepseek-ai/dsh-desktop-publisher/desktop-update-public-key.mjs'
import {
  desktopSignedUpdateName, desktopUpdateManifestName, VerifiedDesktopUpdateManifest, type DesktopSignedUpdate,
} from '@deepseek-ai/dsh-desktop-publisher/desktop-update-manifest.mjs'

const releases = z.array(z.object({
  tag_name: z.string(), draft: z.boolean(), prerelease: z.boolean(),
  assets: z.array(z.object({ name: z.string(), state: z.string() })),
}))
const updateFile = z.object({
  url: z.string(), size: z.number().int().positive(), sha512: z.string().regex(/^[A-Za-z0-9+/]{86}==$/u),
})

const metadata = z.object({ version: z.string(), files: z.tuple([updateFile]) })
const pinnedUpdateKey = createPublicKey({ format: 'der', type: 'spki', key: Buffer.from(desktopUpdatePublicKey, 'base64') })

interface QgUpdateInfo extends UpdateInfo {
  /** GitHub tag of an eligible release; absent only when no newer eligible release exists. */
  readonly tag?: string
  /** Required for Windows and Linux packages, absent for macOS. */
  readonly signedManifest?: VerifiedDesktopUpdateManifest
}

interface Source {
  readonly releases: URL
  readonly downloads: URL
}

const source: Source = {
  releases: new URL(`https://api.github.com/repos/${desktopGitHubRepository}/releases?per_page=100`),
  downloads: new URL(desktopGitHubUpdateUrl),
}

/** Resolves only published assets of the release selected for the installed platform and channel. */
export class DesktopUpdateProvider extends Provider<QgUpdateInfo> {
  /**
   * @param updater Installed version and selected stable or nightly channel.
   * @param runtimeOptions Electron transport and platform.
   * @param arch Installed application architecture; defaults to the process architecture.
   * @param origins Fixed GitHub URLs in production; loopback URLs in provider tests only.
   * @param manifestKey Application-pinned Ed25519 key when omitted; local fixture key in provider tests.
   */
  constructor(
    private readonly updater: Pick<AppUpdater, 'currentVersion' | 'channel'>,
    runtimeOptions: ProviderRuntimeOptions,
    private readonly arch: string = process.arch,
    private readonly origins: Source = source,
    private readonly manifestKey: KeyObject = pinnedUpdateKey,
  ) {
    super({ ...runtimeOptions, isUseMultipleRangeRequest: false })
    this.platform = runtimeOptions.platform
  }

  private readonly platform: ProviderRuntimeOptions['platform']

  /** Ignore electron-updater's staging UUID; QG does not send client identifiers. */
  override setRequestHeaders(_headers: OutgoingHttpHeaders | null): void {}

  /** @returns A verified feed entry or the installed version when no release is eligible. */
  async getLatestVersion(): Promise<QgUpdateInfo> {
    const channel = this.updater.channel
    if (channel !== 'stable' && channel !== 'nightly') throw new Error('desktop update: unsupported release channel')
    const os = this.platform === 'darwin' ? 'mac' : this.platform === 'win32' ? 'win' : 'linux'
    if (this.arch !== 'x64' && !(os === 'mac' && this.arch === 'arm64')) {
      throw new Error('desktop update: unsupported release target')
    }
    const target = `${os}-${this.arch}`
    const installed = this.updater.currentVersion.version
    const body = await this.httpRequest(this.origins.releases, { Accept: 'application/vnd.github+json' })
    const candidates = releases.parse(JSON.parse(body ?? 'null')).flatMap((release) => {
      const version = release.tag_name.replace(/^v/u, '')
      if (valid(version) !== version || !gt(version, installed) || release.draft
        || release.prerelease !== (channel === 'nightly') || (prerelease(version) !== null) !== release.prerelease) return []
      return [{ release, version }]
    }).sort((a, b) => rcompare(a.version, b.version))
    const metadataName = desktopGitHubMetadataName(target, channel)
    for (const { release, version } of candidates) {
      const signed: DesktopSignedUpdate | undefined = os === 'mac' ? undefined : { version, target: `${os}-x64` }
      const artifactName = signed === undefined ? `qg-code-${version}-${target}.zip` : desktopSignedUpdateName(signed)
      const hasAsset = (name: string): boolean => release.assets.some(asset => asset.name === name && asset.state === 'uploaded')
      if (!hasAsset(metadataName) || !hasAsset(artifactName)) continue
      const base = new URL(`${encodeURIComponent(release.tag_name)}/`, this.origins.downloads)
      let signedManifest: VerifiedDesktopUpdateManifest | undefined
      if (signed !== undefined) {
        const manifestName = desktopUpdateManifestName(signed.target)
        if (!hasAsset(manifestName)) throw new Error('desktop update: selected release has no signed manifest')
        const envelope = await this.httpRequest(new URL(manifestName, base))
        if (envelope === null) throw new Error('desktop update: selected release manifest is empty')
        signedManifest = VerifiedDesktopUpdateManifest.read(envelope, signed, this.manifestKey)
      }
      const url = new URL(metadataName, base)
      const info: unknown = parseUpdateInfo(await this.httpRequest(url), metadataName, url)
      const { version: feedVersion, files: [file] } = metadata.parse(info)
      if (feedVersion !== version || file.url !== (signedManifest?.name ?? artifactName)
        || (signedManifest !== undefined && file.size !== signedManifest.size)) {
        throw new Error('desktop update: release metadata does not match the tagged asset')
      }
      return { tag: release.tag_name, version, files: [file], path: file.url, sha512: file.sha512, releaseDate: '',
        ...(signedManifest === undefined ? {} : { signedManifest }) }
    }
    return { version: installed, files: [], path: '', sha512: '', releaseDate: '' }
  }

  /**
   * @param info Checked release entry.
   * @returns The immutable asset URL and its expected digest, or no files if no update is available.
   */
  resolveFiles(info: QgUpdateInfo): ReturnType<typeof resolveFiles> {
    if (info.tag === undefined) return []
    return resolveFiles(info, new URL(`${encodeURIComponent(info.tag)}/`, this.origins.downloads))
  }
}

/**
 * Use the QG provider without a runtime origin override. Electron still reads sealed cache and signing settings from disk.
 * @param updater Process-owned Electron updater.
 */
export function installDesktopUpdateProvider(updater: AppUpdater): void {
  // Old and new blockmaps on GitHub are under different tags; use complete signed payloads.
  updater.disableDifferentialDownload = true
  updater.setFeedURL({ provider: 'custom', updateProvider: class extends DesktopUpdateProvider {
    constructor(_options: object, owner: AppUpdater, runtimeOptions: ProviderRuntimeOptions) {
      super(owner, runtimeOptions)
    }
  } })
}
