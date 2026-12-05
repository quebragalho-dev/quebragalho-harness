/** Validate the assembled application, including native Office conversion outside ASAR. */
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { desktopArtifactPrefix, desktopProductName } from '@deepseek-ai/dsh-desktop-publisher/desktop-product-names.mjs'
import { desktopArtifactOutput, macOSApplicationPath, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { readDesktopRuntime, verifyDesktopRuntime } from '../src/runtime-tree.ts'
import { verifyWindowsCode } from './windows-runtime-signature.mjs'
import { smokePreparedRuntime } from './smoke-prepared-runtime.ts'
import { resolveDesktopPackageTarget } from './package-target.ts'

const paths = resolveDesktopTargetBuildPaths()
const { values } = parseArgs({ options: {
  unsigned: { type: 'boolean', default: false }, 'skip-notarization': { type: 'boolean', default: false },
  preview: { type: 'boolean', default: false }, 'ed25519-release': { type: 'boolean', default: false },
}, allowPositionals: false })
const target = resolveDesktopBuildTarget()
const windows = target === 'win-x64'
const linux = target === 'linux-x64'
const artifacts = desktopArtifactOutput(paths, { unsigned: values.unsigned, skipNotarization: values['skip-notarization'], preview: values.preview }).directory
const application = windows ? join(artifacts, 'win-unpacked') : linux ? join(artifacts, 'linux-unpacked')
  : join(macOSApplicationPath(artifacts, target === 'mac-arm64' ? 'arm64' : 'x64'), 'Contents')
const resources = join(application, windows || linux ? 'resources' : 'Resources')
const executable = windows ? join(application, `${desktopProductName}.exe`) : linux ? join(application, desktopArtifactPrefix)
  : join(application, 'MacOS', desktopProductName)
const descriptor = await verifyDesktopRuntime(paths.dsh, readDesktopRuntime(paths.dsh).release.version,
  resolveDesktopPackageTarget(target))
if (windows && !values.unsigned && !values['ed25519-release']) await verifyWindowsCode(application)
await smokePreparedRuntime(join(resources, 'app.asar', 'dsh'), executable, join(resources, 'runtime'), descriptor)
