# Agent Note: QG 字体分发

Status: implemented

[English](2026-12-04-qg-font-distribution.md) | 中文

## Problem

QG Code 需要在分发的浏览器资源中离线提供界面和代码字体。通用运行时许可策略未经审查例外不接受 OFL-1.1。

## Decision

许可证检查仅对 `@fontsource-variable/onest` 和 `@fontsource-variable/jetbrains-mono` 接受 OFL-1.1。应用不修改所分发的字体文件，并在 `THIRD_PARTY_NOTICES.md` 中包含每个包的版权声明和完整许可证。所提供的许可证均未在版权声明后指定保留字体名称。

字体不得单独出售。修改后的字体必须遵守版权持有人声明的保留字体名称；所提供的字体继续使用 OFL-1.1。

## Alternatives considered

**使用系统字体。** 不同平台安装的字体不同，无法一致地提供已批准的外观。

## Consequences

更新字体包时必须重新审查其许可证和版权声明。运行时许可检查继续拒绝无关的 OFL 包。
