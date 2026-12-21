# Aro Plus Phase 5 Foundations

> **Historical framing:** This document records Plus-era foundation
> contracts retained for compatibility and evidence. Aro Plus is now the active
> standalone adaptive harness; this historical contract does not grant
> Plus current ownership or authority.

**Contract status:** Candidate-only; no promotion, execution, or activation.

## Knowledge exchange

Knowledge exchange is opt-in and tenant/workspace scoped. Records contain
classification, audit provenance, source abstention, withdrawal, and cache
invalidation references. Raw source content, secret-bearing content, memory
payloads, fine-tuning payloads, live-routing content, and activation intent are
not accepted. Candidate records require a correlated
`plus-knowledge` actor and request envelope. PII and identifier-bearing
source text is redacted before sharing and the original content is not retained
in the knowledge record.
Token assignments such as `token=abc123` are redacted, duplicate knowledge
IDs are rejected, and withdrawal removes all same-scope records with the
matching source while preserving records from other sources.

## Fine-tuning candidates

Fine-tuning candidates require isolated tenant/workspace ownership, a SHA-256
dataset checksum, consent, dataset-manifest, baseline, held-out, and optional
artifact audit references. Candidates remain `inactive`, with the kill switch
`armed`, promotion disabled, and live-routing mutation disabled.
Creation requires a correlated `plus-fine-tuning` actor/request envelope,
explicit baseline and held-out pass results, and an exact tenant allowlist.
The Phase 5 input schemas reject unsupported, training, publishing, promotion,
activation, and other extra fields; required audit evidence and evaluation
refs must be non-empty.

The kill-switch operation changes only candidate state to inactive and stops
promotion and live-routing mutation. It does not execute training or create,
sign, publish, deploy, or activate a model.

## Explicit exclusions

This foundation does not:

- execute fine-tuning;
- promote or sign a candidate;
- publish or deploy a model;
- activate MCP or memory capabilities;
- mutate live routing;
- perform external network operations;
- create retro-compatibility or legacy fallback paths.
