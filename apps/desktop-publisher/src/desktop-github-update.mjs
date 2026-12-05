/** Public GitHub repository and installer feed embedded in QG release packages. */

/** The only repository QG release builds use for updates. */
export const desktopGitHubRepository = 'quebragalho-dev/quebragalho-harness'

/** Generic publication URL in app-update.yml; the runtime binds downloads to a selected release tag. */
export const desktopGitHubUpdateUrl = `https://github.com/${desktopGitHubRepository}/releases/download/`

/**
 * Name one target's metadata asset without collisions in a multi-target release.
 * @param {string} target Desktop OS and architecture identifier.
 * @param {'stable' | 'nightly'} channel Eligibility channel for the release.
 * @returns {string} Name of the versioned release's metadata asset.
 */
export function desktopGitHubMetadataName(target, channel) {
  return `${target}-${channel}.yml`
}
