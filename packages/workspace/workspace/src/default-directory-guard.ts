/**
 * Default-Workspace admission: system, ancestral, and protected directories
 * never back the default Workspace, so a switched default cannot hand new
 * sessions a writable root over `/etc` or the user's secrets. Comparisons run
 * on the `fs.realpath` canon, so a symlink into a denied directory is denied
 * too; macOS and Windows compare without case differences.
 * @module @deepseek-ai/dsh-workspace/src/default-directory-guard
 */

import { posix, win32 } from 'node:path'
import { DEFAULT_PROTECTED_HOME_DIRECTORIES } from '@deepseek-ai/dsh-sandbox'

/** System directories that never back the default Workspace on macOS. */
export const MACOS_SYSTEM_DIRECTORIES: readonly string[] = [
  '/System',
  '/Library',
  '/usr',
  '/bin',
  '/sbin',
  '/dev',
  '/etc',
  '/private/etc',
]

/** System directories that never back the default Workspace on Linux. */
export const LINUX_SYSTEM_DIRECTORIES: readonly string[] = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/boot',
  '/proc',
  '/sys',
  '/dev',
  '/root',
]

/** System directory names that never back the default Workspace on Windows, on the candidate's own drive. */
const WINDOWS_SYSTEM_DIRECTORY_NAMES: readonly string[] = [
  'Windows',
  'Program Files',
  'Program Files (x86)',
]

/**
 * Reject a canonical directory that must not become the default Workspace.
 * The personal folder itself always passes; everything else must be an
 * ordinary directory outside the denied sets.
 * @param canonical - `fs.realpath` canon of the candidate directory.
 * @param home - detected personal folder the candidate is measured against.
 * @param platform - Host platform; injectable for deterministic directory tests.
 * @throws when the candidate is a filesystem root, a strict ancestor of the
 * personal folder, a protected personal-folder directory or its child, or a
 * system directory of the running platform.
 */
export function assertPermittedDefaultDirectory(
  canonical: string,
  home: string,
  platform: NodeJS.Platform = process.platform,
): void {
  const paths = platform === 'win32' ? win32 : posix
  const fold = (value: string): string => platform === 'linux' ? value : value.toLowerCase()
  const equal = (left: string, right: string): boolean => fold(left) === fold(right)
  const under = (path: string, root: string): boolean => {
    const target = fold(path)
    const base = fold(root)
    return target === base || target.startsWith(base.endsWith(paths.sep) ? base : `${base}${paths.sep}`)
  }
  if (equal(canonical, home)) return
  const root = paths.parse(canonical).root
  if (root !== '' && equal(root, canonical)) {
    throw new Error(`cannot use '${canonical}' as the default Workspace: the filesystem root is not permitted`)
  }
  if (under(home, canonical)) {
    throw new Error(`cannot use '${canonical}' as the default Workspace: directories containing the personal folder are not permitted`)
  }
  for (const entry of DEFAULT_PROTECTED_HOME_DIRECTORIES) {
    const protectedDirectory = paths.join(home, ...entry.split('/'))
    if (under(canonical, protectedDirectory)) {
      throw new Error(`cannot use '${canonical}' as the default Workspace: protected directories inside the personal folder are not permitted`)
    }
  }
  const system: readonly string[] = platform === 'win32'
    ? WINDOWS_SYSTEM_DIRECTORY_NAMES.map(name => paths.join(root, name))
    : platform === 'darwin'
      ? MACOS_SYSTEM_DIRECTORIES
      : LINUX_SYSTEM_DIRECTORIES
  for (const directory of system) {
    if (under(canonical, directory)) {
      throw new Error(`cannot use '${canonical}' as the default Workspace: system directories are not permitted`)
    }
  }
  const denied = platform === 'win32'
    ? system
    : [...system, ...DEFAULT_PROTECTED_HOME_DIRECTORIES.map(entry => paths.join(home, ...entry.split('/')))]
  for (const directory of denied) {
    if (!equal(canonical, directory) && under(directory, canonical)) {
      throw new Error(`cannot use '${canonical}' as the default Workspace: ancestors of denied directories are not permitted`)
    }
  }
}
