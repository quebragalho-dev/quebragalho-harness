---
kind: upgrade-guide
description: QG Desktop uses `~/.qg-desktop` instead of `~/.dsh` when no data directory is configured.
---

# QG Desktop data directory

English | [中文](guide.zh.md)

## Change

With no explicit path or `DSH_HOME`, QG Desktop and its CLI use `~/.qg-desktop` instead of `~/.dsh`. Existing data in `~/.dsh` stays in place and is not imported automatically. Explicit `DSH_HOME` settings still take precedence.

## Migration

1. Leave `DSH_HOME` unset to keep QG Desktop and DeepSeek Harness data separate. If a script or shortcut sets `DSH_HOME` to the old directory for QG Desktop, remove that setting or point it at a separate directory.
2. After using QG Desktop, confirm its data appears in `~/.qg-desktop`, or in the separate directory you configured.
