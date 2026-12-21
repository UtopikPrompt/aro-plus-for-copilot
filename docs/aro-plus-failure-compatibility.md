# Aro Plus Failure and Compatibility Contract

> **Historical framing:** This document records Plus-era failure and
> compatibility behavior retained for compatibility and evidence. It does not
> describe Plus as the current owner or authority of Aro Plus, which is
> now the active standalone adaptive harness. Filenames, symbols, and
> behavioral contracts remain unchanged.

**Contract status:** Phase 1 contract-only
**Schema version:** `1.0.0`

Plus unavailability must not reduce existing Aro Management routing.
Failure behavior is fail-safe and fail-open only for routing continuity, never
for authority, privacy, or approval.

## Failure matrix

| Failure | Management behavior | Plus behavior | Live mutation |
|---|---|---|---|
| Plus unavailable | Continue existing routing and approved fallback | None | None |
| Contract unsupported | Reject Plus record; preserve routing | Retry only after compatible contract/version | None |
| Authentication failure | Reject record and emit audit reference | Return precise authentication failure | None |
| Identity mismatch | Reject tenant/workspace mismatch | Return precise identity failure | None |
| Invalid proposal | Reject and preserve prior state | Mark proposal rejected | None |
| Invalid activation | Reject activation request | Mark request rejected | None |
| Invalid or missing signature | Reject release | Preserve candidate; revoke if policy requires | None |
| Missing snapshot or checksum | Reject rollback; preserve baseline | Return invalid snapshot state | None |
| Judge evidence unavailable | Apply existing fallback; required Judges remain blockers | No bypass | None |
| MCP or memory unavailable | Use existing route without Plus capability | Report unavailable capability | None |
| Knowledge or fine-tuning unavailable | Use existing route without those candidates | Report unavailable capability | None |

## Compatibility rules

| Rule | Requirement |
|---|---|
| Backward compatibility | A new minor contract must not break existing `1.x` consumers. |
| Major incompatibility | Unsupported major versions fail closed for the Plus interface. |
| Missing optional field | Preserve documented default or reject if default is unsafe. |
| Unknown enum value | Reject for authority, approval, release, and activation fields. |
| Unknown metadata | Ignore only non-authoritative metadata; never infer permissions. |
| Replay | A repeated request uses the original request ID and cannot duplicate activation. |
| Idempotency | Activation and rollback are keyed by immutable request and snapshot IDs. |
| Audit | Every rejection references request, tenant, workspace, reason, and timestamp. |

## Failure invariants

1. Plus failure cannot widen privileges or bypass a required Aro Judge.
2. Plus failure cannot dispatch workers or activate, promote, or roll back live state.
3. Management failure to validate an activation record leaves the baseline active.
4. A missing signature, approval, evidence set, scope, or snapshot is a blocker.
5. MCP and memory failures cannot substitute credentials or raw memory content.
6. Catalog discovery remains bounded and does not confer authorization.

