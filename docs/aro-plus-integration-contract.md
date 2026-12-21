# Aro Plus Integration Contract

> **Historical framing:** This document records an Plus-era integration
> contract retained for compatibility and evidence. It does not describe
> Plus as the current owner or authority of Aro Plus, which is now the
> active standalone adaptive harness. Filenames, symbols, and behavioral
> contracts remain unchanged.

**Contract status:** Phase 1 contract-only
**Schema version:** `1.0.0`

The boundary is authenticated and semantic-versioned. Management and Plus
may communicate only with typed records; neither domain receives shared mutable
authority.

## Extension provider integration

The VS Code extension exports a frozen provider API at exactly version
`1.0.0`. The exported compatibility metadata supports exactly major version
`1`; other majors must fail closed. `getProviderInfo()` returns a frozen
snapshot and `listProposals()` returns either `NO_DATA` or `READY`. READY
proposal snapshots contain only `id`, `state`, and `risk`, are capped at five,
and do not share mutable references with their inputs.

Malformed input is rejected by the direct provider helper. For user-invoked
inspection with no array argument, the registered command returns a safe
`NO_DATA` result and does not throw. The provider API has no persistence,
webview, extension storage, external-call, activation, or Aro Management
runtime coupling. These reads confer no write, routing, dispatch, or activation
authority.

## Interface mapping

| Interface | Producer | Consumer | Purpose | Live-mutation effect |
|---|---|---|---|---|
| Routing outcome | Management | Plus | Report dispatch and fallback evidence | None |
| Judge evidence | Management | Plus | Reference Preflight/Quality evidence | None |
| Proposal record | Plus | Management | Present a versioned candidate | None |
| Approval-state record | Plus | Management | Reference the exact external human decision | None |
| Release record | Plus | Management | Present signature and evidence references | None |
| Activation request | Plus | Management | Request candidate consideration | None until separately approved and validated |
| Memory record | Plus | Management | Reference scoped memory lifecycle evidence | None; credentials and content excluded |
| Knowledge record | Plus | Management | Reference sanitized knowledge lifecycle evidence | None; raw source and identifiers excluded |
| Fine-tuning record | Plus | Management | Reference isolated candidate and evaluation lineage | None; self-promotion prohibited |
| MCP credential reference | Plus | Management | Reference opaque credential scope and allowlists | None; secret values excluded |
| Snapshot and rollback | Plus creates; Management validates | Management | Reversible prior live state | Only Management may restore |
| Audit reference | Shared producer | Both | Link evidence immutably | None |

## Envelope

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "user-123",
  "actorRole": "contract-author",
  "requestId": "req-2026-12-19-001",
  "payload": {}
}
```

The envelope fields are required. `payload` must be the object type named by
the operation.

For routing outcomes and every other operation-specific record, `actorId`,
`actorRole`, and `requestId` are required in the same envelope as `tenantId`
and `workspaceId`. `actorId` identifies the producing human or system,
`actorRole` identifies the authority role used for that operation, and
`requestId` correlates the complete request; proposal, approval, release,
activation, Judge, routing, snapshot, and audit payloads must not omit them.

## Routing outcome example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "management-router-001",
  "actorRole": "management-routing",
  "requestId": "req-2026-12-19-001",
  "status": "selected",
  "workerId": "aro-agents:general-coding",
  "fallbackUsed": false,
  "judgeRequired": true,
  "judgeOutcome": "approved"
}
```

## Invariants

| Invariant | Required behavior |
|---|---|
| Version negotiation | Reject unsupported major versions; minor additions require backward compatibility. |
| Authentication | Reject unauthenticated or mismatched tenant/workspace records. |
| Least privilege | A contract field grants no tool or execution permission. |
| Routing authority | Management retains the final dispatch and fallback decision. |
| Activation authority | Management, after separate human approval, performs activation or rollback. |
| Rejection | Invalid evidence, scope, signature, or identity fails closed without live mutation. |
| Data minimization | Never include credentials, secrets, raw memory, training artifacts, or fine-tuning payloads. |

## Phase 4 isolation boundary

MCP and workspace-memory operations are Plus-owned candidate foundations.
MCP is default-deny, uses opaque credential references, exact tenant/workspace
scope, bounded timeout/retry/concurrency controls, TLS-only network entries,
and complete secret-free call audit. Memory is persistence-disabled by default,
uses exact scope, consent/provenance references, redaction, 30-day maximum
retention, withdrawal/deletion/export, cache invalidation, and session-end
forgetting. Neither operation performs live routing, MCP activation, memory
promotion, network listening, or external network execution. Management must
continue to retain final routing and activation authority.

