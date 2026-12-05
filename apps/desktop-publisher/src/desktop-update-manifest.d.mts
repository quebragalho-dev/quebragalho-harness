import type { KeyObject } from 'node:crypto'

/** Platform targets that require a QG Ed25519 signature. */
export type DesktopSignedTarget = 'win-x64' | 'linux-x64'

/** Selection from a validated release tag and platform, independent of its manifest. */
export interface DesktopSignedUpdate {
  readonly version: string
  readonly target: DesktopSignedTarget
}

/**
 * @param update Release version and target.
 * @returns Exact installer filename for the signed update.
 */
export function desktopSignedUpdateName(update: DesktopSignedUpdate): string

/**
 * @param target Target carrying a signed installer.
 * @returns Manifest asset name, including its signature envelope.
 */
export function desktopUpdateManifestName(target: DesktopSignedTarget): string

/** A manifest whose signature and release identity have been checked. */
export class VerifiedDesktopUpdateManifest {
  private constructor()

  /** Exact filename named by the verified manifest. */
  get name(): string

  /** Exact byte size named by the verified manifest. */
  get size(): number

  /**
   * @param text Manifest envelope text from the selected GitHub release.
   * @param update Expected version and target from selection, not from the manifest.
   * @param publicKey Ed25519 public key pinned by the caller.
   * @returns An authorization for one file identity, or throws before any executable download.
   */
  static read(text: string, update: DesktopSignedUpdate, publicKey: KeyObject): VerifiedDesktopUpdateManifest

  /**
   * @param path Local installer returned by the updater, including a reused cache entry.
   * @returns Resolves only if the complete file matches the signed size and SHA-256 digest.
   */
  verifyFile(path: string): Promise<void>
}

/**
 * @param path Absolute or working-directory-relative path to the finished installer.
 * @param update Release version and installer target.
 * @param privateKey Ed25519 private key; never persisted by this function.
 * @returns Detached-signature envelope over the exact manifest bytes.
 */
export function signDesktopUpdate(path: string, update: DesktopSignedUpdate, privateKey: KeyObject): Promise<string>
