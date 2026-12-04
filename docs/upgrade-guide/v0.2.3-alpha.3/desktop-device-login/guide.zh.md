---
kind: upgrade-guide
description: "QG Code Desktop 使用 QG 设备登录替代 Platform 登录、粘贴密钥和跳过选项。"
---

# 使用设备码登录 QG Code Desktop

[English](guide.md) | 中文

## 变更

Desktop 欢迎窗口不再允许通过粘贴 API 密钥、DeepSeek 账号会话或现有的通用提供方密钥进入工作区。现在需要可用的 QG 账号密钥。Web 和 CLI 的登录方式保持不变。

## 迁移

1. 打开 QG Code Desktop，选择**登录**，然后从欢迎窗口打开浏览器。
2. 在 Quebra-Galho 网站上批准所显示的设备码。本地存储确认密钥已保存后，Desktop 会打开工作区。
3. 如果尝试失败或取消后 Desktop 提示可能已创建密钥，请先在 Quebra-Galho 网站删除该密钥，再重试。Desktop 不会自动撤销密钥。
