---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-05-qg-response-cost

English | [中文](2026-12-05-qg-response-cost.zh.md)

## Summary

Adds an optional exact BRL response cost to provider usage records.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-05-qg-response-cost
baseline: false
changes:
  - root: "event:assistant/attempt"
    previous: "2026-09-16-session-format-v4"
    after: "4731c53510c39c32491faa76b5aa735f5700c7b58d7f78c9e7b6394df87815da"
    decision: same-version
  - root: "event:assistant/message"
    previous: "2026-09-16-session-format-v4"
    after: "68865b72bde58b9d7c209b5891f93f1470c13152e69ccae35d2bbc0a1d4b6d11"
    decision: same-version
  - root: "event:compaction/summary"
    previous: "2026-09-16-session-format-v4"
    after: "be9ea2596acdbaf1712f2cc637e1b2831fffdc77d553ef51ea5c56ad244e0e72"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing Session records remain valid because the new field is optional and readers omit cost when it is absent. QG writes the field only when its live model catalog provides all rates needed for the reported buckets; other providers keep the field absent. The token-usage projection checkpoint is now state version 3 because its `costKnown` recovery fact was added; older rows are discarded and rebuilt from the Session log. The Session format version is unchanged.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/llm/llm-qg/tests packages/llm/token-meter/tests/token-usage-projection.spec.ts packages/llm/token-meter/tests/turn-usage.spec.ts packages/client/ui-chat/tests/turn-usage-panel.client.spec.tsx

<a id="dev-note"></a>
## Dev Note

None.
