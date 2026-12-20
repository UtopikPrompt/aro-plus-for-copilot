# Aro Evolution Phase 5 Foundations

**Contract status:** Candidate-only; no promotion, execution, or activation.

## Knowledge exchange

Knowledge exchange is opt-in and tenant/workspace scoped. Records contain
classification, audit provenance, source abstention, withdrawal, and cache
invalidation references. Raw source content, secret-bearing content, memory
payloads, fine-tuning payloads, live-routing content, and activation intent are
not accepted.

## Fine-tuning candidates

Fine-tuning candidates require isolated tenant/workspace ownership, a SHA-256
dataset checksum, consent, dataset-manifest, baseline, held-out, and optional
artifact audit references. Candidates remain `inactive`, with the kill switch
`armed`, promotion disabled, and live-routing mutation disabled.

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
