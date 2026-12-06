---
description: "QG account reads and local sign-out in the Desktop Host."
kind: "package-reference"
---

# dsh-qg-account

English | [中文](README.zh.md)

## Summary

The Desktop profile mounts `ctx.qgAccount`; the Web and CLI profiles do not. Its owner-only `ctx.remote.qgAccount` namespace supplies Settings → QG account and the QG account footer. Settings shows connection status and balance, starts device sign-in, and removes the local credential on sign-out with a notice that the key remains valid on the website. Usage and key metadata are not shown. The Host uses `qg-account/default` from the credential provider; the client never receives its key or upstream errors.

## Table of Contents

- [Remote operations](#remote-operations)
- [Configuration and request limits](#configuration-and-request-limits)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

## Remote operations

| Method | Result |
| --- | --- |
| `state()` | Local credential presence, including a file-storage warning when applicable. A stored key may no longer be accepted by QG. |
| `balance()` | Available, paid and bonus balances as exact decimal strings or `null`. Round only for display; Desktop reads again after a completed Agent status and when its window regains focus. |
| `usage(query)` | RFC 3339 window of at most 31 days and `user` or `key` scope. The total is input plus output, without adding cached input again. If either count is unknown, the total is `null`. |
| `keyInfo()` | Key metadata only. `allowed_models: null` means all plan models; a numeric limit of `0` means unlimited. |
| `signOut()` | Stops reads and device login, waits for any admitted login commit, then removes the local key. If removal fails, account use remains blocked until sign-out succeeds. `notice: 'key-still-valid'` tells the client to explain that the key must be deleted separately on the site. |

## Configuration and request limits

Set `baseUrl` to the trusted HTTPS `/v1` URL, `requestTimeoutMs` to the HTTP deadline including the body, and `maxCooldownMs` to the largest local delay to honor after a 429. The Desktop profile sets all three. Redirects are not followed. Reads share only identical requests still in flight for the same credential generation. The service honors a valid `Retry-After` up to `maxCooldownMs`; a missing or invalid header does not start a cooldown. Reads do not poll, cache settled balances, retry automatically, or count requests against a local 60-per-minute quota. The separate provider model catalog has a 30-second cache; this service does not coordinate with it.

## Model Experience

None, as the account methods serve the Desktop client and do not contribute to model requests or Session events.

#### KV Cache effect

No model request prefix changes.

## Known Limitations and Deferred Work

- **Account presentation** — this package does not render the settings view or footer. The logout notice has English and Brazilian Portuguese client copy. The Host does not revoke keys or return management links.

### Dev Note

The HTTPS tests use a disposable local issuer and vault; they need no real QG account.
