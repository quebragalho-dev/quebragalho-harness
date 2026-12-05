---
kind: upgrade-guide
description: QG Code checks GitHub Releases instead of the DeepSeek update services.
---

# QG Code updates move to GitHub Releases

English | [中文](guide.zh.md)

## Change

Desktop release builds check `quebragalho-dev/quebragalho-harness` for newer releases instead of using the DeepSeek feed. Stable no longer accepts prereleases. There is no mandatory policy, policy login, or workspace block.

## Migration

1. Install a QG Code release DMG or EXE manually to switch an existing installation to the new updater. A preview has no updater; install a release build to enable update checks.
2. Remove `DSH_DESKTOP_MANDATORY_UPDATE_*` from packaging configuration. Those fields no longer enable an update service.
3. For a GitHub release, use the packaged version as the tag (optionally prefixed with `v`). Attach the target's `<target>-<channel>.yml` and the matching versioned update package. Mark nightly releases as prereleases. Windows and Linux also require a [signed manifest](../../../../apps/desktop/packaging/README.md#signed-update-manifests) for each installer. Check the package with the [loopback qualification](../../../../apps/desktop/tests/updates/electron-updater/README.md) before publication.
