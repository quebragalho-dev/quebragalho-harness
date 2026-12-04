---
kind: upgrade-guide
description: QG Code creates its automatic default Workspace under `Documents/qg-code` instead of `Documents/deepseek-harness`.
---

# QG Code default Workspace directory

English | [中文](guide.zh.md)

## Change

QG Code now creates its automatic `default-workspace` under `<Documents>/qg-code`. The parent directory name is the validated `defaultWorkspaceParentDirectory` setting, which defaults to `qg-code`. Existing folders are not migrated or deleted.

## Migration

1. No configuration change is required for QG Code. Start it and confirm that a new installation creates `<Documents>/qg-code/default-workspace`.
2. If a profile explicitly configures `defaultWorkspaceParentDirectory`, keep the value to use a different single directory name, or remove it to use `qg-code`.
3. Leave any existing `<Documents>/deepseek-harness` directory in place until you clean it up separately. QG Code does not read or migrate it.
