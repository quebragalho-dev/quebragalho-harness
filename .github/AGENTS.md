# AGENTS.md — GitHub Actions

GitHub Actions in this fork use only `ubuntu-latest`, `macos-latest`, and `windows-latest`, except Linux Desktop packaging jobs, which pin `ubuntu-24.04`, and the Desktop macOS x64 release job, which uses native `macos-26-intel`. `ci.yml` runs on push and pull request with keyless typecheck, lint, eight unit-test shards, doc-sync, and build jobs. `expected-filenames.yml` is keyless and manual-free; `docs-pages.yml` is manual-only and deploys the documentation site from an explicit run.

Desktop preview workflows (`macos-package.yml`, `macos-intel-package.yml`, `windows-package.yml`, and `linux-package.yml`) are manual, credential-free, and artifact-only. `desktop-release.yml` is the only Desktop release publisher: it checks out the source commit selected by the `source` job, signs and notarizes macOS packages, builds unsigned Windows and Linux packages, signs Windows/Linux update manifests with the QG Ed25519 key, and publishes the GitHub Release. The macOS Computer Use helper is built inline when the Desktop dependency includes it. Windows release installers are not Authenticode-signed; the Ed25519 update manifest is required.

Repository secrets are passed only to the steps that consume them. Apple certificate and notarization files are temporary runner files; the packaging command owns the temporary signing keychain and cleanup, while workflow cleanup removes the decoded files and `.env.macos`. Never print, persist, or copy private keys or credentials.

The removed upstream workflows and their reactivation conditions are recorded in [QG-CHANGES.md](../QG-CHANGES.md). Do not restore self-hosted runner labels, failover variables, DeepSeek publication paths, or deleted reusable-workflow callers without an approved QG replacement.
