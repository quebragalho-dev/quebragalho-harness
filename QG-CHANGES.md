# QG Code changes

## Automações do GitHub

The fork keeps only hosted-runner CI, manual Desktop previews/releases, expected-filename checks, and manual documentation deployment. The following upstream automations are disabled because they depend on DeepSeek infrastructure, self-hosted machines, credentials, product publication systems, or services not shipped by QG Code:

- `ci-master.yml`, `ci-windows.yml`, `ci-python.yml`: removed split platform and SDK pipelines; the hosted `ci.yml` now owns the minimum push/PR checks. Re-enable only after replacing every runner and dependency with `ubuntu-latest`, `windows-latest`, or `macos-latest` and restoring an explicit QG-owned verdict.
- `e2e.yml`, `pi-ai-provider-e2e.yml`: removed real-provider and DeepSeek API checks. Re-enable only with a QG-owned provider and repository-specific credentials policy.
- `build-preview-cloudflare.yml`: removed Cloudflare preview publication. Re-enable only after adding QG-owned Cloudflare credentials and a maintained preview destination.
- `build-exe-for-python-sdk.yml`, `python-release.yml`: removed Python executable and Python package publication. Re-enable only when QG Code ships and tests those artifacts.
- `build-exe-for-ssh-helper.yml`, `publish-ssh-helper.yml`: removed SSH-helper packaging/publication. Re-enable only with a QG-owned helper release destination and hosted-runner tests.
- `node-addon-system.yml`, `node-addon-system-release.yml`: removed native-addon standalone CI and release lanes. Re-enable only when native addon distribution is part of the QG release contract.
- `sandbox.yml`: removed the upstream sandbox matrix and privileged runner assumptions. Re-enable only with a hosted-runner-compatible sandbox test plan.
- `desktop-publish.yml`, `desktop-rollout.yml`: removed self-hosted storage/rollout publication. Re-enable only when a QG-owned publication service is selected; Desktop publication is now the GitHub Release publisher in `desktop-release.yml`.
- `release.yml`, `release-vendor.yml`, `release-publish.yml`, `release-vendor-publish.yml`: removed DeepSeek package/vendor release orchestration. Re-enable only with QG package registries and approval policy.
- `issue-lifecycle.yml`, `issue-policy.yml`, `stale-pull-requests.yml`: removed repository-maintenance bots. Re-enable only after QG repository policy and permissions are defined.
- `pr-check-after-approve.yml`, `pr-check-on-base-branch.yml`, `pr-check-on-head-branch.yml`: removed branch-policy checks tied to the upstream review process. Re-enable only with QG branch protection and hosted-runner checks.
- `weighted-approval.yml`, `weighted-approval-machine.yml`, `weighted-approval-review-event.yml`: removed upstream weighted-approval automation. Re-enable only with an approved QG replacement.
- `cua-helper-package-macos.yml`, `cua-helper-package-windows.yml`: removed standalone helper workflows. Desktop depends on the helper when the CUA bundle is present, so `desktop-release.yml` builds and stages the macOS helper with the same signing/notarization identity instead of consuming a separately published artifact.

`expected-filenames.yml` remains manual-free and keyless on `ubuntu-latest`. `docs-pages.yml` remains manual-only and now builds on `ubuntu-latest`. The package preview workflows are manual, artifact-only, and credential-free; `desktop-release.yml` is the only release publisher.
