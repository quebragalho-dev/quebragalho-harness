---
kind: upgrade-guide
description: QG Code 的激活协议、应用包标识和 Electron 用户数据目录与 DeepSeek Harness 分开。
---

# QG Code 的激活链接和应用包标识

[English](guide.md) | 中文

## 变更

QG Code 使用 `qg-code://open` 显示窗口，不处理 `dsh://open`。安装包及带版本号的更新产物文件名以 `qg-code-` 开头。本地未签名和签名预览 macOS 构建使用应用 ID `dev.quebragalho.code`。

QG Code 将 Electron 用户数据保存在 macOS 的 `~/Library/Application Support/QG Code` 和 Windows 的 `%APPDATA%\QG Code`。QG Code 不再读取原先与 DeepSeek Harness 桌面端共用的按包名命名的目录，也不会自动迁移其中的数据。

## 迁移

1. 在用于打开 QG Code 的快捷方式中，将 `dsh://open` 改为 `qg-code://open`。DeepSeek Harness 的快捷方式仍使用 `dsh://open`。打开新快捷方式，确认它会显示 QG Code。
2. 构建未签名 Windows 安装包时，在 `apps/desktop/.env.windows` 中设置 `DSH_DESKTOP_APP_ID=dev.quebragalho.code`。确认安装包文件名以 `qg-code-` 开头。
3. 打开 QG Code，创建独立的 Electron 用户数据目录。根据需要重新设置本地桌面偏好，再次打开 QG Code 确认偏好已保存。保留旧目录供 DeepSeek Harness 桌面端使用。
4. 如果打包或分发脚本查找带版本号的 `deepseek-harness-*` 文件，请改为查找 `qg-code-*`。用新的打包命令重新构建尚未发布的产物，不要直接重命名，以确保文件名与更新元数据一致。
5. 如果 Windows 支持脚本按文件名收集卸载报告，请将匹配模式改为 `%TEMP%\QG-Code-uninstall-*.txt`。在卸载对话框中保存报告副本时，建议的文件名为 `QG-Code-uninstall-report.txt`。
