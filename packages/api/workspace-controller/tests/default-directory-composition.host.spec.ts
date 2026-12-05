/** Default-folder switching through the Loader-composed stack: the shipped
 * workspace-controller row over the real registry with memory storage.
 * No home directory is touched: every directory is staged under a temp root.
 */
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import RemoteAccessService from '@deepseek-ai/dsh-api-remote-access'
import WorkspaceRegistry from '@deepseek-ai/dsh-workspace'
import WorkspaceController from '../src/index.ts'
import { MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

const roots: Context[] = []
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(ctx => ctx.fiber.dispose()))
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Boot the real workspace-controller row through the Loader with memory storage. */
async function composed(options: { defaultWorkspaceLocation?: 'home' | 'documents' } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'dsh-default-directory-composition-')))
  tempDirs.push(root)
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend())
  const storageDomain = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', storageDomain)
  ctx.provide('storageDomain', storageDomain)
  ctx.provide('sessionPersistence', { list: () => Promise.resolve([]) } as never)
  const dispose = (): void => {}
  ctx.provide('typert', {
    lookups: { configure: () => dispose },
    contexts: { configureHost: () => dispose },
    resources: { register: vi.fn(() => dispose) },
  } as never)
  new RemoteAccessService(ctx)
  await ctx.plugin(Loader).await()
  Object.assign(ctx.loader.builtins, {
    'workspace-registry': WorkspaceRegistry,
    'workspace-controller': WorkspaceController,
  })
  await ctx.loader.root.update([
    { id: 'workspace-registry', name: 'cordis:workspace-registry' },
    {
      id: 'workspace-controller',
      name: 'cordis:workspace-controller',
      config: { defaultWorkspaceLocation: options.defaultWorkspaceLocation ?? 'home' },
    },
  ])
  await ctx.loader.await()
  expect(ctx.loader.resolve('workspace-controller')).toBeDefined()
  return { ctx, controller: ctx.workspaceController, root }
}

function stageDir(name: string): string {
  const platformRoot = process.platform === 'win32' ? tmpdir() : '/tmp'
  const parent = mkdtempSync(join(platformRoot, 'dsh-workspace-default-'))
  tempDirs.push(parent)
  const path = join(parent, name)
  mkdirSync(path, { recursive: true })
  return realpathSync(path)
}

describe('default directory Loader composition', () => {
  it('serves the switch verbs over the composed row with home as the restore target', async () => {
    const { controller, ctx } = await composed()
    const first = stageDir('first')
    const second = stageDir('second')
    await expect(controller.resolveDefaultDirectory(new AbortController().signal)).resolves.toMatchObject({
      path: homedir(),
      systemDefault: homedir(),
      userOverridden: false,
    })
    const marked = await controller.setDefaultDirectory({ path: first })
    expect(marked.workspace.path).toBe(first)
    await expect(controller.resolveDefaultDirectory(new AbortController().signal)).resolves.toMatchObject({
      path: first,
      systemDefault: homedir(),
      userOverridden: true,
    })
    const moved = await controller.setDefaultDirectory({ path: second })
    expect(moved.workspace.path).toBe(second)
    expect(ctx.workspaceRegistry.getDefaultWorkspace()?.path).toBe(second)
    expect(ctx.workspaceRegistry.list().map(workspace => workspace.path)).toContain(first)
    const restored = await controller.setDefaultDirectory({ path: homedir() })
    expect(restored.workspace.path).toBe(homedir())
    await expect(controller.resolveDefaultDirectory(new AbortController().signal)).resolves.toMatchObject({
      path: homedir(),
      userOverridden: false,
    })
  })

  it('rejects invalid directories through the composed stack without marking', async () => {
    const { controller, ctx, root } = await composed()
    await expect(controller.setDefaultDirectory({ path: join(root, 'missing') }))
      .rejects.toMatchObject({ code: 'workspace/invalid-path' })
    expect(ctx.workspaceRegistry.getDefaultWorkspace()).toBeUndefined()
  })
})
