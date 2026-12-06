---
description: "Quebra-Galho OpenAI-compatible provider and model catalog."
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-qg

English | [中文](README.zh.md)

## Summary

Mounts the Quebra-Galho OpenAI-compatible API as the `qg` LLM route for Desktop profiles. It reads the Host credential record per request, caches `/models` for at most 30 seconds, preserves unknown catalog values, and reports provider failures with structured LLM codes.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

## Use this package

The QG provider mounts the official Quebra-Galho API through `llm-pi-ai` and owns the remote `/v1/models` catalog. It registers the `qg` route for the Desktop profile; Web and CLI profiles do not mount it.

### Configuration

```yaml
- id: llm-qg
  name: '@deepseek-ai/dsh-llm-qg'
  config:
    baseURL: https://api.quebragalho.dev/v1
```

Desktop configures the initial selection through the `agent-default-model` row (`qg` / `muse-spark-1.3-contributor`). Override that row to select another model. `baseURL` must use HTTPS without credentials, query or fragment. HTTP is accepted only for `127.0.0.1`, `[::1]` and `localhost`. The catalog cache never exceeds 30 seconds.

### Credentials and failures

Every request resolves `credentialKey('qg-account', 'default')` from `ctx.credentials` in the Host. The only credential header is `Authorization: Bearer`. Environment keys and pi-ai login records are not consulted. Missing credentials fail with `MISSING_CREDENTIAL` and tell the user to log in. QG 401, 403, 429, and 503 responses become structured `LlmError` values; 429 preserves `Retry-After` as a positive delay in milliseconds.

The raw catalog keeps absent and `null` capacities and capabilities unknown. QG reasoning levels from `reasoning_efforts` or `supported_reasoning_levels` take priority. When those lists are absent or empty, the provider follows the CLI model table and name rules; when no CLI rule exists but `capabilities.reasoning` is `true`, it offers `low`, `medium`, `high`, `xhigh`, and `max`. Every selector also offers `Automático`, which omits `reasoning_effort`; the other labels come from the Client dictionaries and match the CLI in pt-BR: `Baixo`, `Médio`, `Alto`, `Muito alto`, and `Máximo`. A model with `capabilities.reasoning: false` has no effort selector. QG always defaults to `Automático`; `default_reasoning_level` remains catalog information and does not become a stored preference. QG's `ultra` level is shown as `ultra`; pi-ai uses its internal `max` slot with the QG wire spelling `ultra`, so the request body keeps the literal QG level. Reasoning returned in the stream is retained. USD and BRL prices remain decimal strings; `input_cached` is accepted as the legacy spelling of `cached_input`; unknown response fields are ignored. The pi-ai transport receives explicit configured fallback capacities only where its request model requires a positive value; model-facing catalog metadata continues to omit unknown values.

### Scope

This package does not own the device flow or the credential vault. The Host login and vault service write the `qg-account/default` record. The package reads that record per request and never exposes its value to the renderer or session events.

## Understand the implementation

Each prepared call binds the selected catalog row and reads the vault again at dispatch. Catalog failures propagate as structured errors; they never become an empty success. The in-memory cache coalesces concurrent reads and expires after the configured maximum age. Usage chunks carry an exact `costBrl` decimal calculated from that same row's `pricing_brl` rates, including cached input when the provider reports it.

## Further Exploration

Read [llm-pi-ai](../llm-pi-ai/README.md) for the shared OpenAI-compatible transport and [the package architecture](../../../docs/architecture.md) for profile composition.

## Model Experience

### Authenticated completions

#### What the model sees

The `qg` route sends the request messages and tool declarations. Neither prices nor credentials enter the prompt.

#### Token effect

Catalog reads add no input tokens. Disclosed model capacities bound requests.

#### KV Cache effect

Authentication headers do not change the serialized prompt prefix.

## Known Limitations and Deferred Work

- Only the OpenAI-compatible protocol is supported. A successful catalog read is required before inference.
- QG model listings that omit BRL rates leave response cost unavailable rather than estimating it.

### Dev Note

Use the package test suite with a local HTTP server or mocked `fetch`; real API checks require an explicitly supplied credential and must not print it.
