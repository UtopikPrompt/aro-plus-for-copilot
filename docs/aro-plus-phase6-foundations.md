# Aro Plus Phase 6 Candidate Foundations

> **Historical framing:** This document records Plus-era foundation
> contracts retained for compatibility and evidence. Aro Plus is now the active
> standalone adaptive harness; this historical contract does not grant
> Plus current ownership or authority.

**Contract status:** Candidate-only; validation and state production only. No
activation, rollback execution, publication, commit, push, or live mutation.

## Plus-owned artifacts

Plus produces immutable, checksum-bound signed release bundle records,
snapshot lineage, canary cohort records, privacy-minimized telemetry, drift
observations, explicit revalidation schedules, and kill-switch state. A release
bundle may bind activation and rollback evidence supplied by Management, but
Plus does not create activation requests or own rollback authority. Every
record is tenant/workspace scoped and references immutable evidence. This
foundation does not contact a KMS/HSM, network service, or runtime.

Snapshot content and ancestry identities are checksum-bound together, and the
signed release binds the selected previous snapshot's content/lineage checksums
and producer identity. Telemetry is restricted to an aggregate metric allowlist
and does not accept arbitrary nested or raw content. Terminal release states
retain prior signed evidence explicitly without claiming the new state is
signed.

Signature values and key references are opaque contract evidence. Cryptographic
verification is supplied by an injectable verifier in Aro Management. Plus
does not contain a trust registry, key material, or runtime activation authority.
The signed immutable release binds the complete authorization payload, and a
separate human approval signature reference covers the exact activation envelope.

## State and kill-switch behavior

Pure state producers support signed-release revocation/supersession and
immutable snapshot checksum verification. The Safety Operator kill-switch state
blocks proposal activation, canary expansion, fine-tuning promotion, MCP
activation, cross-workspace retrieval, automatic or scheduled revalidation, and
rollback. Changing this state records a candidate control decision only; it does
not mutate a live system.

## Separate execution gate

Aro Management alone may produce or validate a complete activation or rollback
contract.
`executionRequested` and `liveMutation` remain false in this foundation.
Producing an `executed` or `rolled_back` state is not exposed. Live activation or
restoration wiring requires separate implementation authorization, operational
identity, execution controls, and a separately approved release gate.

No runtime wiring in this phase invokes activation, publication, rollback,
deployment, MCP activation, memory promotion, training, retro-compatibility, or
legacy fallback behavior.
