/** The only repository QG release builds use for updates. */
export const desktopGitHubRepository: string

/** Generic publication URL in app-update.yml; the runtime binds downloads to a selected release tag. */
export const desktopGitHubUpdateUrl: string

/**
 * Name one target's metadata asset without collisions in a multi-target release.
 * @param target Desktop OS and architecture identifier.
 * @param channel Eligibility channel for the release.
 * @returns Name of the versioned release's metadata asset.
 */
export function desktopGitHubMetadataName(target: string, channel: 'stable' | 'nightly'): string
