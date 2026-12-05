/** Build a notarized preview DMG or overlapping release DMG and update ZIP lanes. */

import { execFile } from 'node:child_process'
import { mkdtemp, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { notarizeMacOS } from './notarize-macos.mjs'
import { packagingStep } from './packaging-step.mjs'
import {
  resolveMacOSNotarizationEnvironment,
  resolveMacOSSigningEnvironment,
} from './desktop-release-environment.mjs'
import {
  desktopUpdateMetadataFilename,
  resolveDesktopUpdateChannel,
} from '@deepseek-ai/dsh-desktop-publisher/desktop-auto-update-environment.mjs'
import { desktopArtifactBase } from '@deepseek-ai/dsh-desktop-publisher/desktop-product-names.mjs'
import { desktopGitHubMetadataName, desktopGitHubUpdateUrl } from '@deepseek-ai/dsh-desktop-publisher/desktop-github-update.mjs'
import { desktopArtifactOutput, desktopTargetBuildPaths, macOSApplicationPath } from './desktop-build-paths.mjs'
import { verifyMacOSAppUpdateConfig } from './macos-app-update-config.mjs'
import { verifyMacOSNotarizedApplication, verifyMacOSSignature } from './verify-macos-signature.mjs'

const execute = promisify(execFile)

/** One electron-builder artifact made from an already signed application. */
export interface DesktopPrepackagedArtifact {
  readonly format: 'dmg' | 'zip'
  readonly appPath: string
  readonly output: string
}

/** A signed macOS directory build and its final release destination. */
export interface MacOSArtifactRequest {
  readonly arch: 'arm64' | 'x64'
  readonly version: string
  readonly artifactsRoot: string
  /** Build only the notarized DMG; omitting this selects release DMG and ZIP. */
  readonly preview?: boolean
  readonly environment: NodeJS.ProcessEnv
}

/** Apple-tool operations replaced by deterministic fixtures in orchestration tests. */
export interface MacOSArtifactOperations {
  readonly copyApp: (source: string, destination: string) => Promise<void>
  readonly notarize: (options: ReturnType<typeof resolveMacOSNotarizationEnvironment> & { appPath: string }) => Promise<void>
  readonly verifySignature: typeof verifyMacOSSignature
  readonly verifyNotarization: typeof verifyMacOSNotarizedApplication
}

const operations: MacOSArtifactOperations = {
  async copyApp(source, destination) {
    await execute('/usr/bin/ditto', [source, destination])
  },
  notarize: notarizeMacOS,
  verifySignature: verifyMacOSSignature,
  verifyNotarization: verifyMacOSNotarizedApplication,
}

async function timed(label: string, action: () => Promise<void>, secrets: readonly string[]): Promise<void> {
  const start = performance.now()
  process.stdout.write(`desktop macOS packaging: ${label} started at ${new Date().toISOString()}\n`)
  await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, label, action, secrets)
  process.stdout.write(`desktop macOS packaging: ${label} completed in ${((performance.now() - start) / 1000).toFixed(2)}s\n`)
}

async function requireArtifact(file: string): Promise<void> {
  const details = await stat(file)
  if (!details.isFile() || details.size === 0) {
    throw new Error(`desktop macOS packaging: missing or empty artifact ${file}`)
  }
}

/**
 * Notarize independent App/DMG copies concurrently, then promote their completed artifacts.
 * Both lanes settle before cleanup or rejection. The ZIP contains a stapled App; the DMG
 * carries its own ticket and encloses the signed App without an individually stapled ticket.
 * Preview runs the DMG lane only, with no update metadata.
 * @param request - Signed directory build, release version, architecture, and credentials.
 * @param build - Runs electron-builder with publishing disabled; resolves only after its DMG
 * notarization and verification hook succeeds, and rejects on build or hook failure.
 * @param apple - Apple signing, copying, and notarization operations.
 * @returns Resolves after the notarized DMG, and in release mode the ZIP, metadata and stapled App, reach the final directory.
 */
