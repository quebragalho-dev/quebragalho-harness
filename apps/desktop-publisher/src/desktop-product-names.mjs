/** Resolve the Desktop bundle and artifact names used by packaging and publication. */
import { readFileSync } from 'node:fs'

const { productName } = JSON.parse(readFileSync(new URL('../../desktop/package.json', import.meta.url), 'utf8'))
if (typeof productName !== 'string' || !/^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/u.test(productName)) {
  throw new Error('desktop package: productName must contain words separated by spaces or hyphens')
}

/** Native Desktop application and executable name from the Desktop manifest. */
export const desktopProductName = productName

/** Lowercase, hyphen-separated prefix shared by all Desktop artifact names. */
export const desktopArtifactPrefix = productName.toLowerCase().replaceAll(' ', '-')

/**
 * Format the base filename of a Desktop artifact without its extension.
 * @param {string} version Packaged version or electron-builder version macro.
 * @param {string} target Desktop target name or electron-builder OS and architecture macros.
 * @param {string} [suffix] Mode marker including its leading hyphen; omitted for release builds.
 * @returns {string} Filename shared by the installer, update payload, and blockmap.
 */
export function desktopArtifactBase(version, target, suffix = '') {
  return `${desktopArtifactPrefix}-${version}-${target}${suffix}`
}
