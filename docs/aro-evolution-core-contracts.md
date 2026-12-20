# Aro Evolution Core Contracts

**Contract status:** Phase 1 contract-only  
**Schema version:** `1.0.0`

These native JSON-shaped records define the roadmap core data model. JSON
examples are fixtures for contract tests, not live configuration.

## Phase 3 proposal implementation boundary

Proposal records may be created by Evolution only and may describe source,
routing, skill, MCP, memory, and configuration change references. MCP
credentials, memory content, secrets, fine-tuning artifacts, and live payloads
must not be embedded. Proposal state transitions are explicit and do not apply
or activate a proposal. Supersession references an exact predecessor, and
expired proposals cannot authorize or activate. Evolution owns proposal and
approval-state transitions and records only an externally granted
`human-approver` decision. Management separately owns digest-bound validated
application and restore evidence; those records do not extend Evolution's
proposal state machine.
Every new record uses the canonical `tenantId`, `workspaceId`, and
`environmentId` identity. Audit decision references are opaque and immutable.

Contract deprecation is forward-only:
`announced -> compatible -> restricted -> retired -> withdrawn`. Skips and
reverse transitions are rejected, and compatibility remains preserved.
Catalog discovery defaults and is persisted at no more than top-k 5; legacy
values 6-10 are read with a migration warning and clamped to an effective 5.

## Core record types

| Record | Owner | Required identity fields | Terminal or mutable states |
|---|---|---|---|
| Runtime identity | Management | tenant, workspace, runtime actor, request | `authenticated`, `rejected`, `expired` |
| Routing outcome | Management | tenant, workspace, request, routing actor | `selected`, `fallback`, `blocked`, `failed` |
| Proposal | Evolution approval state; Management live evidence record | tenant, workspace, environment, request, actor | `draft`, `validated`, `pendingApproval`, `approved`, `superseded`, `expired`, `rejected` |
| Approval state | Evolution; decision granted externally | tenant, workspace, environment, approver identity and role | `pending`, `approved`, `rejected`, `expired` |
| Release | Evolution | tenant, workspace, release identity | `candidate`, `signed`, `revoked`, `superseded` |
| Activation request | Evolution producer, Management validator | tenant, workspace, target, request | `pending`, `validated`, `rejected`, `executed`, `rolled_back` |
| Snapshot | Evolution creates, Management restores | tenant, workspace, release and snapshot identity | `created`, `checksum_verified`, `restored`, `invalid` |
| Rollback record | Management | tenant, workspace, snapshot, request, actor | `planned`, `restored`, `failed`, `baseline_preserved` |
| Memory | Evolution | tenant, workspace, memory identity, provenance | `active`, `withdrawn`, `deleted`, `expired` |
| Knowledge | Evolution | tenant, workspace, knowledge identity, provenance | `candidate`, `contributed`, `withdrawn`, `rejected`, `expired` |
| Fine-tuning candidate | Evolution | tenant, workspace, candidate, dataset lineage | `candidate`, `evaluated`, `rejected`, `retired` |
| MCP credential reference | Evolution | tenant, workspace, opaque credential identity | `disabled`, `allowlisted`, `rotated`, `revoked` |
| Judge evidence | Management | tenant, workspace, request, Judge identity | `accepted`, `rejected`, `unavailable` |
| Audit reference | Shared record | tenant, workspace, evidence identity | Append-only reference |

## Proposal example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "environmentId": "environment.alpha",
  "actorId": "evolution-agent-001",
  "actorRole": "evolution-producer",
  "requestId": "proposal-request-001",
  "proposalId": "proposal-001",
  "source": "evolution",
  "state": "draft",
  "diffRef": "audit://diff/proposal-001",
  "evidenceRefs": ["audit://judge/preflight-001"],
  "risk": "medium",
  "expiresAt": "2026-12-26T17:01:31Z"
}
```

## Approval example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "requestId": "approval-request-001",
  "approvalId": "approval-001",
  "actorId": "human-approver-123",
  "actorRole": "release-owner",
  "scope": "release://aro-evolution/release-001",
  "state": "approved",
  "identityProofRef": "audit://identity/human-approver-123",
  "timestamp": "2026-12-19T22:01:31Z"
}
```

