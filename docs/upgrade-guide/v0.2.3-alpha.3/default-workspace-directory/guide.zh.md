---
kind: upgrade-guide
description: QG Code 将自动默认工作区从 `Documents/deepseek-harness` 改为创建在 `Documents/qg-code` 下。
---

# QG Code 默认工作区目录

[English](guide.md) | 中文

## 变更

QG Code 现在会在 `<Documents>/qg-code` 下创建自动的 `default-workspace`。父目录名来自经验证的 `defaultWorkspaceParentDirectory` 设置，默认值为 `qg-code`。现有目录不会被迁移或删除。

## 迁移

1. QG Code 无需修改配置。启动后确认新安装会创建 `<Documents>/qg-code/default-workspace`。
2. 如果 profile 明确配置了 `defaultWorkspaceParentDirectory`，保留该值即可继续使用其他单一目录名；删除它则使用 `qg-code`。
3. 在你单独清理前，请保留已有的 `<Documents>/deepseek-harness` 目录。QG Code 不会读取或迁移该目录。
