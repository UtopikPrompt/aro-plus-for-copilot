# Aro Evolution Integration Contract

**Contract status:** Phase 1 contract-only  
**Schema version:** `1.0.0`

The boundary is authenticated and semantic-versioned. Management and Evolution
may communicate only with typed records; neither domain receives shared mutable
authority.

## Interface mapping

| Interface | Producer | Consumer | Purpose | Live-mutation effect |
|---|---|---|---|---|
| Routing outcome | Management | Evolution | Report dispatch and fallback evidence | None |
| Judge evidence | Management | Evolution | Reference Preflight/Quality evidence | None |
| Proposal record | Evolution | Management | Present a versioned candidate | None |
| Approval record | Management | Evolution | Confirm or reject exact human scope | None |
| Release record | Evolution | Management | Present signature and evidence references | None |
| Activation request | Evolution | Management | Request candidate consideration | None until separately approved and validated |
| Memory record | Evolution | Management | Reference scoped memory lifecycle evidence | None; credentials and content excluded |
| Knowledge record | Evolution | Management | Reference sanitized knowledge lifecycle evidence | None; raw source and identifiers excluded |
| Fine-tuning record | Evolution | Management | Reference isolated candidate and evaluation lineage | None; self-promotion prohibited |
| MCP credential reference | Evolution | Management | Reference opaque credential scope and allowlists | None; secret values excluded |
| Snapshot and rollback | Evolution creates; Management validates | Management | Reversible prior live state | Only Management may restore |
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