## Explicit Phase 1 human exit approval

The following record reflects the explicit `@SteeveGL` approval supplied in the
current conversation. It is implementation/contract-exit approval only. It does
not prove a cryptographic identity, and it does not supply activation approval.
The handle is a conversation attribution, not an identity proof.

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.phase-1",
  "requestId": "phase1-human-exit-20261220",
  "approvalId": "approval-phase1-20261220",
  "actorId": "@SteeveGL",
  "actorRole": "human-approver",
  "scope": "aro-mgmt-for-copilot and aro-evolution-for-copilot Phase 1 boundary contracts",
  "state": "approved",
  "identityProofRef": null,
  "identityProofStatus": "not-provided",
  "implementationApproval": true,
  "activationApproval": false,
  "timestamp": "2026-12-20T13:19:06Z"
}
```

## Release and activation example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-agent-001",
  "actorRole": "evolution-producer",
  "requestId": "release-request-001",
  "releaseId": "release-001",
  "state": "signed",
  "signatureRef": "audit://signature/release-001",
  "previousSnapshotId": "snapshot-000",
  "activationRequest": {
    "contractVersion": "1.0.0",
    "tenantId": "tenant.example",
    "workspaceId": "workspace.alpha",
    "actorId": "evolution-agent-001",
    "actorRole": "evolution-producer",
    "requestId": "activation-001",
    "state": "pending",
    "target": "workspace.alpha",
    "diffRef": "audit://diff/release-001",
    "evidenceRefs": ["audit://held-out/release-001"]
  }
}
```

## Judge evidence example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "quality-journal",
  "actorRole": "management-judge",
  "requestId": "req-2026-12-19-001",
  "judgeId": "quality-journal",
  "state": "accepted",
  "evidenceRefs": ["audit://test/phase-1-contracts"]
}
```

## Runtime and routing identity examples

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "management-runtime-001",
  "actorRole": "management-runtime",
  "requestId": "runtime-identity-001",
  "identityId": "runtime-001",
  "state": "authenticated",
  "subjectType": "system"
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "management-router-001",
  "actorRole": "management-routing",
  "requestId": "routing-outcome-001",
  "routingId": "routing-001",
  "status": "selected",
  "workerId": "aro-agents:general-coding",
  "fallbackUsed": false,
  "judgeRequired": true,
  "judgeOutcome": "approved"
}
```

## Snapshot, rollback, and audit examples

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-agent-001",
  "actorRole": "evolution-producer",
  "requestId": "snapshot-request-001",
  "snapshotId": "snapshot-001",
  "releaseId": "release-001",
  "checksumRef": "audit://checksum/snapshot-001",
  "previousSnapshotId": "snapshot-000",
  "state": "created"
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "management-restorer-001",
  "actorRole": "management-rollback",
  "requestId": "rollback-request-001",
  "rollbackId": "rollback-001",
  "snapshotId": "snapshot-000",
  "state": "baseline_preserved",
  "executionRequested": false,
  "evidenceRefs": ["audit://rollback/smoke-001"]
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "management-audit-001",
  "actorRole": "shared-audit",
  "requestId": "audit-request-001",
  "auditId": "audit-001",
  "evidenceRef": "audit://test/phase-1-contracts",
  "state": "append-only",
  "timestamp": "2026-12-20T13:19:06Z"
}
```

## Phase 4 MCP and workspace memory evidence

MCP call and catalog operations require exact tenant/workspace scope plus
`actorId`, `actorRole`, and `requestId`. Broker policy stays default-deny and
bounded. Argument payloads are prohibited; selected arguments must use an
immutable `audit://` reference. MCP audit and catalog metadata remain
secret-free and never contain live-mutation intent.

