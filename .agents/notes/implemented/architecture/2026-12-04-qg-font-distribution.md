# Agent Note: QG font distribution

Status: implemented

English | [中文](2026-12-04-qg-font-distribution.zh.md)

## Problem

QG Code needs offline interface and code fonts in its distributed browser assets. The general runtime license policy does not accept OFL-1.1 without a reviewed exception.

## Decision

The notices check accepts OFL-1.1 only for `@fontsource-variable/onest` and `@fontsource-variable/jetbrains-mono`. The application distributes their font files without modifying them and includes each package's copyright notice and complete license in `THIRD_PARTY_NOTICES.md`. Neither supplied license identifies a Reserved Font Name after its copyright statement.

The fonts must not be sold alone. Modified fonts must respect any Reserved Font Name declared by their copyright holder; the supplied fonts remain under OFL-1.1.

## Alternatives considered

**Use system fonts.** Installed fonts vary across platforms and do not provide the approved appearance consistently.

## Consequences

Font package updates require reviewing their licenses and copyright notices again. Unrelated OFL packages remain rejected by the runtime license check.
