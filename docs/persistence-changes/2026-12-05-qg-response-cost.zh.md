---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-05-qg-response-cost

[English](2026-12-05-qg-response-cost.md) | 中文

## 概述

为提供方用量记录添加可选的精确 BRL 响应费用。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-05-qg-response-cost
baseline: false
changes:
  - root: "event:assistant/attempt"
    previous: "2026-09-16-session-format-v4"
    after: "4731c53510c39c32491faa76b5aa735f5700c7b58d7f78c9e7b6394df87815da"
    decision: same-version
  - root: "event:assistant/message"
    previous: "2026-09-16-session-format-v4"
    after: "68865b72bde58b9d7c209b5891f93f1470c13152e69ccae35d2bbc0a1d4b6d11"
    decision: same-version
  - root: "event:compaction/summary"
    previous: "2026-09-16-session-format-v4"
    after: "be9ea2596acdbaf1712f2cc637e1b2831fffdc77d553ef51ea5c56ad244e0e72"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

现有 Session 记录仍然有效，因为新字段是可选的，缺少该字段时读取方不显示费用。只有实时模型目录提供报告桶所需的全部价格时，QG 才会写入该字段；其他提供方继续省略该字段。token-usage 投影检查点现在使用状态版本 3，因为新增了 `costKnown` 恢复事实；旧版本行会被丢弃并从 Session 日志重建。Session 格式版本保持不变。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/llm/llm-qg/tests packages/llm/token-meter/tests/token-usage-projection.spec.ts packages/llm/token-meter/tests/turn-usage.spec.ts packages/client/ui-chat/tests/turn-usage-panel.client.spec.tsx

<a id="dev-note"></a>
## 开发备注

无。