export async function packageMacOSArtifacts(
  request: MacOSArtifactRequest,
  build: (artifact: DesktopPrepackagedArtifact) => Promise<void>,
  apple: MacOSArtifactOperations = operations,
): Promise<void> {
  const { arch, version, artifactsRoot, environment, preview = false } = request
  const target = `mac-${arch}` as const
  const { suffix } = desktopArtifactOutput(desktopTargetBuildPaths(target, environment), {
    unsigned: false, skipNotarization: false, preview,
  })
  const base = desktopArtifactBase(version, target, suffix)
  const secrets = Object.entries(environment).filter(([name]) => /KEY|SECRET|TOKEN|PASSWORD|APPLE_ID/iu.test(name)).map(([, value]) => value ?? '')
  const expected = resolveMacOSSigningEnvironment(environment)
  const appPath = macOSApplicationPath(artifactsRoot, arch)
  const root = await mkdtemp(join(dirname(artifactsRoot), 'notarization-'))
  const zipApp = join(root, 'zip', basename(appPath))
  const dmgApp = join(root, 'dmg', basename(appPath))
  const zipOutput = join(root, 'zip-artifacts')
  const dmgOutput = join(root, 'dmg-artifacts')
  const dmgLane = () => timed('DMG creation and notarization', async () => {
    await build({ format: 'dmg', appPath: dmgApp, output: dmgOutput })
  }, secrets)
  try {
    if (preview) {
      await apple.copyApp(appPath, dmgApp)
      apple.verifySignature(dmgApp, expected)
      await dmgLane()
      const dmg = `${base}.dmg`
      await requireArtifact(join(dmgOutput, dmg))
      await rename(join(dmgOutput, dmg), join(artifactsRoot, dmg))
      return
    }
    const credentials = resolveMacOSNotarizationEnvironment(environment)
    const update = { publicUrl: desktopGitHubUpdateUrl, channel: resolveDesktopUpdateChannel(environment) }
    await verifyMacOSAppUpdateConfig(appPath, update)
    await apple.copyApp(appPath, zipApp)
    await apple.copyApp(appPath, dmgApp)
    await verifyMacOSAppUpdateConfig(zipApp, update)
    await verifyMacOSAppUpdateConfig(dmgApp, update)
    apple.verifySignature(zipApp, expected)
    apple.verifySignature(dmgApp, expected)
    const results = await Promise.allSettled([
      timed('App notarization and ZIP', async () => {
        await apple.notarize({ appPath: zipApp, ...credentials })
        apple.verifyNotarization(zipApp, expected)
        await build({ format: 'zip', appPath: zipApp, output: zipOutput })
      }, secrets),
      dmgLane(),
    ])
    const failures = results.filter(result => result.status === 'rejected')
    if (failures.length > 0) {
      throw new AggregateError(failures.map(result => result.reason), 'desktop macOS packaging: artifact lanes failed')
    }
    await verifyMacOSAppUpdateConfig(zipApp, update)
    await verifyMacOSAppUpdateConfig(dmgApp, update)
    apple.verifySignature(zipApp, expected)
    apple.verifySignature(dmgApp, expected)
    const artifacts = [
      [dmgOutput, `${base}.dmg`],
      [zipOutput, `${base}.zip`],
      [zipOutput, `${base}.zip.blockmap`],
      [zipOutput, desktopUpdateMetadataFilename(version, 'darwin', update.channel), desktopGitHubMetadataName(target, update.channel)],
    ] as const
    for (const [output, filename] of artifacts) {
      await requireArtifact(join(output, filename))
    }
    for (const [output, filename, destination = filename] of artifacts) {
      await rename(join(output, filename), join(artifactsRoot, destination))
    }
    await rm(appPath, { recursive: true })
    await rename(zipApp, appPath)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
