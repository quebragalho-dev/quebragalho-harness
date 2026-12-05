/**
 * The sandbox POLICY home (`ctx.sandboxPolicy`): the single owner of the
 * deployment's sandbox fallbacks plus per-session resolution: the file-effect
 * {@link SandboxMode}, the `workspace-write` root, the explicit extra writable
 * directories from configuration and live Session registrations, and the override
 * kit (the `sandbox/mode` event, its fold, and its write path; the fold is the
 * `sandboxMode` session-projection unit
 * registered here, while the event and write path come from
 * `./session-mode.ts`).
 * Before each agent request, the owner also contributes the resolved policy to
 * the cache-safe runtime-context snapshot. The agent loop logs that snapshot as
 * model history, so replay reconstructs the same mode and root the enforcing
 * consumers resolve without rewriting the stable system prompt.
 *
 * Enforcing filesystem, one-shot bash, and terminal backends read the SAME
 * resolved policy here. The context describes that policy without inventorying
 * capabilities, while each backend retains its own enforcement dialect and each
 * tool owns its operation-specific denial and escalation guidance. The service
 * reads session state once at each operation boundary; executors and providers
 * remain session-free.
 *
 * @module @deepseek-ai/dsh-sandbox-policy
 */

import { homedir } from 'node:os'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { closeSync, constants, fstatSync, openSync, readSync, statSync } from 'node:fs'
import { Context, Service } from '@deepseek-ai/cordis'
import { z as zod } from 'zod'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import { SandboxInvalidRootError, canonicalPath } from '@deepseek-ai/dsh-sandbox'
import type { SandboxExecutionPolicy, SandboxMode } from '@deepseek-ai/dsh-sandbox'
import type { Session } from '@deepseek-ai/dsh-session'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-working-directory'

export { SANDBOX_MODES, setSandboxMode } from './session-mode.ts'

/** Whether a path is usable as an execution-world grant: absolute and free of NUL bytes. */
function isExecutionWorldPath(path: string): boolean {
  return isAbsolute(path) && !path.includes('\0')
}

const DEFAULT_PROTECTED_FILES = [
  '.gitconfig', '.gitmodules', '.bashrc', '.bash_profile', '.bash_login', '.bash_aliases', '.bash_logout',
  '.zshrc', '.zprofile', '.zshenv', '.zlogin', '.zlogout', '.profile', '.envrc', '.npmrc', '.yarnrc',
  '.yarnrc.yml', '.pnp.cjs', '.pnp.loader.mjs', '.pnpmfile.cjs', 'bunfig.toml', '.bunfig.toml',
  '.bazelrc', '.bazelversion', '.bazeliskrc', '.pre-commit-config.yaml', 'lefthook.yml', 'lefthook.yaml',
  '.lefthook.yml', '.lefthook.yaml', 'gradle-wrapper.properties', 'maven-wrapper.properties',
  '.devcontainer.json', '.ripgreprc', 'pyrightconfig.json', '.mcp.json', 'cordis.yml',
] as const
const DEFAULT_PROTECTED_DIRECTORIES = [
  '.git/hooks', '.git/config', '.git/config.worktree', '.config/git', '.vscode', '.idea', '.husky', '.cargo', '.devcontainer', '.yarn', '.mvn',
  'skills', 'hooks', 'extensions',
] as const
import { DEFAULT_PROTECTED_HOME_DIRECTORIES } from '@deepseek-ai/dsh-sandbox'

function validateProtectedEntry(value: string, label: string): string {
  if (value.trim() === '' || isAbsolute(value) || value.includes('\0') || value.split(/[\\/]/u).includes('..')) {
    throw new Error(`sandbox-policy: ${label} entries must be non-empty relative paths without NUL or parent segments`)
  }
  return value
}

/** Git directory pointers contain one path. Bound reads even if a workspace replaces the file. */
const GIT_POINTER_BYTES = 8192