Memory write and lifecycle operations require exact tenant/workspace scope,
Evolution memory actor identity, request correlation, audit consent/provenance,
redacted content, and lifecycle state. Persistence remains `none`, active
retention is no more than 30 days, withdrawal/deletion removes cache state,
and session-end forgetting clears the transient store.

## Memory, knowledge, fine-tuning, and MCP examples

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-memory-001",
  "actorRole": "evolution-memory",
  "requestId": "memory-record-001",
  "memoryId": "memory-001",
  "state": "active",
  "provenanceRef": "audit://memory/provenance-001",
  "consentRef": "audit://memory/consent-001",
  "expiresAt": "2027-01-19T13:19:06Z",
  "contentExcluded": true
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-knowledge-001",
  "actorRole": "evolution-knowledge",
  "requestId": "knowledge-record-001",
  "knowledgeId": "knowledge-001",
  "state": "candidate",
  "provenanceRef": "audit://knowledge/provenance-001",
  "tenantAllowlistRef": "audit://knowledge/allowlist-001",
  "withdrawalRef": null,
  "rawSourceExcluded": true
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-training-001",
  "actorRole": "evolution-fine-tuning",
  "requestId": "fine-tuning-record-001",
  "candidateId": "candidate-001",
  "state": "candidate",
  "datasetRef": "audit://dataset/candidate-001",
  "baselineRef": "audit://evaluation/baseline-001",
  "heldOutRef": "audit://evaluation/held-out-001",
  "liveMutation": false,
  "selfPromotion": false
}
```

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
  "actorId": "evolution-mcp-001",
  "actorRole": "evolution-mcp",
  "requestId": "mcp-reference-001",
  "mcpCredentialId": "mcp-credential-001",
  "state": "disabled",
  "credentialRef": "opaque://mcp/credential-001",
  "allowlistRef": "audit://mcp/allowlist-001",
  "secretValueExcluded": true
}
```

## Schema invariants

| Invariant | Rule |
|---|---|
| State transitions | Transitions must be explicitly declared; no terminal state may re-enter mutable state. |
| Supersession | A superseding record references its predecessor and exact scope. |
| Expiration | Expired approvals and proposals cannot authorize or activate. |
| Evidence references | References must be immutable or reproducible; raw evidence content is not embedded. |
| Scope | Release and activation scope must name an exact tenant/workspace target. |
| Exclusions | No MCP credential, memory content, raw secret, fine-tuning artifact, or live credential payload. |
| Ownership | Evolution prepares candidates; Management validates and applies or restores live state. |

## Proposal and approval state-transition graph

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> validated
    draft --> rejected
    draft --> expired
    draft --> superseded
    validated --> rejected
    validated --> expired
    validated --> superseded
    [*] --> pending
    pending --> approved
    pending --> rejected
    pending --> expired
    approved --> expired
```

### Permitted proposal transitions

| From | To | Permitted owner/action |
|---|---|---|
| `draft` | `validated` | Evolution may record successful validation |
| `draft` | `rejected` | Evolution may record rejection |
| `draft` | `expired` | Evolution may record expiry |
| `draft` | `superseded` | Evolution may supersede with a predecessor reference |
| `validated` | `rejected` | Evolution may reject an invalid or out-of-scope proposal |
| `validated` | `expired` | Evolution may record expiry |
| `validated` | `superseded` | Evolution may supersede a validated proposal |

Proposal creation and approval-state transitions belong exclusively to
Evolution. A proposal transition does not itself authorize live application.
Management validates separate live application and restore evidence.

### Permitted approval transitions

| From | To | Permitted owner/action |
|---|---|---|
| `pending` | `approved` | Evolution records an externally granted human approval |
| `pending` | `rejected` | Evolution records rejection or an invalid external decision |
| `pending` | `expired` | Evolution records expiry |
| `approved` | `expired` | Evolution records expiry; it cannot add approval implicitly |

Management may not create a proposal or own its approval-state transitions.
Evolution records the exact external human decision but never grants that
decision. Management owns digest-bound validated live application and restore
evidence, correlated by exact tenant/workspace/environment scope, actor,
request, proposal and scope digests, and opaque audit references.

