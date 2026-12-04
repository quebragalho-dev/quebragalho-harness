---
kind: upgrade-guide
description: "QG Code Desktop replaces Platform login, pasted keys, and skipping with QG device sign-in."
---

# Sign in to QG Code Desktop with a device code

English | [中文](guide.zh.md)

## Change

Desktop Welcome no longer accepts a pasted API key, a DeepSeek account session, or an existing generic provider key as admission to the workspace. It requires a usable QG account key. Web and CLI sign-in are unchanged.

## Migration

1. Open QG Code Desktop, select **Sign in**, and open the browser from the welcome window.
2. Approve the displayed code on the Quebra-Galho site. Desktop opens the workspace once local storage confirms the key was saved.
3. If Desktop reports that a key might have been created after a failed or cancelled attempt, remove it on the Quebra-Galho site before retrying. Desktop does not revoke it automatically.
