---
kind: upgrade-guide
description: "动态 Desktop 扩展不再能直接访问 Host 凭据或不受限地订阅 Host 事件。"
---

# Desktop 扩展访问 Host 受到限制

[English](guide.md) | 中文

## 变更

动态 Desktop 扩展原本可以访问 `ctx.credentials`，并注册任意 Host 事件的监听器。启用 QG 凭据库后，Host façade 禁止直接访问 `credentials` 和 `credentialVault`，仅允许订阅 `tools/change`。监听器和 effect 回调不会收到 Host 的 `this`。只有受信任的 Host 代码可以管理或检查凭据库密钥的授权流程；动态扩展仍可用 `ctx.authorization` 操作其他记录。Web 和 CLI 组合保持不变。

这些限制只阻止通过 façade 的上述访问，并不能隔离在 `node:vm` 中运行的任意代码。如果通过其他途径取得本地 `dsh-desktop-session` cookie，仍可重放；将它绑定到来源 `webContents` 的工作尚未完成。

## 迁移

1. 移除动态 Desktop 扩展对 `credentials` 或 `credentialVault` 的依赖。Host 部分只保留对 `tools/change` 的订阅，不要在监听器或 effect 中使用 Host 的 `this`。
2. 如需处理特权事件或执行带认证的操作，请交由受信任的 Host 插件完成。只返回非机密结果，不要返回凭据或请求头。
3. 在 Desktop 中重新加载扩展，确认它通过允许的通知和受信任插件提供的非机密操作正常工作。
