# Aro Plus Authority Contract

> **Historical framing:** This document records an Plus-era authority
> contract retained for compatibility and evidence. It does not describe
> Plus as the current owner or authority of Aro Plus, which is now the
> active standalone adaptive harness. Filenames, symbols, and behavioral
> contracts remain unchanged.

**Contract status:** Phase 1 contract-only
**Schema version:** `1.0.0`

This contract defines authority boundaries, not runtime behavior or activation.
No implementation in this document permits live mutation.

## Domain ownership

| Domain | Authority owner | Permitted Phase 1 responsibility | Explicitly prohibited responsibility |
|---|---|---|---|
| Routing and dispatch | Aro Management | Resolve policy and dispatch workers | Plus dispatching workers or changing routing directly |
| Judge orchestration | Aro Management | Request Preflight and Quality Judge evidence | Plus invoking or bypassing Judges |
| Runtime identity | Aro Management | Authenticate runtime actors and tenant/workspace scope | Plus asserting Management routing or Judge identity |
| Proposal state | Aro Plus | Prepare versioned proposal records | Proposal records directly changing live state |
| Approval state | Aro Plus | Record the exact external human decision on a proposal | Plus granting or self-approving a decision; Management owning proposal approval state |
| Release state | Aro Plus | Prepare and sign candidate releases | Plus activating a signed release |
| Activation and rollback | Aro Management | Validate and perform live activation or restoration | Plus activating or rolling back live behavior |
| Memory | Aro Plus | Own future memory lifecycle | Proposal or routing storage/authorization |
| MCP credentials and execution | Aro Plus | Own future broker and scoped credentials | Credentials entering proposal or routing contracts |
| Knowledge exchange | Aro Plus | Own sanitized, scoped knowledge candidates | Raw source or tenant data entering routing or live memory |
| Fine-tuning candidates | Aro Plus | Own candidate lineage and evaluation | Candidate self-promotion or live routing mutation |
| Audit references | Shared contract record | Reference immutable evidence | Storing credentials or raw secret-bearing content |

## Identity invariants

| Field | Rule |
|---|---|
| `contractVersion` | Semantic version string, required; forward-incompatible consumers must reject unsupported versions. |
| `workspaceId` | Stable opaque workspace identifier, required for tenant-scoped records. |
| `tenantId` | Stable opaque tenant identifier, required for cross-workspace isolation. |
| `actorId` | Identifier proving the human or system actor, required. |
| `actorRole` | Named authority role, required for approval and activation records. |
| `requestId` | Unique identifier for request correlation, required. |

Every proposal, approval, release, memory, knowledge, fine-tuning, MCP, routing,
and audit record must carry or reference a tenant/workspace boundary. Discovery
must not imply authorization.

## Separation of duties

1. Plus may prepare, validate, sign, and reference candidate state.
2. Management retains routing authority and must validate an activation request.
3. Human approval remains external; Plus records its exact proposal-bound decision, and immutable release signatures remain separate from Judge approval.
4. Judge evidence does not authorize implementation or activation.
5. Credentials, fine-tuning artifacts, and memory content are excluded from routing
   and proposal contracts.

Management may not create a proposal or own its approval-state transition.
Plus may prepare and record a proposal approval decision but may never grant
human approval itself. Validated live application and restore evidence belongs to
Management; this boundary adds no live activation behavior.

