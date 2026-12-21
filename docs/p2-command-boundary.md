# P2 Command Boundary

> **Historical framing:** This P2 document describes an Plus-era command
> boundary retained for compatibility and evidence. Aro Plus is now the active
> standalone adaptive harness; this historical boundary does not grant
> Plus current ownership or authority.

## Status and authority

P2 is a default-disabled, version `1.0.0`, read-only command boundary. It is not
operational activation. Aro Plus remains permanently operationally
inactive, and Aro Management retains routing, dispatch, proposal approval,
application, snapshot, release, and activation authority.

Identity at this boundary is structural only:

```json
{
  "mode": "structural-only",
  "identityVerified": false
}
```

The boundary performs no key, crypto-signature, MFA, session, credential, or
secret resolution. Activation-oriented targets return
`INDEPENDENT_IDENTITY_REQUIRED`; P2 cannot grant independent identity.

## Commands

- `aro-plus.validateCommandBoundary`
- `aro-plus.validateCompatibility`
- `aro-plus.inspectProposalReadiness`
- `aro-plus.inspectFailureDisposition`

Every command returns `mutation:false`, `activationAllowed:false`,
`baselinePreserved:true`, and `identityVerified:false`. The commands do not
write, use memento, make an external call, transition state, approve or apply a
proposal, create a snapshot or release, mutate routing/model/application state,
use MCP, persist data, deploy, or publish.

## Exact envelope

The envelope, `scope`, `evidence`, `target`, and `identity` objects reject every
unknown or missing field.

```json
{
  "boundaryVersion": "1.0.0",
  "command": "validateCommandBoundary",
  "scope": {
    "tenantId": "tenant-p2",
    "workspaceId": "workspace-p2",
    "environmentId": "development"
  },
  "actorId": "management-validator-001",
  "actorRole": "management-validator",
  "requestId": "request-p2-001",
  "idempotencyKey": "idempotency-p2-001",
  "evidence": {
    "refs": [
      "audit://evidence/p2/001"
    ]
  },
  "target": {
    "kind": "command-boundary",
    "tenantId": "tenant-p2",
    "workspaceId": "workspace-p2",
    "environmentId": "development",
    "activationRequested": false
  },
  "expiresAt": "2026-12-20T19:34:00.000Z",
  "nonce": "nonce-p2-000000001",
  "identity": {
    "mode": "structural-only",
    "identityVerified": false
  }
}
```

Command target kinds are respectively `command-boundary`, `compatibility`,
`proposal-readiness`, and `failure-disposition`. The target must exactly match
the scope. Evidence contains one to eight unique `audit://` references. Expiry
must be a canonical future instant no more than five minutes ahead. Actor role
must be `management-validator`, and identifiers are bounded.

## Replay

Replay storage is bounded to 128 records and exists only in process memory.
Restarts may lose replay history. A repeated request with an identical canonical
SHA-256 envelope digest is accepted as `replayed:true`. Reused request IDs with
different digests return `REQUEST_CONFLICT`; reused idempotency keys return
`IDEMPOTENCY_CONFLICT`; reused nonces return `NONCE_REUSED`.

Unavailable, incompatible, stale, disabled, or invalid boundary metadata
preserves the existing baseline. A caller must not infer activation from
validation success.
