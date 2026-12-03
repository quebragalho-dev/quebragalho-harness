---
kind: upgrade-guide
description: QG Desktop 的激活协议和应用包标识与 DeepSeek Harness 分开。
---

# QG Desktop 的激活链接和应用包标识

[English](guide.md) | 中文

## 变更

QG Desktop 使用 `qg-desktop://open` 显示窗口，不处理 `dsh://open`。未签名的安装包文件名以 `qg-desktop-` 开头。本地未签名 macOS 构建使用应用 ID `dev.quebragalho.desktop`。

## 迁移

1. 在用于打开 QG Desktop 的快捷方式中，将 `dsh://open` 改为 `qg-desktop://open`。DeepSeek Harness 的快捷方式仍使用 `dsh://open`。打开新快捷方式，确认它会显示 QG Desktop。
2. 构建未签名 Windows 安装包时，在 `apps/desktop/.env.windows` 中设置 `DSH_DESKTOP_APP_ID=dev.quebragalho.desktop`。确认安装包文件名以 `qg-desktop-` 开头。
