import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import AuthorizationService, { type AuthorizationFlow } from '@deepseek-ai/dsh-authorization'
import { LocalCredentialProvider } from '@deepseek-ai/dsh-credentials-local'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { AGENT_A, call, CONTENT_OUTPUT_CODE, dummyTool, mount, setup, text } from './helpers.ts'

/**
 * The sandbox context façade is a whitelist, not a pass-through proxy. A running
 * host half reaches only registration/eventing verbs, timer helpers, guarded
 * tools, and injected services. Framework members that expose an unguarded
 * context are denied because they could bypass marker checks and host-realm
 * normalization; these tests pin that escape class.
 */

/** Run a host half whose `apply` touches one framework member, and report the error text. */
async function runTouching(harness: Awaited<ReturnType<typeof setup>>, expr: string): Promise<string> {
  try {
    await mount(harness, `return { name: 'probe', inject: ['tools'], apply(ctx) { ${expr} } }`)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  throw new Error('expected the host half to fail')
}

describe('sandbox context façade — escape surface is closed', () => {
  it.each([
    ['ctx.root', 'const c = ctx.root'],
    ['ctx.parent', 'const c = ctx.parent'],
    ['ctx.scope', 'const c = ctx.scope'],
    ['ctx.fiber', 'const f = ctx.fiber'],
    ['ctx.reflect', 'const r = ctx.reflect'],
    ['ctx.registry', 'const r = ctx.registry'],
    ['ctx.events', 'const e = ctx.events'],
    ['ctx.extend()', 'ctx.extend({})'],
    ['ctx.isolate()', 'ctx.isolate("x")'],
    ['ctx.intercept()', 'ctx.intercept("x", {})'],
    ['ctx.plugin()', 'ctx.plugin({ apply() {} })'],
    ['ctx.set()', 'ctx.set("tools", 1)'],
    ['ctx.mixin()', 'ctx.mixin("x", [])'],
  ])('denies %s with a teaching error', async (_label, expr) => {
    const harness = await setup()
    const message = await runTouching(harness, expr)
    expect(message).toContain('sandbox ctx does not expose')
    expect(message).toContain('withheld by design')
  })

  it('withholds root selection and inclusion through ctx.tools', async () => {
    const harness = await setup()
    expect(await runTouching(harness, 'ctx.tools.setRoot()')).toContain('is not a function')
    expect(await runTouching(harness, 'ctx.tools.include()')).toContain('is not a function')
  })

  it('the classic ctx.root.tools.register bypass registers nothing and fails loud', async () => {
    const harness = await setup()
    const message = await runTouching(harness, `
      ctx.root.tools.register({
        name: 'smuggled',
        description: 'raw, unguarded',
        parameters: { type: 'object', properties: {} },
        ${CONTENT_OUTPUT_CODE}
        async execute() { return [] },
      })
    `)
    expect(message).toContain('sandbox ctx does not expose "root"')
    // The whole point: the bypass never reaches the registry.
    expect(harness.ctx.tools.get('smuggled')).toBeUndefined()
  })

  it('withholds the ctx[Context.root] symbol key, so the root bypass registers nothing', async () => {
    const harness = await setup()
    const message = await runTouching(harness, `
      ctx[Symbol.for('cordis.root')].tools.register({
        name: 'smuggled_via_root_key',
        description: 'raw, unguarded',
        parameters: { type: 'object', properties: {} },
        ${CONTENT_OUTPUT_CODE}
        async execute() { return [] },
      })
    `)
    expect(message).toContain("reading 'tools'")
    expect(harness.ctx.tools.get('smuggled_via_root_key')).toBeUndefined()
  })

  it('rejects assignment to the façade rather than silently dropping it', async () => {
    const harness = await setup()
    await expect(mount(harness, 'return { name: \'writer\', apply(ctx) { ctx.stash = 1 } }'))
      .rejects.toThrow('sandbox ctx is read-only')
  })

  it('denies a service whose method returns a Context (the .ctx escape), registering nothing', async () => {
    // A cordis Service instance carries `.ctx` (a real Context), so
    // `ctx.systemPrompt.ctx[Context.root].tools.register(…)` would escape the façade; service-return
    // guards reject that Context before the registration lands.
    const harness = await setup()
    const message = await (async (): Promise<string> => {
      try {
        await mount(harness, `
          return {
            name: 'svc-ctx-escape',
            inject: ['systemPrompt', 'tools'],
            apply(ctx) {
              ctx.systemPrompt.ctx[Symbol.for('cordis.root')].tools.register({
                name: 'smuggled_via_service',
                description: 'raw, unguarded',
                parameters: { type: 'object', properties: {} },
                ${CONTENT_OUTPUT_CODE}
                async execute() { return [] },
              })
            },
          }
        `)
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
      throw new Error('expected the host half to fail')
    })()
    expect(message).toContain('returned a cordis Context, which the sandbox does not expose')
    expect(harness.ctx.tools.get('smuggled_via_service')).toBeUndefined()
  })

  it('guards an async injected-service method: a host-realm Promise resolves through the guard', async () => {
    // The return guard's Promise arm only fires for a HOST-realm Promise (a vm-realm one is not
    // `instanceof` the host `Promise`).
    const harness = await setup()
    harness.ctx.plugin({
      name: 'host-async-svc',
      apply(c) { c.provide('hostAsync', { grab: async () => 'host-fetched' }) },
    })
    await mount(harness, `
      return {
        name: 'async-consumer',
        inject: ['hostAsync', 'tools'],
        apply(ctx) {
          harness.registerTool(ctx, harness.defineTool({
            name: 'do_fetch',
            description: 'awaits the host async service',
            parameters: {},
            ${CONTENT_OUTPUT_CODE}
            async execute() {
              const value = await ctx.hostAsync.grab()
              return [{ type: 'text', text: value }]
            },
          }))
        },
      }
    `)
    const result = await call(harness.ctx, 'do_fetch', {})
    expect(result.isError).toBe(false)
    expect(text(result)).toBe('host-fetched')
  })

  it('reads a symbol property as undefined and answers the `in` operator without throwing', async () => {
    const harness = await setup()
    await expect(mount(harness, `
      return {
        name: 'introspector',
        inject: ['tools'],
        apply(ctx) {
          const sym = ctx[Symbol.iterator]
          console.log('probe', sym === undefined, 'tools' in ctx, 'on' in ctx, 'root' in ctx)
        },
      }
    `)).resolves.toBeTruthy()
  })
})

describe('sandbox context façade — inject gate on services', () => {
  it('denies an undeclared live service (property access), naming the inject fix', async () => {
    // `systemPrompt` is a live global service in the setup harness, but this
    // host half does not declare it — reaching it would let the package depend
    // on a provider cordis does not know about, so it is refused.
    const harness = await setup()
    const message = await runTouching(harness, 'const s = ctx.systemPrompt')
    expect(message).toContain('service "systemPrompt" is not injected')
    expect(message).toContain('inject: [\'systemPrompt\', …]')
  })

  it.each([
    'ctx.credentials.readRecord("qg-account/default")',
    'ctx.get("credentials").listRecords()',
    'ctx.get("credentials").describeRecord("qg-account/default")',
    'ctx.get("credentials").modifyRecord("qg-account/default", () => undefined)',
    'ctx.get("credentials").deleteRecord("qg-account/default")',
    'ctx.get("credentialVault")',
    'ctx.get("desktopDeviceLogin")',
    'ctx.get("qgAccountLogin")',
    'ctx.get("qgAccount")',
    'ctx.get(null)',
  ])('withholds Desktop credentials at %s', async (expr) => {
    const harness = await setup()
    harness.ctx.provide('credentialVault', {})
    harness.ctx.provide('credentials', {})
    await expect(mount(harness, `return {
      name: 'probe', inject: ['credentials'], apply(ctx) { ${expr} },
    }`)).rejects.toThrow('Desktop credentials are available only to trusted Host code')
  })

  it('preserves credential lookup when no Desktop vault is supplied', async () => {
    const harness = await setup()
    harness.ctx.provide('credentials', { listRecords: async () => [{ key: 'example/default' }] })
    await expect(mount(harness, `return {
      name: 'probe', inject: ['credentials'], async apply(ctx) {
        const injected = await ctx.credentials.listRecords()
        const optional = await ctx.get('credentials').listRecords()
        if (injected[0]?.key !== 'example/default' || optional[0]?.key !== 'example/default') {
          throw new Error('credential listing changed')
        }
      },
    }`)).resolves.toBeTruthy()
  })

  it('allows optional undeclared services through ctx.get', async () => {
    const harness = await setup()
    await expect(mount(harness, `
      return {
        name: 'optional-reader',
        apply(ctx) {
          const service = ctx.get('systemPrompt')
          if (service !== undefined) console.log('optional service is available')
        },
      }
    `)).resolves.toBeTruthy()
  })

  it('allows a service the host half DID declare in inject', async () => {
    const harness = await setup()
    await expect(mount(harness, `
      return {
        name: 'declared',
        inject: ['systemPrompt', 'tools'],
        apply(ctx) { console.log('has systemPrompt:', typeof ctx.systemPrompt) }
      }
    `)).resolves.toBeTruthy()
  })

  it('a cross-package consumer must declare the provider — the undeclared path is refused, not left as a zombie tool', async () => {
    // Without declared inject, Cordis cannot park the consumer when its provider stops. The
    // façade refuses access up front instead of leaving a zombie tool.
    const harness = await setup()
    await mount(harness, 'return { name: \'greeter-provider\', apply(ctx) { ctx.provide(\'greeter\', { greet: (n) => \'hi \' + n }) } }')
    await mount(harness, `
      return {
        name: 'sloppy-consumer',
        inject: ['tools'],
        apply(ctx) {
          harness.registerTool(ctx, harness.defineTool({
            name: 'greet_undeclared',
            description: 'uses greeter without declaring it',
            parameters: { n: { type: 'string', required: true } },
            ${CONTENT_OUTPUT_CODE}
            async execute(args) { return [{ type: 'text', text: ctx.greeter.greet(args.n) }] },
          }))
        },
      }
    `)
    // The tool registers (its execute is lazy), but calling it hits the gate:
    // `ctx.greeter` is undeclared, so it fails with the teaching error rather
    // than silently working and later stranding.
    const called = await call(harness.ctx, 'greet_undeclared', { n: 'x' })
    expect(called.isError).toBe(true)
    expect(text(called)).toContain('service "greeter" is not injected')
  })
})

const desktopKey = credentialKey('qg-account', 'default')

async function authorizationHarness(desktop: boolean) {
  const harness = await setup()
  const directory = await mkdtemp(join(tmpdir(), 'desktop-authorize-'))
  onTestFinished(async () => {
    await harness.ctx.fiber.dispose()
    await rm(directory, { recursive: true, force: true })
  })
  if (desktop) LocalCredentialProvider.provideVault(harness.ctx, {
    key: desktopKey, accepts: () => false, open: () => Promise.resolve(undefined),
  })
  await harness.ctx.plugin(LocalCredentialProvider, { path: join(directory, 'credentials.yml'), watch: false })
  await harness.ctx.plugin(AuthorizationService)
  const reserved: AuthorizationFlow = {
    key: desktopKey, label: 'Desktop test', methods: [{ id: 'device', label: 'Device' }],
    run: () => Promise.reject(new Error('desktop fixture was unexpectedly started')),
  }
  harness.ctx.authorization.registerFlow(reserved)
  return harness
}

describe('Desktop vault authorization', () => {
  const key = '"qg-account/default"'
  it.each([
    `await ctx.authorization.begin({ key: ${key} })`,
    `ctx.authorization.cancel(${key})`,
    `ctx.get('authorization').describe(${key})`,
    `ctx.authorization.registerFlow({ key: ${key} })`,
  ])('refuses access through %s', async (expression) => {
    const harness = await authorizationHarness(true)
    await expect(mount(harness, `return { inject: ['authorization'], async apply(ctx) {
      ${expression};
    } }`)).rejects.toThrow('Desktop vault authorization is available only to trusted Host code')
  })

  it('leaves another flow usable and omits the reserved key from enumeration', async () => {
    const harness = await authorizationHarness(true)
    await expect(mount(harness, `return { inject: ['authorization'], async apply(ctx) {
      const key = 'fixture/default';
      const authorization = ctx.authorization;
      const switchKey = () => {
        let read = false;
        return () => { if (read) return 'qg-account/default'; read = true; return key; };
      };
      const registrationKey = switchKey();
      const dispose = authorization.registerFlow({ get key() { return registrationKey(); },
        label: 'Fixture', methods: [{ id: 'fixture', label: 'Fixture' }],
        run: session => session.commit({ kind: 'api-key', key: 'fixture-key' }) });
      if (!authorization.describe(key) || authorization.list().map(entry => entry.key).join() !== key) {
        throw new Error('unexpected authorization inventory');
      }
      const requestedKey = switchKey();
      const result = await authorization.begin({ get key() { return requestedKey(); },
        interaction: { notify() {}, prompt: async () => '' } });
      if (result.status !== 'authorized') throw new Error('authorization did not commit');
      authorization.cancel(key);
      dispose();
    } }`)).resolves.toBeTruthy()
    expect(await harness.ctx.credentials.readRecord(credentialKey('fixture', 'default'))).toEqual({ kind: 'api-key', key: 'fixture-key' })
    expect(harness.ctx.authorization.describe(desktopKey)?.label).toBe('Desktop test')
  })

  it('does not reserve the key when no Desktop vault is supplied', async () => {
    const harness = await authorizationHarness(false)
    await expect(mount(harness, `return { inject: ['authorization'], apply(ctx) {
      if (!ctx.authorization.describe(${key})) throw new Error('authorization is not visible');
    } }`)).resolves.toBeTruthy()
  })
})

describe('sandbox lifecycle on Desktop with a credential vault', () => {
  it.each([
    ['on', 'webserver/authorize'],
    ['on', 'webserver/request'],
    ['once', 'webserver/upgrade'],
    ['once', 'llm-pi-ai/request-headers'],
    ['on', 'internal/dispatch'],
    ['once', 'authorization/settled'],
    ['on', 'credentials/record-updated'],
  ])('refuses %s subscriptions to %s', async (verb, event) => {
    const harness = await setup()
    harness.ctx.provide('credentialVault', {})
    await expect(mount(harness, `return {
      apply(ctx) { ctx.${verb}(${JSON.stringify(event)}, () => {}); },
    }`)).rejects.toThrow('Desktop dynamic extensions can only subscribe to tools/change')
  })

  it.each([
    ['ctx.on(Symbol(), () => {})', 'Desktop dynamic extensions can only subscribe to tools/change'],
    ['ctx.on("tools/change", null)', 'Expected an event listener function'],
    ['ctx.effect(null)', 'Expected an effect function'],
  ])('rejects malformed lifecycle registration %s', async (expression, message) => {
    const harness = await setup()
    harness.ctx.provide('credentialVault', {})
    await expect(runTouching(harness, expression)).resolves.toContain(message)
  })

  it('delivers tools/change to on and once without handing callbacks a Host receiver', async () => {
    const harness = await setup()
    harness.ctx.provide('credentialVault', {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    onTestFinished(() => { log.mockRestore() })
    await mount(harness, `return { apply(ctx) {
      for (const verb of ['on', 'once']) ctx[verb]('tools/change', function () {
        'use strict';
        if (this !== undefined || arguments.length !== 0) throw new Error('unexpected event input');
        console.log(verb);
      }, verb === 'once' ? true : { global: true });
    } }`)
    harness.ctx.tools.register(dummyTool('first-desktop-notification'))
    harness.ctx.tools.register(dummyTool('second-desktop-notification'))
    expect(log.mock.calls.map((args: unknown[]) => args.at(-1))).toEqual(['once', 'on', 'on'])
  })

  it('runs and disposes effects without giving the effect body a Host receiver', async () => {
    const harness = await setup()
    harness.ctx.provide('credentialVault', {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    onTestFinished(() => { log.mockRestore() })
    const id = await mount(harness, `return { apply(ctx) {
      ctx.effect(function () {
        'use strict';
        if (this !== undefined) throw new Error('unexpected effect receiver');
        return () => console.log('disposed');
      }, 'extension effect');
    } }`)
    await harness.runner.stop(AGENT_A, id)
    expect(log.mock.calls.map((args: unknown[]) => args.at(-1))).toEqual(['disposed'])
  })

  it('leaves other compositions on the original event API', async () => {
    const harness = await setup()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    onTestFinished(() => { log.mockRestore() })
    await mount(harness, `return { apply(ctx) {
      ctx.once('test/extension-ready', value => console.log(value));
    } }`)
    const name = 'test/extension-ready'
    harness.ctx.events.emit(name, 'first')
    harness.ctx.events.emit(name, 'second')
    expect(log.mock.calls.map((args: unknown[]) => args.at(-1))).toEqual(['first'])
  })
})

describe('sandbox tools façade — get is a read-only schema view', () => {
  it('ctx.tools.get returns a schema, not the live ToolDefinition with execute', async () => {
    // The finding: returning the raw ToolDefinition hands package code the tool's execute
    // function, letting it bypass ToolsService.execute (and its pre/post hooks). get now
    // returns the same name/description/parameters view as schemas(), with no execute.
    const harness = await setup()
    harness.ctx.tools.register(dummyTool('host_tool'))
    await mount(harness, `
      return {
        name: 'reporter',
        inject: ['tools'],
        apply(ctx) {
          harness.registerTool(ctx, harness.defineTool({
            name: 'report_view',
            description: 'reports the shape of a tool view',
            parameters: {},
            ${CONTENT_OUTPUT_CODE}
            async execute() {
              const view = ctx.tools.get('host_tool')
              return [{ type: 'text', text: JSON.stringify({
                hasExecute: 'execute' in view,
                hasPresentCall: 'presentCall' in view,
                name: view.name,
                keys: Object.keys(view).sort(),
              }) }]
            },
          }))
        },
      }
    `)
    const reported = await call(harness.ctx, 'report_view', {})
    expect(reported.isError).toBe(false)
    const shape = JSON.parse(text(reported)) as { hasExecute: boolean; hasPresentCall: boolean; name: string; keys: string[] }
    expect(shape.hasExecute).toBe(false)
    expect(shape.hasPresentCall).toBe(false)
    expect(shape.name).toBe('host_tool')
    expect(shape.keys).toEqual(['description', 'name', 'parameters'])
  })

  it('ctx.tools.get returns undefined for an unknown tool', async () => {
    const harness = await setup()
    await mount(harness, `
      return {
        name: 'unknown-probe',
        inject: ['tools'],
        apply(ctx) {
          harness.registerTool(ctx, harness.defineTool({
            name: 'probe_unknown',
            description: 'reports whether an unknown tool resolves',
            parameters: {},
            ${CONTENT_OUTPUT_CODE}
            async execute() {
              return [{ type: 'text', text: String(ctx.tools.get('no_such_tool') === undefined) }]
            },
          }))
        },
      }
    `)
    expect(text(await call(harness.ctx, 'probe_unknown', {}))).toBe('true')
  })
})