/** Read a regular, bounded Git pointer without blocking on a substituted FIFO. */
function readGitPointer(path: string): string | undefined {
  const flags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NONBLOCK)
  try {
    const fd = openSync(path, flags)
    try {
      if (!fstatSync(fd).isFile()) return undefined
      const bytes = Buffer.alloc(GIT_POINTER_BYTES)
      const length = readSync(fd, bytes)
      if (length === bytes.length) return undefined
      const value = bytes.toString('utf8', 0, length).replace(/[\r\n]+$/u, '')
      return value === '' || /[\0\r\n]/u.test(value) ? undefined : value
    } finally { closeSync(fd) }
  } catch (_unreadable) {
    // The caller still protects the pointer itself when its destination cannot be read.
    return undefined
  }
}

function pathUnder(path: string, root: string): boolean {
  const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin'
  const target = caseInsensitive ? path.toLowerCase() : path
  const base = caseInsensitive ? root.toLowerCase() : root
  return target === base || target.startsWith(base.endsWith(sep) ? base : `${base}${sep}`)
}

function shellSegments(command: string): string[][] {
  const segments: string[][] = []
  let tokens: string[] = []
  let token = ''
  let quote: '"' | "'" | undefined
  const pushToken = (): void => {
    if (token.length > 0) tokens.push(token)
    token = ''
  }
  const pushSegment = (): void => {
    pushToken()
    if (tokens.length > 0) segments.push(tokens)
    tokens = []
  }
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index]
    if (character === undefined) break
    const next = command[index + 1]
    if (quote !== undefined) {
      if (character === quote) quote = undefined
      else if (character === '\\' && quote === '"' && next !== undefined) { token += next; index += 1 }
      else token += character
      continue
    }
    if (character === '"' || character === "'") { quote = character; continue }
    if (character === '\\' && next !== undefined) { token += next; index += 1; continue }
    if (character === '\n' || character === '\r') { pushSegment(); continue }
    if (/\s/u.test(character)) { pushToken(); continue }
    if (character === ';' || character === '|' || character === '&') {
      pushSegment()
      if ((character === '|' || character === '&') && next === character) index += 1
      continue
    }
    token += character
  }
  pushSegment()
  return segments
}

type CriticalPath = { path: string; label: string }

