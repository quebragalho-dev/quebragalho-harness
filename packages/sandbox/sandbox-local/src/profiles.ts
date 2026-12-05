/**
 * Internal platform-profile builders for the local sandbox provider.
 *
 * @module @deepseek-ai/dsh-sandbox-local/profiles
 */

import { existsSync, lstatSync, mkdirSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { grantArgs as landlockGrantArgs } from '@deepseek-ai/node-addon-system/landlock-run'
import { SandboxPreparationError, workspaceWritableRoots, writableRoots } from '@deepseek-ai/dsh-sandbox'
import type { SandboxPolicy } from '@deepseek-ai/dsh-sandbox'

function containsPath(root: string, target: string): boolean {
  const child = relative(root, target)
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child)
}

/** Only a recognized Git administrative directory may get an empty hook directory. */
function prepareGitHooks(path: string): boolean {
  if (basename(path) !== 'hooks') return false
  const gitDirectory = dirname(path)
  if (lstatSync(join(gitDirectory, 'HEAD'), { throwIfNoEntry: false })?.isFile() !== true
    || lstatSync(join(gitDirectory, 'objects'), { throwIfNoEntry: false })?.isDirectory() !== true) return false
  try { mkdirSync(path) } catch (error) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory() !== true) {
      throw new SandboxPreparationError(`Cannot prepare the Git hook directory ${JSON.stringify(path)} for the Linux sandbox. Check its permissions and try again.`,
        'SANDBOX_PREPARATION_FAILED', { cause: error })
    }
  }
  return true
}

/**
 * Build bwrap mounts without creating missing protected files in host-backed write grants.
 * @param policy - file-effect policy to express as bwrap mounts.
 * @param uncovered - receives absent protected paths the profile cannot keep non-writable.
 * @returns profile arguments before the trailing separator and command argv.
 */
export function bwrapProfileArgs(policy: SandboxPolicy, uncovered?: (paths: readonly string[]) => void): string[] {
  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--unshare-pid', '--proc', '/proc', '--die-with-parent']
  if (policy.mode !== 'workspace-write') return args

  args.push('--tmpfs', '/tmp')
  const roots = workspaceWritableRoots(policy)
  for (const root of roots) args.push('--bind', root, root)
  const mounted: string[] = []
  const missing: string[] = []
  for (const path of [...(policy.protectedPaths ?? [])].sort()) {
    // Outside host-backed write grants the host is already read-only; private /tmp needs no host mounts.
    if (!roots.some(root => containsPath(root, path) || containsPath(path, root))) continue
    if (mounted.some(parent => containsPath(parent, path))) continue
    if (existsSync(path) || prepareGitHooks(path)) {
      args.push('--ro-bind', path, path)
      mounted.push(path)
    } else {
      missing.push(path)
    }
  }
  if (missing.length > 0) uncovered?.(missing)
  return args
}

/**
 * Build the Landlock launcher grants for one file-effect policy.
 * @param policy - file-effect policy to express as Landlock allow-list grants.
 * @returns launcher grant arguments before the trailing separator and command argv.
 */
export function landlockProfileArgs(policy: SandboxPolicy): string[] {
  const readWrite = ['/dev/null']
  if (policy.mode === 'workspace-write') {
    readWrite.push('/tmp', ...workspaceWritableRoots(policy))
  }
  return landlockGrantArgs({ readOnly: ['/'], readWrite })
}

/** Quote one path as an SBPL string literal. */
function sbplString(path: string): string {
  return `"${path.replaceAll('\\', String.raw`\\`).replaceAll('"', String.raw`\"`)}"`
}

/**
 * Build the sandbox-exec arguments and SBPL profile for one policy. The
 * workspace-owned writable roots (workspace plus explicit extra directories)
 * come from the shared {@link writableRoots} helper (canonical, deduplicated)
 * so the Seatbelt grant and the in-process fs fence
 * (`@deepseek-ai/dsh-fs-sandbox`) can never drift apart; the helper adds the
 * documented Seatbelt temp areas.
 * @param policy - file-effect policy to express as an SBPL profile.
 * @returns sandbox-exec arguments before the trailing separator and command argv.
 */
export function seatbeltProfileArgs(policy: SandboxPolicy): string[] {
  const forms = ['(version 1)', '(allow default)', '(deny file-write*)', `(allow file-write* (literal ${sbplString('/dev/null')}))`]
  const roots = writableRoots(policy)
  if (roots.length > 0) {
    forms.push(`(allow file-write* ${roots.map(root => `(subpath ${sbplString(root)})`).join(' ')})`)
  }
  const protectedPaths = policy.protectedPaths ?? []
  if (protectedPaths.length > 0) {
    forms.push(`(deny file-write* ${protectedPaths.map(path => `(subpath ${sbplString(path)})`).join(' ')})`)
  }
  return ['-p', forms.join(' ')]
}
