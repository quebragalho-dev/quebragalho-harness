---
kind: upgrade-guide
description: QG Code 改用 GitHub Releases 检查更新，不再使用 DeepSeek 更新服务。
---

# QG Code 更新迁移到 GitHub Releases

[English](guide.md) | 中文

## 变更

Desktop 发布构建改从 `quebragalho-dev/quebragalho-harness` 检查新版本。Stable 不再接受预发布版本。不再执行强制更新策略、策略登录或工作区阻塞。

## 迁移

1. 手动安装 QG Code 的发布版 DMG 或 EXE，让现有应用切换到新的更新程序。预览版不含更新程序；要启用更新检查，请安装发布版。
2. 从打包配置中移除 `DSH_DESKTOP_MANDATORY_UPDATE_*`。这些字段不再启用更新服务。
3. 发布 GitHub release 时，将打包版本用作标签，可加 `v` 前缀。附上目标的 `<target>-<channel>.yml` 和对应版本的更新包。Nightly 需标记为预发布。Windows 和 Linux 的每个安装包还必须附上[签名清单](../../../../apps/desktop/packaging/README.zh.md#signed-update-manifests)。在发布前执行[回环验证](../../../../apps/desktop/tests/updates/electron-updater/README.zh.md)。
