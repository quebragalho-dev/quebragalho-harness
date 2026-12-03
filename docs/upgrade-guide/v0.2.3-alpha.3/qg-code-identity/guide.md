---
kind: upgrade-guide
description: QG Code uses a separate activation protocol and package identity from DeepSeek Harness.
---

# QG Code activation links and package identity

English | [中文](guide.zh.md)

## Change

QG Code uses `qg-code://open` to show its window. It does not handle `dsh://open`. The unsigned installer filenames begin with `qg-code-`. The local unsigned macOS build uses application ID `dev.quebragalho.code`.

## Migration

1. In shortcuts intended to open QG Code, replace `dsh://open` with `qg-code://open`. Keep `dsh://open` in shortcuts for DeepSeek Harness. Open the new shortcut to confirm it shows QG Code.
2. For an unsigned Windows build, set `DSH_DESKTOP_APP_ID=dev.quebragalho.code` in `apps/desktop/.env.windows`. Check that the installer filename begins with `qg-code-`.
