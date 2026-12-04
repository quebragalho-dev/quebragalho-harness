import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
type Workflow = {
  readonly on: Record<string, unknown>
  readonly jobs: Record<string, {
    readonly ['runs-on']?: unknown
    readonly permissions?: unknown
    readonly env?: Record<string, unknown>
    readonly steps?: Array<{ readonly uses?: string; readonly with?: Record<string, unknown> }>
    readonly [key: string]: unknown
  }>
}

const load = (name: string): Workflow => yaml.load(readFileSync(resolve(root, '.github/workflows', name), 'utf8')) as Workflow

describe('QG GitHub workflows', () => {
  it('keeps the minimum CI on hosted Linux runners for push and pull requests', () => {
    const workflow = load('ci.yml')
    expect(workflow.on).toEqual({ push: null, pull_request: null })
    expect(Object.keys(workflow.jobs)).toEqual(['typecheck', 'lint', 'test', 'doc-sync', 'build'])
    for (const job of Object.values(workflow.jobs) as Array<Record<string, unknown>>) expect(job['runs-on']).toBe('ubuntu-latest')
  })

  it('keeps previews manual, artifact-only, and credential-free', () => {
    for (const name of ['macos-package.yml', 'macos-intel-package.yml', 'windows-package.yml', 'linux-package.yml']) {
      const workflow = load(name)
      expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
      expect(JSON.stringify(workflow)).not.toContain('secrets.')
      expect(JSON.stringify(workflow)).not.toContain('publish-github-release')
    }
  })

  it('publishes only from the manual hosted release workflow', () => {
    const workflow = load('desktop-release.yml')
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
    expect(workflow.jobs.publish?.permissions).toEqual({ contents: 'write' })
    expect(workflow.jobs['mac-arm64']?.['runs-on']).toBe('macos-latest')
    expect(workflow.jobs['mac-x64']?.['runs-on']).toBe('macos-latest')
    expect(workflow.jobs.windows?.['runs-on']).toBe('windows-latest')
    expect(workflow.jobs.linux?.['runs-on']).toBe('ubuntu-latest')
    for (const name of ['mac-arm64', 'mac-x64', 'windows', 'linux', 'publish']) {
      const checkout = workflow.jobs[name]?.steps?.find(step => step.uses?.includes('actions/checkout@'))
      expect(checkout?.with?.ref, `${name} must use the verified source commit`).toBe('${{ needs.source.outputs.commit }}')
    }
    expect(JSON.stringify(workflow.jobs.windows)).toContain('--ed25519-release')
    expect(JSON.stringify(workflow.jobs.publish)).toContain('QG_CODE_UPDATE_ED25519_PRIVATE_KEY')
    expect(workflow.jobs.publish?.env).not.toHaveProperty('QG_CODE_UPDATE_ED25519_PRIVATE_KEY')
    expect(JSON.stringify(workflow.jobs['mac-arm64'])).toContain('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64')
    expect(workflow.jobs['mac-arm64']?.env).not.toHaveProperty('QG_MACOS_DEVELOPER_ID_CERTIFICATE_BASE64')
    expect(JSON.stringify(workflow.jobs['mac-arm64'])).toContain('scripts/cua-helper/stage.ts')
  })
})
