/** Native Desktop application and executable name from the Desktop manifest. */
export const desktopProductName: string

/** Lowercase, hyphen-separated prefix shared by all Desktop artifact names. */
export const desktopArtifactPrefix: string

/**
 * Format the base filename of a Desktop artifact without its extension.
 * @param version Packaged version or electron-builder version macro.
 * @param target Desktop target name or electron-builder OS and architecture macros.
 * @param suffix Mode marker including its leading hyphen; omitted for release builds.
 * @returns Filename shared by the installer, update payload, and blockmap.
 */
export function desktopArtifactBase(version: string, target: string, suffix?: string): string
