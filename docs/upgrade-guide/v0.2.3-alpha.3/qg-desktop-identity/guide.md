---
kind: upgrade-guide
description: QG Desktop uses a separate activation protocol and package identity from DeepSeek Harness.
---

# QG Desktop activation links and package identity

English | [中文](guide.zh.md)

## Change

QG Desktop uses `qg-desktop://open` to show its window. It does not handle `dsh://open`. The unsigned installer filenames begin with `qg-desktop-`. The local unsigned macOS build uses application ID `dev.quebragalho.desktop`.

## Migration

1. In shortcuts intended to open QG Desktop, replace `dsh://open` with `qg-desktop://open`. Keep `dsh://open` in shortcuts for DeepSeek Harness. Open the new shortcut to confirm it shows QG Desktop.
2. For an unsigned Windows build, set `DSH_DESKTOP_APP_ID=dev.quebragalho.desktop` in `apps/desktop/.env.windows`. Check that the installer filename begins with `qg-desktop-`.
