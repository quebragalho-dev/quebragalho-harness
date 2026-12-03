# 卸载 QG Desktop

[English](desktop-uninstall-cleanup.md) | 中文

本指南介绍如何在 macOS 或 Windows 上卸载 QG Desktop。清理本地数据是可选操作。

## 1. 卸载应用

先结束使用桌面端内置 CLI（命令行界面）的命令。如果曾通过 Desktop 安装 `dsh` 命令，请先在应用菜单中选择 **管理 dsh 命令… → 移除**。此操作移除桌面端的命令注册，不卸载独立安装的 CLI 程序。

如果你也在 Windows 上使用 DeepSeek Harness 桌面端，请先备份下文列出的按包名命名的目录，再卸载 QG Desktop。Windows 卸载程序可能会删除这些共用目录。

退出 QG Desktop，然后按所在平台的方式卸载：

- **macOS：** 在 Finder 的“应用程序”中删除应用。
- **Windows：** 在 Windows 11 的“设置 → 应用 → 已安装的应用”，或“控制面板 → 程序 → 程序和功能”中卸载。

## 2. 清理本地数据

此步骤为可选操作。如果需要清理本地数据，请选择下方对应平台的脚本，在 macOS 的终端或 Windows 的 PowerShell 中粘贴运行。

脚本会永久删除 QG Desktop 的默认主目录 `~/.qg-desktop` 和脚本中列出的 QG Desktop 路径。默认主目录包含会话、凭据、设置、插件、缓存和与 CLI 共用的状态。脚本不读取 `DSH_HOME`，也不会删除隔离的开发和测试数据。`~/.dsh` 属于 DeepSeek Harness，本指南不会触碰它。

QG Desktop 与 DeepSeek Harness 桌面端仍使用相同的 npm 包名和更新缓存名称。脚本会保留下列目录，因为它们可能包含任一应用的数据。只有确认其中没有需要保留的数据时，才可单独删除这些目录。

| 平台 | 按包名命名的目录 |
| --- | --- |
| macOS | `~/Library/Application Support/@deepseek-ai/dsh-desktop` 和 `~/Library/Caches/@deepseek-aidsh-desktop-updater` |
| Windows | `%APPDATA%\@deepseek-ai\dsh-desktop` 和 `%LOCALAPPDATA%\@deepseek-aidsh-desktop-updater` |

::: code-group

```sh [macOS]
sh -c '
rm -rf -- \
  "$HOME/.qg-desktop" \
  "$HOME/Library/Logs/QG Desktop" \
  "$HOME/Library/Preferences/dev.quebragalho.desktop.plist" \
  "$HOME/Library/Preferences/ByHost"/dev.quebragalho.desktop.ShipIt.*.plist \
  "$HOME/Library/Caches/dev.quebragalho.desktop" \
  "$HOME/Library/Caches/dev.quebragalho.desktop.ShipIt" \
  "$HOME/Library/HTTPStorages/dev.quebragalho.desktop" \
  "$(getconf DARWIN_USER_CACHE_DIR)/dev.quebragalho.desktop" \
  "$(getconf DARWIN_USER_CACHE_DIR)/dev.quebragalho.desktop.helper"
'
```

```powershell [Windows]
$ErrorActionPreference = 'Stop'
@(
    (Join-Path $env:USERPROFILE '.qg-desktop'),
    (Join-Path $env:APPDATA 'QG Desktop')
) | ForEach-Object {
    if (Test-Path -LiteralPath $_) {
        Remove-Item -LiteralPath $_ -Recurse -Force
    }
}
```

:::

## 3. 验证清理结果

如果运行了清理脚本，请在重新安装前确认脚本中列出的路径已不存在。如果脚本报错，请解决错误后重跑脚本，再次检查所有列出的路径。Windows 脚本会在首次报错时停止，后续路径可能仍未清理。
