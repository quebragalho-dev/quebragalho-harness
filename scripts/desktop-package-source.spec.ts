import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import yaml from 'js-yaml'
import { describe, expect, it } from 'vitest'

type Workflow = {
  readonly jobs: Record<string, { readonly steps: Array<{ readonly name?: string; readonly run?: string }> }>
}

describe('Desktop preview package workflows', () => {
  it.each([
    ['macos', 'macos-package.yml', 'package:desktop:mac:arm64:unsigned'],
    ['macos-intel', 'macos-intel-package.yml', 'package:desktop:mac:x64:unsigned'],
    ['windows', 'windows-package.yml', 'package:desktop:win:x64:unsigned'],
    ['linux', 'linux-package.yml', 'package:desktop:linux:x64'],
  ])('%s resolves a preview version and builds the declared artifact', (_name, filename, command) => {
    const workflow = yaml.load(readFileSync(resolve(import.meta.dirname, '../.github/workflows', filename), 'utf8')) as Workflow
    const preview = workflow.jobs.preview ?? workflow.jobs.package
    expect(preview).toBeDefined()
    const steps = preview!.steps
    expect(steps.find(step => step.name === 'Resolve preview version' || step.name === 'Resolve build version')).toBeDefined()
    expect(steps.some(step => step.run?.includes(command))).toBe(true)
    expect(JSON.stringify(workflow)).not.toContain('secrets.')
    expect(JSON.stringify(workflow)).not.toContain('publish-github-release')
  })
})
