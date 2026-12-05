---
kind: upgrade-guide
description: QG Code uses a separate activation protocol, package identity, and Electron user-data directory from DeepSeek Harness.
---

# QG Code activation links and package identity

English | [中文](guide.zh.md)

## Change

QG Code uses `qg-code://open` to show its window. It does not handle `dsh://open`. The installer and versioned update artifact filenames begin with `qg-code-`. Local unsigned and signed preview macOS builds use application ID `dev.quebragalho.code`.

QG Code stores Electron user data in `~/Library/Application Support/QG Code` on macOS and `%APPDATA%\QG Code` on Windows. It no longer reads the old package-named directory shared with DeepSeek Harness Desktop or migrates data from it automatically.

## Migration

1. In shortcuts intended to open QG Code, replace `dsh://open` with `qg-code://open`. Keep `dsh://open` in shortcuts for DeepSeek Harness. Open the new shortcut to confirm it shows QG Code.
2. For an unsigned Windows build, set `DSH_DESKTOP_APP_ID=dev.quebragalho.code` in `apps/desktop/.env.windows`. Check that the installer filename begins with `qg-code-`.
3. Open QG Code to create its own Electron user-data directory. Reapply any local desktop preferences you need in QG Code and reopen it to confirm they persist. Leave the old directory in place for DeepSeek Harness Desktop.
4. Change packaging and distribution scripts that use versioned `deepseek-harness-*` filenames to look for `qg-code-*`. Rebuild any unpublished artifacts with the new packaging command instead of renaming them, so update metadata and filenames agree.
5. If a Windows support script collects uninstall reports by filename, change its pattern to `%TEMP%\QG-Code-uninstall-*.txt`. The uninstall dialog suggests `QG-Code-uninstall-report.txt` when saving a copy.
