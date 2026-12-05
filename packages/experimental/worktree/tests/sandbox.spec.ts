import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SandboxUnavailableError } from '@deepseek-ai/dsh-sandbox'
import LocalSandbox from '@deepseek-ai/dsh-sandbox-local'
import { runCommand } from '../src/process.ts'
import { announcedAgent, filterCommand, git, harness, repository, testAgent } from './harness.ts'

let ctx: Context | undefined
let root: string | undefined

const sandboxRunner = await (async () => {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return undefined
  const probe = new Context()
  try {
    await probe.plugin(LocalSandbox)
    const result = await probe.sandbox.confine([process.execPath, '--version'], { mode: 'read-only', workspaceRoot: process.cwd() })
    return result.argv[0]
  } catch (error: unknown) {
    if (error instanceof SandboxUnavailableError) return undefined
    throw error
  } finally {
    await probe.fiber.dispose()
  }
})()
const deniesProtectedWrites = process.platform === 'darwin' || sandboxRunner === 'bwrap'
const denial = /permission denied|operation not permitted|read-only file system|denied/iu
const gitLimits = { timeoutMs: 30_000, graceMs: 1_000, maxOutputBytes: 65_536 }

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

// The local sandbox's POSIX kernel runners are covered here; Windows ACL enforcement has its own native lane.
// Source-tree repositories stay outside the temporary directories independently writable under workspace-write.
describe.skipIf(sandboxRunner === undefined)('worktree standing sandbox policy', () => {
  it('refuses creation under read-only policy without changing the Session directory', async () => {
    root = await repository(process.cwd())
    const pool = join(root, '.agents', 'worktrees')
    await mkdir(pool, { recursive: true })
    ctx = await harness(root, {}, 'read-only')
    const agent = testAgent(ctx, root)
    const confine = vi.spyOn(ctx.sandbox, 'confine')
    await expect(ctx.worktrees.create(agent, { name: 'denied' })).rejects.toThrow(/permission denied|operation not permitted|read-only file system/i)
    expect(await readdir(pool)).toEqual([])
    expect(ctx.workingDirectory.get(agent.session)).toBe(root)
    expect(await git(root, 'branch', '--list', 'denied')).toBe('')
    expect(confine.mock.calls.length).toBeGreaterThan(0)
    expect(confine.mock.calls.every(call => call[1].mode === 'read-only' && call[1].workspaceRoot === root)).toBe(true)
  })

  it('creates an unfiltered checkout in the default pool under the source workspace-write grant', async () => {
    root = await repository(process.cwd())
    await writeFile(join(root, '.gitattributes'), '*.txt filter=configured -text\n')
    await git(root, 'add', '.gitattributes')
    await git(root, 'commit', '-m', 'attributes')
    const { command, marker } = await filterCommand(root)
    await git(root, 'config', 'filter.configured.smudge', command)
    await git(root, 'config', 'filter.configured.required', 'true')
    ctx = await harness(root, {}, 'workspace-write')
    const agent = testAgent(ctx, root)
    const confine = vi.spyOn(ctx.sandbox, 'confine')
    const created = await ctx.worktrees.create(agent, { name: 'allowed' })
    const checkout = join(root, '.agents', 'worktrees', 'allowed')

    expect(created.path).toBe(checkout)
    await expect(access(marker)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(checkout, 'tracked.txt'), 'utf8')).toBe('initial\n')
    expect(await git(checkout, 'branch', '--show-current')).toBe('allowed')
    expect(await git(root, 'branch', '--show-current')).toBe('main')
    expect(await git(root, 'worktree', 'list', '--porcelain')).toContain(`worktree ${checkout}`)
    expect(ctx.workingDirectory.get(agent.session)).toBe(checkout)
    expect(confine.mock.calls.length).toBeGreaterThan(0)
    expect(confine.mock.calls.every(call => call[1].mode === 'workspace-write' && call[1].workspaceRoot === root)).toBe(true)
  })

  it('commits and creates a branch inside an ordinary workspace', async () => {
    root = await repository(process.cwd())
    ctx = await harness(root, {}, 'workspace-write')
    const agent = await announcedAgent(ctx, root)
    const policy = ctx.sandboxPolicy.resolve({ session: agent.session })
    const signal = new AbortController().signal
    await runCommand(ctx, gitLimits, policy, root, ['git', 'commit', '--allow-empty', '-m', 'allowed'], signal)
    await runCommand(ctx, gitLimits, policy, root, ['git', 'branch', 'allowed-branch'], signal)
    expect(await git(root, 'log', '-1', '--format=%s', 'allowed-branch')).toBe('allowed')
  })

  it.skipIf(!deniesProtectedWrites).each(['ordinary', 'linked'] as const)(
    'denies Git control writes in a %s workspace', async (kind) => {
      root = await repository(process.cwd())
      const common = join(root, '.git')
      const workspace = kind === 'linked' ? join(root, 'linked') : root
      if (kind === 'linked') await git(root, 'worktree', 'add', '-b', 'linked', workspace)
      const host = await harness(workspace, {}, 'workspace-write')
      ctx = host
      const agent = await announcedAgent(host, workspace)
      const policy = host.sandboxPolicy.resolve({ session: agent.session })
      if (kind === 'linked') expect(policy.additionalWritableRoots).toEqual([common])
      const signal = new AbortController().signal
      const config = join(common, 'config')
      const hook = join(common, 'hooks', 'pre-commit')
      const before = await readFile(config, 'utf8')
      const tryWrite = (path: string) => runCommand(host, gitLimits, policy, workspace,
        ['sh', '-c', 'printf "smoke-test\\n" > "$1"', 'write-probe', path], signal)
      await expect(tryWrite(hook)).rejects.toThrow(denial)
      await expect(tryWrite(config)).rejects.toThrow(denial)
      await expect(runCommand(host, gitLimits, policy, workspace, ['git', 'config', 'user.name', 'blocked'], signal))
        .rejects.toThrow(/permission denied|operation not permitted|read-only file system|device or resource busy/iu)
      await expect(access(hook)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(await readFile(config, 'utf8')).toBe(before)
      if (kind === 'linked') {
        const pointer = join(workspace, '.git')
        const pointerContents = await readFile(pointer, 'utf8')
        await expect(tryWrite(pointer)).rejects.toThrow(denial)
        expect(await readFile(pointer, 'utf8')).toBe(pointerContents)
      }
    },
  )

  it('enters an existing worktree under read-only policy with confined read commands, and the boundary follows', async () => {
    root = await repository(process.cwd())
    const checkout = join(root, '.agents', 'worktrees', 'existing')
    await git(root, 'worktree', 'add', '-b', 'existing', checkout)
    const before = await git(root, 'worktree', 'list', '--porcelain')
    ctx = await harness(root, {}, 'read-only')
    const agent = testAgent(ctx, root)
    const confine = vi.spyOn(ctx.sandbox, 'confine')

    await expect(ctx.worktrees.enter(agent, { name: 'existing' })).resolves.toEqual({ path: checkout, branch: 'existing', repositoryRoot: root })
    expect(confine.mock.calls.length).toBeGreaterThan(0)
    expect(confine.mock.calls.every(call => call[1].mode === 'read-only' && call[1].workspaceRoot === root)).toBe(true)
    expect(ctx.sandboxPolicy.resolve({ session: agent.session }).workspaceRoot).toBe(checkout)
    expect(await git(root, 'worktree', 'list', '--porcelain')).toBe(before)
    await expect(ctx.worktrees.exit(agent)).resolves.toMatchObject({ path: checkout })
    expect(ctx.sandboxPolicy.resolve({ session: agent.session }).workspaceRoot).toBe(root)
  })

  it('creates and restores from a linked checkout, whose shared Git administration directory the linked-worktree grant covers', async () => {
    root = await repository(process.cwd())
    const administration = join(root, '.git')
    const linked = join(root, 'linked')
    await git(root, 'worktree', 'add', '-b', 'linked', linked)
    ctx = await harness(linked, {}, 'workspace-write')
    const agent = await announcedAgent(ctx, linked)
    expect(ctx.sandboxPolicy.resolve({ session: agent.session }).additionalWritableRoots).toEqual([administration])
    const created = await ctx.worktrees.create(agent, { name: 'shared-admin' })
    const checkout = join(linked, '.agents', 'worktrees', 'shared-admin')

    expect(created.path).toBe(checkout)
    expect(await git(checkout, 'branch', '--show-current')).toBe('shared-admin')
    expect(await git(root, 'worktree', 'list', '--porcelain')).toContain(`worktree ${checkout}`)
    expect(ctx.workingDirectory.get(agent.session)).toBe(checkout)

    // The Session's root is now the removed checkout; restoration is bounded by the linked source checkout and keeps the grant.
    await rm(checkout, { recursive: true, force: true })
    const confine = vi.spyOn(ctx.sandbox, 'confine')
    expect(await ctx.worktrees.restore(agent, created)).toEqual({ path: checkout, branchRecreated: false })
    expect(await git(checkout, 'branch', '--show-current')).toBe('shared-admin')
    expect(confine.mock.calls.length).toBeGreaterThan(0)
    const bounded = confine.mock.calls
      .every(call => call[1].workspaceRoot === linked && call[1].additionalWritableRoots?.includes(administration))
    expect(bounded).toBe(true)
  })

  it('commits inside the worktree the Session created, and holds no grant after leaving it', async () => {
    root = await repository(process.cwd())
    ctx = await harness(root, {}, 'workspace-write')
    const agent = await announcedAgent(ctx, root)
    expect(ctx.sandboxPolicy.resolve({ session: agent.session }).additionalWritableRoots).toBeUndefined()
    const created = await ctx.worktrees.create(agent, { name: 'committing' })
    const limits = { timeoutMs: 30_000, graceMs: 1_000, maxOutputBytes: 65_536 }

    // The worktree's index and the repository's objects live in the source checkout's Git directory, outside the Session's root.
    expect(ctx.sandboxPolicy.resolve({ session: agent.session })).toMatchObject({ workspaceRoot: created.path, additionalWritableRoots: [join(root, '.git')] })
    await runCommand(
      ctx, limits, ctx.sandboxPolicy.resolve({ session: agent.session }), created.path,
      ['git', '-c', 'core.hooksPath=/dev/null', 'commit', '--allow-empty', '-m', 'from the worktree'], new AbortController().signal,
    )
    expect(await git(created.path, 'log', '-1', '--format=%s')).toBe('from the worktree')

    await ctx.worktrees.exit(agent)
    expect(ctx.sandboxPolicy.resolve({ session: agent.session })).toMatchObject({ workspaceRoot: root })
    expect(ctx.sandboxPolicy.resolve({ session: agent.session }).additionalWritableRoots).toBeUndefined()
  })

  it('restores a removed worktree under the source checkout boundary while the Session root is the removed directory', async () => {
    root = await repository(process.cwd())
    ctx = await harness(root, {}, 'workspace-write')
    const agent = testAgent(ctx, root)
    const created = await ctx.worktrees.create(agent, { name: 'restored' })
    expect(ctx.workingDirectory.get(agent.session)).toBe(created.path)
    await rm(created.path, { recursive: true, force: true })
    const confine = vi.spyOn(ctx.sandbox, 'confine')

    expect(await ctx.worktrees.restore(agent, created)).toEqual({ path: created.path, branchRecreated: false })

    expect(await git(created.path, 'branch', '--show-current')).toBe('restored')
    expect(confine.mock.calls.length).toBeGreaterThan(0)
    expect(confine.mock.calls.every(call => call[1].mode === 'workspace-write' && call[1].workspaceRoot === root)).toBe(true)
  })
})
