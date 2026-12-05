---
kind: upgrade-guide
description: "Dynamic Desktop extensions no longer have direct access to Host credentials or unrestricted Host event subscriptions."
---

# Desktop extensions have restricted Host access

English | [中文](guide.zh.md)

## Change

Dynamic Desktop extensions could access `ctx.credentials` and register listeners for arbitrary Host events. With the QG vault, the Host façade now denies direct access to `credentials` and `credentialVault` and only allows the `tools/change` subscription. Listener and effect callbacks receive no Host `this`. Only trusted Host code can manage or inspect the vault key's authorization flow; dynamic extensions can still use `ctx.authorization` for other records. Web and CLI compositions are unchanged.

This blocks those façade paths, not arbitrary code running in `node:vm`. The local `dsh-desktop-session` cookie can still be replayed if obtained another way; binding it to its originating `webContents` is deferred.

## Migration

1. Remove dependency on `credentials` or `credentialVault` from your dynamic Desktop extension. Keep only `tools/change` subscriptions in its Host half and do not use the Host receiver inside listeners or effects.
2. Move any required privileged event handling or authenticated operation into a trusted Host plugin. Return only non-secret results, never credentials or request headers.
3. Reload the extension in Desktop and verify that it works through the allowed notification and the trusted plugin's non-secret operations.
