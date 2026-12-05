/** Desktop ships without DeepSeek web search: with no credential configured,
 * the web/auth seam boots to completion, registers no search provider, and
 * the model tools expose web_fetch without web_search.
 *
 * The provider rows come from the real base composition (disabled expressions
 * intact); the tool-web config comes from the real Desktop preset rows. A
 * regression here hangs the boot waiting for `deepseekAuth`.
 */
import { readFileSync } from 'node:fs'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import AgentRegistry, { agentEvents, type Agent } from '@deepseek-ai/dsh-agent'
import { createScope } from '@deepseek-ai/dsh-scope'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import WebRuntime from '@deepseek-ai/dsh-web'
import * as WebFetchHttp from '@deepseek-ai/dsh-web-fetch-http'
import * as WebSearchDeepseek from '@deepseek-ai/dsh-web-search-deepseek'
import * as WebDeepseekApi from '@deepseek-ai/dsh-web-deepseek-api'
import DeepseekAuth from '@deepseek-ai/dsh-deepseek-auth'
import DeepseekAccount from '@deepseek-ai/dsh-deepseek-account'
import * as ToolWeb from '@deepseek-ai/dsh-tool-web'
import { afterEach, describe, expect, it, vi } from 'vitest'

const roots: Context[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(ctx => ctx.fiber.dispose()))
  vi.unstubAllEnvs()
})

interface PatchRow {
  id: string
  name?: string
  disabled?: boolean
  config?: Record<string, unknown>
}

/** Rows of the shipped base composition, disabled expressions intact. */
function baseRows(): PatchRow[] {
  const patches = parseEntryYaml(readFileSync(
    new URL('../cordis.patch.yml', import.meta.url), 'utf8',
  )) as Array<{ insert?: PatchRow[] }>
  return patches.flatMap(patch => patch.insert ?? [])
}

/** The desktop preset tool-web configs from the real Desktop composition. */
function desktopToolWebConfigs(): Array<Record<string, unknown>> {
  const raw: unknown = parseEntryYaml(readFileSync(
    new URL('../../../../apps/desktop-host/desktop.patch.yml', import.meta.url), 'utf8',
  ))
  const rows = (Array.isArray(raw) ? raw as PatchRow[] : (raw as { insert?: PatchRow[] }).insert ?? [])
  const presets = rows
    .filter(row => row.id === 'preset-standard' || row.id === 'preset-ptc' || row.id === 'preset-cordis')
  expect(presets).toHaveLength(3)
  const plugins = presets.flatMap(preset =>
    ((preset.config as { plugins?: Array<{ name?: string; config?: Record<string, unknown> }> }).plugins ?? [])
      .filter(plugin => plugin.name === '@deepseek-ai/dsh-tool-web')
      .map(plugin => plugin.config ?? {}),
  )
  expect(plugins).toHaveLength(3)
  return plugins
}

const WEB_ROW_IDS = [
  'web', 'web-fetch-http', 'web-search-deepseek', 'web-deepseek-api', 'deepseek-auth', 'deepseek-account',
]

/** Boot the shipped web/auth rows with a Desktop profile and no credential. */
async function bootDesktopWeb() {
  const ctx = new Context()
  roots.push(ctx)
  ctx.provide('profileContext', {
    name: 'desktop', dir: '/profile', patchPath: '/profile/cordis.patch.yml', installAnchor: '/profile/package.json',
    cwd: '/project', home: '/home', startedBundles: [], overlayPaths: [], telemetryDisabledEnv: undefined,
  })
  ctx.baseUrl = import.meta.url
  await ctx.plugin(Loader).await()
  Object.assign(ctx.loader.builtins, {
    include: (await import('@deepseek-ai/cordis-plugin-include')).default,
    'dsh-web': WebRuntime,
    'dsh-web-fetch-http': WebFetchHttp,
    'dsh-web-search-deepseek': WebSearchDeepseek,
    'dsh-web-deepseek-api': WebDeepseekApi,
    'dsh-deepseek-auth': DeepseekAuth,
    'dsh-deepseek-account': DeepseekAccount,
  })
  const rows = baseRows()
    .filter(row => WEB_ROW_IDS.includes(row.id))
    .map(row => ({ ...row, name: `cordis:${row.name?.replace('@deepseek-ai/', '')}` }))
  expect(rows.map(row => row.id).sort()).toEqual([...WEB_ROW_IDS].sort())
  await ctx.loader.root.update(rows)
  await Promise.race([
    ctx.loader.await(),
    new Promise((_, reject) => setTimeout(
      () => { reject(new Error('desktop web/auth rows did not finish booting: a plugin is waiting for a service')) },
      10_000,
    )),
  ])
  return ctx
}

function agentOnRoute(id: string, route?: string): Agent {
  const requestContext = () => route === undefined ? undefined : { provider: route, model: 'test' }
  const current = (): Readonly<ModelSelection> | undefined => undefined
  return { id: brandString<SessionId>(id), session: { requestContext }, model: { current } } as Agent
}

describe('desktop composition without DeepSeek', () => {
  it('disables the DeepSeek web rows on the Desktop profile', async () => {
    const ctx = await bootDesktopWeb()
    try {
      for (const id of ['web-search-deepseek', 'web-deepseek-api', 'deepseek-auth', 'deepseek-account']) {
        expect(ctx.loader.resolve(id).disabled).toBe(true)
      }
      expect(ctx.loader.resolve('web').disabled).not.toBe(true)
      expect(ctx.loader.resolve('web-fetch-http').disabled).not.toBe(true)
    } finally {
      roots.splice(roots.indexOf(ctx), 1)
      await ctx.fiber.dispose()
    }
  })

  it('boots with no credential and registers no search provider', async () => {
    const ctx = await bootDesktopWeb()
    try {
      expect(ctx.web.listProviders().search).toEqual([])
      expect(ctx.web.listProviders().fetch.map(provider => provider.id)).toContain('http')
      await expect(ctx.web.searchReady('qg')).resolves.toBe(true)
    } finally {
      roots.splice(roots.indexOf(ctx), 1)
      await ctx.fiber.dispose()
    }
  })

  it('exposes web_fetch without web_search to the model under the Desktop tool-web config', async () => {
    const configs = desktopToolWebConfigs()
    for (const config of configs) expect(config['search']).toBe(false)
    const ctx = new Context()
    roots.push(ctx)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(WebRuntime, {})
    const fiber = await ctx.plugin(ToolWeb, { search: false, fetch: true })
    try {
      const agent = agentOnRoute('desktop-no-deepseek', 'qg')
      await ctx.plugin(Object.assign((inner: Context) => { createScope(inner, agent) }, { inject: ['tools'] }))
      await agentEvents(ctx, agent).serial('agent/created', { source: 'startup' })
      const names = ctx.tools.getAll(agent).map(tool => tool.name)
      expect(names).toContain('web_fetch')
      expect(names).not.toContain('web_search')
    } finally {
      await fiber.dispose()
    }
  })
})
