---
kind: upgrade-guide
description: QG Code now uses the user's existing home directory as its automatic default Workspace instead of creating a Documents subfolder.
---

# QG Code default Workspace location

English | [中文](guide.zh.md)

## Change

QG Code now configures `defaultWorkspaceLocation: home` and uses the user's existing home directory as the automatic `default-workspace`. Initialization does not create, modify, or delete anything in that directory. The Workspace registry remains persisted under the QG Code data directory. A `documents` deployment remains available for compositions that explicitly choose it and creates `<Documents>/default-workspace`.

The previous `<Documents>/qg-code/default-workspace` location is not migrated or deleted.

## Migration

1. No configuration change is required for QG Code. Start it and confirm that the default Workspace path is your home directory.
2. Do not remove files from the old `<Documents>/qg-code` or `<Documents>/deepseek-harness` locations automatically. Clean them up separately if desired.
3. If a custom composition needs the Documents behavior, set `defaultWorkspaceLocation: documents` and configure `documentsDirectory` only when the system lookup is unavailable.
