---
kind: upgrade-guide
description: QG Code 现在使用用户已有的 home 目录作为自动默认工作区，而不再创建 Documents 子目录。
---

# QG Code 默认工作区位置

[English](guide.md) | 中文

## 变更

QG Code 现在配置 `defaultWorkspaceLocation: home`，并将用户已有的 home 目录作为自动的 `default-workspace`。初始化不会在该目录中创建、修改或删除任何内容。Workspace 注册表仍持久化在 QG Code 数据目录中。对于明确选择 `documents` 的组合，仍可使用 Documents 行为，并创建 `<Documents>/default-workspace`。

以前的 `<Documents>/qg-code/default-workspace` 目录不会被迁移或删除。

## 迁移

1. QG Code 无需修改配置。启动后确认默认工作区路径就是你的 home 目录。
2. 不要自动删除旧的 `<Documents>/qg-code` 或 `<Documents>/deepseek-harness` 目录。如需清理，请单独处理。
3. 如果自定义组合需要 Documents 行为，请设置 `defaultWorkspaceLocation: documents`；仅在系统查询不可用时配置 `documentsDirectory`。
