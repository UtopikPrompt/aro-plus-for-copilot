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
expired proposals cannot authorize or activate.

## Core record types

| Record | Owner | Required identity fields | Terminal or mutable states |
|---|---|---|---|
| Proposal | Evolution | tenant, workspace, request, actor | `draft`, `validated`, `superseded`, `expired`, `rejected` |
| Approval | Management | tenant, workspace, approver identity and role | `pending`, `approved`, `rejected`, `expired` |
| Release | Evolution | tenant, workspace, release identity | `candidate`, `signed`, `revoked`, `superseded` |
| Activation request | Evolution producer, Management validator | tenant, workspace, target, request | `pending`, `validated`, `rejected`, `executed`, `rolled_back` |
| Snapshot | Evolution creates, Management restores | tenant, workspace, release and snapshot identity | `created`, `checksum_verified`, `restored`, `invalid` |
| Judge evidence | Management | tenant, workspace, request, Judge identity | `accepted`, `rejected`, `unavailable` |
| Audit reference | Shared record | tenant, workspace, evidence identity | Append-only reference |

## Proposal example

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.alpha",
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
| `draft` | `rejected` | Evolution or Management may record rejection |
| `draft` | `expired` | Evolution or Management may record expiry |
| `draft` | `superseded` | Evolution may supersede with a predecessor reference |
| `validated` | `rejected` | Management may reject an invalid or out-of-scope proposal |
| `validated` | `expired` | Management or Evolution may record expiry |
| `validated` | `superseded` | Evolution may supersede a validated proposal |

No proposal transition may be initiated by Management to create a proposal:
proposal creation belongs exclusively to Evolution. A proposal transition does
not itself authorize approval or application.

### Permitted approval transitions

| From | To | Permitted owner/action |
|---|---|---|
| `pending` | `approved` | Management records externally authorized human approval only |
| `pending` | `rejected` | Management records rejection or an invalid external decision |
| `pending` | `expired` | Management records expiry |
| `approved` | `expired` | Management records expiry; it cannot add a new human approval implicitly |

Management may not create or approve a proposal, and Management may not apply
it. Evolution may prepare a proposal but may never grant or record approval.
The only approval record Management may retain is evidence of an externally
authorized human decision, with the human `actorId`, `actorRole`, and exact
tenant/workspace scope.