function criticalPathLabel(value: string, policy: SandboxExecutionPolicy, critical: readonly CriticalPath[]): string | undefined {
  if (/[`$]/u.test(value)) return 'expanded removal target'
  const home = homedir()
  const candidate = /^(?:~|\$HOME|\$\{HOME\})[\\/]*$/u.test(value) ? home
    : /^(?:\.|\$PWD|\$\{PWD\})[\\/]*$/u.test(value) ? policy.workspaceRoot
      : canonicalPath(value)
  return critical.find(entry => canonicalPath(entry.path) === canonicalPath(candidate))?.label
}

function indirectRemovalTarget(
  tokens: readonly string[], policy: SandboxExecutionPolicy, critical: readonly CriticalPath[],
): string | undefined {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token === undefined) continue
    const name = token.replaceAll('\\', '/').split('/').at(-1)?.toLowerCase()
    if (name === 'bash' || name === 'sh' || name === 'zsh') {
      const commandIndex = tokens.slice(index + 1).findIndex(value => value === '-c')
      const command = commandIndex < 0 ? undefined : tokens[index + 2 + commandIndex]
      if (command !== undefined) return criticalRemovalText(command, policy, critical)
    }
    if (name === 'eval') return criticalRemovalText(tokens.slice(index + 1).join(' '), policy, critical)
    if (name === 'xargs' && tokens.slice(index + 1).some(value => ['rm', 'rmdir'].includes(value.replaceAll('\\', '/').split('/').at(-1)?.toLowerCase() ?? ''))) {
      return 'indirect removal target'
    }
    if (name === 'find') {
      const args = tokens.slice(index + 1)
      const actionIndex = args.findIndex(value => value === '-delete' || value === '-exec' || value === '-execdir')
      if (actionIndex < 0) continue
      const target = args.find(value => !value.startsWith('-'))
      if (args[actionIndex] === '-delete') return target === undefined ? 'indirect removal target' : criticalPathLabel(target, policy, critical)
      if (args.slice(actionIndex + 1).some(value => ['rm', 'rmdir'].includes(value.replaceAll('\\', '/').split('/').at(-1)?.toLowerCase() ?? ''))) {
        return 'indirect removal target'
      }
    }
  }
  return undefined
}

function criticalRemovalText(command: string, policy: SandboxExecutionPolicy, critical: readonly CriticalPath[]): string | undefined {
  for (const tokens of shellSegments(command)) {
    const indirect = indirectRemovalTarget(tokens, policy, critical)
    if (indirect !== undefined) return indirect
    const args = removalArguments(tokens)
    if (args === undefined) continue
    for (const value of args) {
      if (value === '--' || value.startsWith('-')) continue
      const label = criticalPathLabel(value, policy, critical)
      if (label !== undefined) return label
    }
  }
  return undefined
}

function criticalPowerShellText(command: string, policy: SandboxExecutionPolicy, critical: readonly CriticalPath[]): string | undefined {
  const commands = ['remove-item', 'rm', 'del', 'rd', 'ri', 'erase', 'rmdir']
  for (const tokens of shellSegments(command)) {
    const index = tokens.findIndex(token => commands.includes(token.toLowerCase()))
    const expressionIndex = tokens.findIndex(token => ['invoke-expression', 'iex'].includes(token.toLowerCase()))
    if (expressionIndex >= 0) {
      return criticalPowerShellText(tokens.slice(expressionIndex + 1).join(' '), policy, critical) ?? 'indirect removal target'
    }
    if (index < 0) continue
    for (const value of tokens.slice(index + 1)) {
      if (value === '--' || value.startsWith('-')) continue
      const label = criticalPathLabel(value, policy, critical)
      if (label !== undefined) return label
    }
  }
  return undefined
}

function removalArguments(tokens: readonly string[]): readonly string[] | undefined {
  let index = 0
  let sudoOptionArgument = false
  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) break
    if (sudoOptionArgument) { sudoOptionArgument = false; index += 1; continue }
    if (token === 'if' || token === 'then' || token === 'sudo' || token === 'command' || token === 'env') { index += 1; continue }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/u.test(token)) { index += 1; continue }
    if (token.startsWith('-')) {
      if (token === '-u' || token === '-g' || token === '-C' || token === '--user' || token === '--group' || token === '--chdir') sudoOptionArgument = true
      index += 1
      continue
    }
    const executable = token.replaceAll('\\', '/').split('/').at(-1) ?? ''
    if (executable === 'rm' || executable === 'rmdir') return tokens.slice(index + 1)
    return undefined
  }
  return undefined
}

/**
 * Validate and detach the configured extra writable directories. They stay in
 * their execution-world spelling here: a local host must not canonicalize a
 * remote path. The enforcing host validates each physical directory before granting.
 * @param roots - the configured extra roots, or the empty schema default.
 * @returns a frozen copy, or `undefined` when no extra grant exists.
 */
function resolveAdditionalWritableRoots(roots: readonly string[] | undefined): readonly string[] | undefined {
  if (roots === undefined || roots.length === 0) return undefined
  for (const root of roots) {
    if (!isAbsolute(root) || root.includes('\0')) {
      throw new Error('sandbox-policy: writable directories must be absolute execution-world paths without NUL bytes')
    }
  }
  return Object.freeze([...new Set(roots)])
}

/** Render the policy without claiming which capabilities are mounted. */
function renderPolicyContext(policy: SandboxExecutionPolicy, productName: string): string {
  switch (policy.mode) {
    case 'read-only':
      return `Current ${productName} file policy: read-only. Any available operation enforced by the ${productName} file sandbox cannot modify files in the standing mode. Do not refuse a required modification from this policy alone: try an available tool normally and follow any denial and escalation guidance it returns.`
    case 'workspace-write': {
      const additional = policy.additionalWritableRoots
      const extra = additional === undefined
        ? ''
        : ` Additional writable directories: ${JSON.stringify(additional)}. On Windows, these additional grants apply to file tools only, not sandboxed processes.`
      return `Current ${productName} file policy: workspace-write. Any available operation enforced by the ${productName} file sandbox may modify files under the session workspace: ${JSON.stringify(policy.workspaceRoot)}.${extra} Some platform temporary areas may also be writable.`
    }
    case 'danger-full-access':
      return `Current ${productName} file policy: danger-full-access. The ${productName} file sandbox does not restrict file modifications by available operations.`
    /* v8 ignore next 4 -- SandboxMode is a typed same-process closed union; this branch is only the static exhaustiveness guard. */
    default: {
      const mode: never = policy.mode
      throw new Error(`unreachable sandbox mode: ${String(mode)}`)
    }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    sandboxPolicy: SandboxPolicyService
  }
}

/**
 * Plugin config: the deployment's sandbox default. All optional — `Config`
 * supplies the defaults (`mode: 'read-only'` is the fail-safe default; a
 * deployment that wants a workspace-writable agent opts in explicitly). The
 * runner choice is NOT here (it is the `ctx.sandbox` provider's config), nor
 * is any per-family knob: this is the one shared policy home.
 */
export interface Config {
  /** File-sandbox mode a session starts from (default: `read-only`). */
  mode?: SandboxMode
  /** Product name used only in the model-facing policy guidance (default: DSH). */
  productName?: string
  /**
   * Absolute fallback root for agentless calls and, without the working-directory
   * service, sessions without a header directory (default: `process.cwd()`).
   * Normal agent calls use their session's working directory instead.
   */
  workspaceRoot?: string
  /**
   * Extra physical absolute directories that `workspace-write` may also write under
   * (default: none). The supervisor names them explicitly; there is no
   * automatic repository or gitfile discovery. Entries are execution-world
   * paths: this service validates absoluteness and detaches the list, while
   * the enforcing host rejects missing, non-directory, or symlinked paths. They grant nothing under
   * `read-only`. Windows process confinement ignores them; harness file tools honor them.
   */
  additionalWritableRoots?: string[]
  /** Relative file names protected from autonomous workspace-write mutations. */
  protectedFiles?: string[]
  /** Relative directory names protected from autonomous workspace-write mutations. */
  protectedDirectories?: string[]
  /** Relative paths under the user home protected from autonomous workspace-write mutations. */
  protectedHomeDirectories?: string[]
}

/** Inputs that select the sandbox policy for one capability call. */
export interface SandboxPolicyRequest {
  /** Calling session; its immutable cwd becomes the workspace boundary. */
  session?: Session
  /** Explicit approved mode override, which outranks session policy. */
  mode?: SandboxMode
}

/** The sandbox-mode projection's state schema (state equals the public shape). */
const sandboxModeStateSchema = zod.union([
  zod.literal('read-only'),
  zod.literal('workspace-write'),
  zod.literal('danger-full-access'),
]).nullable()

/**
 * The sandbox-policy service (`ctx.sandboxPolicy`). Owns the deployment
 * default mode, fallback workspace root, session-scoped directory grants, and
 * request-time policy section. Tool layers call {@link resolve} for each execution so a session's
 * mode log and immutable cwd travel together to every enforcing capability.
 */
export class SandboxPolicyService extends Service {
  // Inline schema call: the config catalog walks `static Config` statically.
  static Config: z<Config> = z.object({
    mode: z.union(['read-only', 'workspace-write', 'danger-full-access'] as const).default('read-only'),
    // No schema default: process.cwd() is resolved in the constructor so the
    // stored root is always absolute regardless of how it was supplied.
    workspaceRoot: z.string(),
    productName: z.string().min(1),
    additionalWritableRoots: z.array(z.string()).default([]),
    protectedFiles: z.array(z.string()).default([...DEFAULT_PROTECTED_FILES]),
    protectedDirectories: z.array(z.string()).default([...DEFAULT_PROTECTED_DIRECTORIES]),
    protectedHomeDirectories: z.array(z.string()).default([...DEFAULT_PROTECTED_HOME_DIRECTORIES]),
  })

  static inject = ['sessionProjections']

  /** The deployment default mode — the fallback beneath a session override. */
  readonly defaultMode: SandboxMode
  /** The absolute `workspace-write` fallback root for calls without a session cwd. */
  readonly workspaceRoot: string
  /** The frozen extra writable directories shared by every resolved policy, or `undefined` for none. */
  readonly additionalWritableRoots: readonly string[] | undefined
  /** Relative protected entries supplied by validated deployment configuration. */
  readonly protectedFiles: readonly string[]
  /** Relative protected workspace directories supplied by validated deployment configuration. */
  readonly protectedDirectories: readonly string[]
  /** Relative protected home directories supplied by validated deployment configuration. */
  readonly protectedHomeDirectories: readonly string[]
  /** Independently owned grants for each live Session; never restored from its log. */
  private readonly writableRootRegistrations = new WeakMap<Session, Map<symbol, string>>()
  private sandboxModeProjectionHandle!: ProjectionHandle<SandboxMode | null>

  private readonly productName: string

  constructor(ctx: Context, config: Config) {
    super(ctx, 'sandboxPolicy')
    this.productName = config.productName ?? 'DSH'
    // schemastery (static Config) already filled `mode`; the cast records that
    // runtime fact. `workspaceRoot` has NO schema default, so its fallback to
    // the process cwd is real branching, resolved absolute either way.
    this.defaultMode = config.mode as SandboxMode
    // Execution-world spelling is preserved; enforcing providers resolve filesystem identity on their host.
    const workspaceRoot = config.workspaceRoot ?? process.cwd()
    if (!isExecutionWorldPath(workspaceRoot)) {
      throw new Error('sandbox-policy: workspace root must be an absolute execution-world path without NUL bytes')
    }
    this.workspaceRoot = workspaceRoot
    this.additionalWritableRoots = resolveAdditionalWritableRoots(config.additionalWritableRoots)
    this.protectedFiles = Object.freeze((config.protectedFiles ?? [...DEFAULT_PROTECTED_FILES])
      .map(value => validateProtectedEntry(value, 'protectedFiles')))
    this.protectedDirectories = Object.freeze((config.protectedDirectories ?? [...DEFAULT_PROTECTED_DIRECTORIES])
      .map(value => validateProtectedEntry(value, 'protectedDirectories')))
    this.protectedHomeDirectories = Object.freeze((config.protectedHomeDirectories ?? [...DEFAULT_PROTECTED_HOME_DIRECTORIES])
      .map(value => validateProtectedEntry(value, 'protectedHomeDirectories')))
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    this.sandboxModeProjectionHandle = await ctx.sessionProjections.register({
      key: 'sandboxMode',
      stateVersion: 1,
      stateSchema: sandboxModeStateSchema,
      init: () => null,
      apply: (state, event) => (event.type === 'sandbox/mode' ? event.data.mode : state),
    })

    ctx.inject(['systemPrompt'], (scope: Context) => {
      scope.systemPrompt.context({
        name: 'sandbox:policy',
        order: scope.systemPrompt.getContextOrder('SANDBOX_POLICY'),
        text: (context) => {
          const session = context.agent?.session
          return session === undefined
            ? ''
            : renderPolicyContext(this.resolve({ session }), this.productName)
        },
      })
    })
  }

  /**
   * Resolve the complete policy for one capability call. An approved explicit
   * mode outranks the session's last `sandbox/mode` event, which outranks the
   * deployment default. A session's working directory is its workspace-write
   * boundary, so a Host move of the Session moves the boundary; the configured
   * root is the fallback for agentless calls and, without the working-directory
   * service, sessions without a header directory. Configured extra roots and
   * this Session's active registrations are snapshotted together; existing
   * operations and processes keep their policy.
   * @param request - optional session and approved mode override.
   * @returns the fully resolved per-call mode and absolute workspace root.
   * @throws `SandboxInvalidRootError` (`SANDBOX_INVALID_ROOT`) when the session's directory is
   *   relative or contains a NUL byte.
   */
  resolve(request: SandboxPolicyRequest = {}): SandboxExecutionPolicy {
    const { session } = request
    const registrations = session === undefined ? undefined : this.writableRootRegistrations.get(session)
    const additionalWritableRoots = registrations === undefined
      ? this.additionalWritableRoots
      : resolveAdditionalWritableRoots([...(this.additionalWritableRoots ?? []), ...registrations.values()])
    const workspaceRoot = this.sessionWorkspaceRoot(session)
    const policy: SandboxExecutionPolicy = {
      mode: request.mode ?? (session === undefined ? undefined : this.overrideOf(session)) ?? this.defaultMode,
      workspaceRoot,
      ...additionalWritableRoots === undefined ? {} : { additionalWritableRoots },
      ...session === undefined ? {} : { sessionId: session.id },
    }
    Object.defineProperty(policy, 'protectedPaths', { value: Object.freeze(this.protectedPaths(workspaceRoot)) })
    return policy
  }

  /**
   * Decide whether one mutation target lies below a protected path.
   * @param path - candidate mutation target.
   * @param policy - resolved per-call sandbox policy.
   * @returns whether the target resolves under a protected path.
   */
  isProtectedPath(path: string, policy: SandboxExecutionPolicy): boolean {
    if (policy.mode !== 'workspace-write') return false
    const target = canonicalPath(path)
    return (policy.protectedPaths ?? []).some(root => pathUnder(target, root))
  }

  /**
   * Decide whether a mutation target is inside a root granted to workspace-write.
   * @param path - candidate mutation target in execution-world spelling.
   * @param policy - resolved per-call sandbox policy.
   * @returns whether the target is under the workspace or an explicit writable root.
   */
  isWritablePath(path: string, policy: SandboxExecutionPolicy): boolean {
    if (policy.mode !== 'workspace-write') return false
    const target = canonicalPath(path)
    const roots = [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])]
    return roots.some(root => pathUnder(target, canonicalPath(root)))
  }

  /**
   * Recognize a critical root, home, or workspace removal without executing the command.
   * @param command - shell source to inspect without executing it.
   * @param policy - resolved per-call sandbox policy.
   * @returns a critical target label when static recognition finds one.
   */
  criticalRemovalTarget(command: string, policy: SandboxExecutionPolicy): string | undefined {
    const critical = [{ path: '/', label: 'filesystem root' }, { path: homedir(), label: 'user home' },
      { path: policy.workspaceRoot, label: 'workspace root' }]
    return criticalRemovalText(command, policy, critical)
  }

  /**
   * Recognize a critical PowerShell removal without executing the command.
   * @param command - PowerShell source to inspect without executing it.
   * @param policy - resolved per-call sandbox policy.
   * @returns a critical target label when static recognition finds one.
   */
  criticalPowerShellRemovalTarget(command: string, policy: SandboxExecutionPolicy): string | undefined {
    const critical = [{ path: '/', label: 'filesystem root' }, { path: homedir(), label: 'user home' },
      { path: policy.workspaceRoot, label: 'workspace root' }]
    return criticalPowerShellText(command, policy, critical)
  }

  private protectedPaths(workspaceRoot: string): readonly string[] {
    const home = homedir()
    const homeFiles = this.protectedFiles.map(entry => join(home, entry))
    const homeDirectories = this.protectedHomeDirectories.map(entry => join(home, entry))
    const gitControls = this.linkedGitControls(workspaceRoot)
    const workspacePaths = [...this.protectedFiles, ...this.protectedDirectories].flatMap(entry =>
      gitControls !== undefined && /^\.git[\\/]/u.test(entry) ? [] : [join(workspaceRoot, entry)])
    return [...new Set([...homeFiles, ...homeDirectories, ...workspacePaths,
      ...(gitControls ?? [])].map(canonicalPath))]
  }

  /** Protect a checkout's Git directory pointers even when it has a grant to the shared Git directory. */
  private linkedGitControls(workspaceRoot: string): readonly string[] | undefined {
    const pointer = join(workspaceRoot, '.git')
    try {
      if (statSync(pointer, { throwIfNoEntry: false })?.isFile() !== true) return undefined
    } catch (_unreadable) {
      // Preserve the pointer's protection if its type cannot be determined.
      return [pointer]
    }
    const directory = /^gitdir: (.+)$/u.exec(readGitPointer(pointer) ?? '')?.[1]
    if (directory === undefined || directory === '') return [pointer]
    const gitdir = resolve(workspaceRoot, directory)
    const commonPointer = join(gitdir, 'commondir')
    const common = resolve(gitdir, readGitPointer(commonPointer) ?? '.')
    const extraControls = [...this.protectedFiles, ...this.protectedDirectories].flatMap((entry) => {
      const child = /^\.git[\\/](.+)$/u.exec(entry)?.[1]
      return child === undefined ? [] : [join(child === 'config' || /^hooks(?:[\\/]|$)/u.test(child) ? common : gitdir, child)]
    })
    return [pointer, commonPointer, ...extraControls]
  }

  /**
   * The workspace-write boundary: the session's directory from the working-directory service; without
   * that service its header directory, else the configured root.
   */
  private sessionWorkspaceRoot(session: Session | undefined): string {
    if (session === undefined) return this.workspaceRoot
    const cwd = this.ctx.get('workingDirectory')?.get(session) ?? session.header.cwd
    if (cwd === undefined) return this.workspaceRoot
    if (!isExecutionWorldPath(cwd)) {
      throw new SandboxInvalidRootError(cwd, 'the Session working directory must be an absolute execution-world path without NUL bytes', 'sandbox workspace root')
    }
    return cwd
  }

  /**
   * Permit writes under one directory in this Session's future workspace-write
   * operations. The calling context owns the effect; disposal removes only this
   * registration. Other grants to the directory remain effective. Existing
   * operations and persistent processes retain their resolved permissions.
   * Grants are runtime-only and must be registered again after resume or fork.
   * On Windows, only harness file tools honor extra grants; process permissions stay unchanged.
   * @param session - exact live Session receiving the grant; other Sessions and agentless calls are unaffected.
   * @param directory - absolute execution-world path; execution rejects missing, non-directory, or symlinked paths.
   * @returns the exact Cordis effect disposer for this registration.
   * @throws when the directory is relative or contains a NUL byte.
   */
  registerWritableRoot(session: Session, directory: string): () => void {
    resolveAdditionalWritableRoots([directory])
    const dispose = this.ctx.effect(() => {
      let registrations = this.writableRootRegistrations.get(session)
      if (registrations === undefined) {
        registrations = new Map()
        this.writableRootRegistrations.set(session, registrations)
      }
      const key = Symbol()
      registrations.set(key, directory)
      return () => {
        registrations.delete(key)
        if (registrations.size === 0) this.writableRootRegistrations.delete(session)
      }
    }, 'sandboxPolicy.registerWritableRoot()')
    // oxlint-disable-next-line typescript/no-misused-promises -- synchronous cleanup preserves the exact Cordis effect disposer
    return dispose
  }

  /**
   * Read the session override without applying the deployment default.
   * @param session - session whose log supplies the override.
   * @returns the last logged mode, or `undefined` without one.
   */
  overrideOf(session: Session): SandboxMode | undefined {
    return this.sandboxModeProjectionHandle.stateOf(session) ?? undefined
  }
}

export default SandboxPolicyService
