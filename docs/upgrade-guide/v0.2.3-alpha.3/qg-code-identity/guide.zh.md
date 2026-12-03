---
kind: upgrade-guide
description: QG Code 的激活协议和应用包标识与 DeepSeek Harness 分开。
---

# QG Code 的激活链接和应用包标识

[English](guide.md) | 中文

## 变更

QG Code 使用 `qg-code://open` 显示窗口，不处理 `dsh://open`。未签名的安装包文件名以 `qg-code-` 开头。本地未签名 macOS 构建使用应用 ID `dev.quebragalho.code`。

## 迁移

1. 在用于打开 QG Code 的快捷方式中，将 `dsh://open` 改为 `qg-code://open`。DeepSeek Harness 的快捷方式仍使用 `dsh://open`。打开新快捷方式，确认它会显示 QG Code。
2. 构建未签名 Windows 安装包时，在 `apps/desktop/.env.windows` 中设置 `DSH_DESKTOP_APP_ID=dev.quebragalho.code`。确认安装包文件名以 `qg-code-` 开头。
