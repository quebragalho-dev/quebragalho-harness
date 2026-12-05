---
kind: upgrade-guide
description: QG Code uses `~/.qg-code` instead of `~/.dsh` when no data directory is configured.
---

# QG Code data directory

English | [中文](guide.zh.md)

## Change

With no explicit path or `DSH_HOME`, QG Code and its CLI use `~/.qg-code` instead of `~/.dsh`. Existing data in `~/.dsh` stays in place and is not imported automatically. Explicit `DSH_HOME` settings still take precedence.

## Migration

1. Leave `DSH_HOME` unset to keep QG Code and DeepSeek Harness data separate. If a script or shortcut sets `DSH_HOME` to the old directory for QG Code, remove that setting or point it at a separate directory.
2. After using QG Code, confirm its data appears in `~/.qg-code`, or in the separate directory you configured.
