# Uninstall QG Code

English | [中文](desktop-uninstall-cleanup.zh.md)

Use this guide to uninstall QG Code on macOS or Windows. Local data cleanup is optional.

## 1. Uninstall the app

Finish any commands using Desktop's bundled CLI. If you installed the `dsh` command through Desktop, first select **Manage dsh Command… → Remove** in the application menu. This removes Desktop's command registration without uninstalling independent CLI programs.

If you also use DeepSeek Harness Desktop on Windows, back up the package-named directories listed below before uninstalling QG Code. The Windows uninstaller can remove those shared directories.

Quit QG Code, then uninstall it using your platform's procedure:

- **macOS:** Delete the app from Applications in Finder.
- **Windows:** Uninstall it through Settings → Apps → Installed apps on Windows 11, or Control Panel → Programs → Programs and Features.

## 2. Clean up local data

This step is optional. If you want to clean up local data, select the script for your platform below, then paste and run it in Terminal on macOS or PowerShell on Windows.

The scripts permanently delete `~/.qg-code`, the default QG Code home, and the QG Code paths listed in them. The default home contains sessions, credentials, settings, plugins, caches, and shared CLI state. The scripts do not follow `DSH_HOME` or remove isolated development and test data. The `~/.dsh` directory belongs to DeepSeek Harness; this guide leaves it untouched.

QG Code still uses the same npm package name and updater cache name as DeepSeek Harness Desktop. The scripts leave the following directories alone because they may contain data from either app. Remove them separately only if you have confirmed they contain no data you want to keep.

| Platform | Package-named directories |
| --- | --- |
| macOS | `~/Library/Application Support/@deepseek-ai/dsh-desktop` and `~/Library/Caches/@deepseek-aidsh-desktop-updater` |
| Windows | `%APPDATA%\@deepseek-ai\dsh-desktop` and `%LOCALAPPDATA%\@deepseek-aidsh-desktop-updater` |

::: code-group

```sh [macOS]
sh -c '
rm -rf -- \
  "$HOME/.qg-code" \
  "$HOME/Library/Logs/QG Code" \
  "$HOME/Library/Preferences/dev.quebragalho.code.plist" \
  "$HOME/Library/Preferences/ByHost"/dev.quebragalho.code.ShipIt.*.plist \
  "$HOME/Library/Caches/dev.quebragalho.code" \
  "$HOME/Library/Caches/dev.quebragalho.code.ShipIt" \
  "$HOME/Library/HTTPStorages/dev.quebragalho.code" \
  "$(getconf DARWIN_USER_CACHE_DIR)/dev.quebragalho.code" \
  "$(getconf DARWIN_USER_CACHE_DIR)/dev.quebragalho.code.helper"
'
```

```powershell [Windows]
$ErrorActionPreference = 'Stop'
@(
    (Join-Path $env:USERPROFILE '.qg-code'),
    (Join-Path $env:APPDATA 'QG Code')
) | ForEach-Object {
    if (Test-Path -LiteralPath $_) {
        Remove-Item -LiteralPath $_ -Recurse -Force
    }
}
```

:::

## 3. Verify cleanup

If you ran a cleanup script, confirm before reinstalling that the paths listed in it no longer exist. If the script reports an error, resolve it, rerun the script, and check all listed paths again. The Windows script stops at the first error, so later paths may remain.
