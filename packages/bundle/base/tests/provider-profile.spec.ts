/** Boot the shipped model rows through the Loader without contacting a provider. */
import { readFileSync } from 'node:fs'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { parseEntryYaml, type PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import DefaultModel from '@deepseek-ai/dsh-agent-default-model'
import Authorization from '@deepseek-ai/dsh-authorization'
import DeepSeekAccount from '@deepseek-ai/dsh-deepseek-account'
import DeepSeekAuth from '@deepseek-ai/dsh-deepseek-auth'
import Llm from '@deepseek-ai/dsh-llm'
import * as AccountRoute from '@deepseek-ai/dsh-llm-deepseek-account'
import * as ApiRoute from '@deepseek-ai/dsh-llm-deepseek-api-key'
import * as Qg from '@deepseek-ai/dsh-llm-qg'
import { expect, it, onTestFinished } from 'vitest'
import { MemoryCredentials } from '../../../credentials/credentials/tests/memory.ts'

it.each(['desktop', 'headless', 'web'])('mounts the model providers and default selection for %s', async (name) => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  ctx.provide('profileContext', { name, dir: '/profile', patchPath: '/profile/cordis.patch.yml', installAnchor: '/profile/package.json',
    cwd: '/project', home: '/home', startedBundles: [], overlayPaths: [], telemetryDisabledEnv: undefined })
  await ctx.plugin(MemoryCredentials)
  ctx.baseUrl = import.meta.url
  await ctx.plugin(Loader).await()
  const modules = {
    'dsh-agent-default-model': DefaultModel, 'dsh-authorization': Authorization, 'dsh-llm': Llm,
    'dsh-deepseek-account': DeepSeekAccount, 'dsh-deepseek-auth': DeepSeekAuth, 'dsh-llm-deepseek-account': AccountRoute,
    'dsh-llm-deepseek-api-key': ApiRoute, 'dsh-llm-qg': Qg,
  }
  Object.assign(ctx.loader.builtins, modules)
  const patches = parseEntryYaml(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')) as PatchOptions[]
  const rows = patches.flatMap(patch => patch.insert ?? []).flatMap((row) => {
    const module = row.name.replace('@deepseek-ai/', '')
    return Object.hasOwn(modules, module) ? [{ ...row, name: `cordis:${module}` }] : []
  })
  await ctx.loader.root.update(rows)
  await ctx.loader.await()
  const desktop = name === 'desktop'
  expect(ctx.llm.listProviders().map(provider => provider.id).sort()).toEqual(desktop ? ['qg'] : ['deepseek-account', 'deepseek-official'])
  expect(ctx.agentDefaultModel.currentSelection()).toEqual(desktop ? { provider: 'qg', model: 'muse-spark-1.3-contributor' }
    : { provider: 'deepseek-official', model: 'deepseek-flash' })
  expect(ctx.loader.resolve('deepseek-account').disabled).toBe(desktop)
  expect(ctx.loader.resolve('deepseek-auth').disabled).toBe(desktop)
  if (desktop) {
    await ctx.loader.resolve('llm-qg').fiber!.dispose()
    expect(ctx.llm.listProviders()).toEqual([])
  }
})
