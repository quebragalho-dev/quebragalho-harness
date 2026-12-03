---
kind: upgrade-guide
description: 未配置数据目录时，QG Desktop 使用 `~/.qg-desktop`，不再使用 `~/.dsh`。
---

# QG Desktop 数据目录

[English](guide.md) | 中文

## 变更

未显式指定路径或设置 `DSH_HOME` 时，QG Desktop 及其 CLI 使用 `~/.qg-desktop`，不再使用 `~/.dsh`。`~/.dsh` 中的现有数据保留在原处，不会自动导入。显式设置的 `DSH_HOME` 仍然优先。

## 迁移

1. 保持 `DSH_HOME` 未设置，将 QG Desktop 与 DeepSeek Harness 的数据分开。如果用于启动 QG Desktop 的脚本或快捷方式将 `DSH_HOME` 设为旧目录，请移除该设置或改为独立目录。
2. 使用 QG Desktop 后，确认其数据出现在 `~/.qg-desktop` 或你配置的独立目录中。
