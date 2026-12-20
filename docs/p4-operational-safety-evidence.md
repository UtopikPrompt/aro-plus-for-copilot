# P4 Operational Safety Evidence

The P4 evidence producers are pure, in-memory candidate records. They do not
contact a network, scheduler, store, signer, runtime, or control plane.
Every record is deeply frozen, checksum-bound where applicable, exactly
tenant/workspace/environment scoped, and has `liveMutation: false`.

## Policy

`createReleaseSafetyPolicy` requires every safety threshold explicitly:

- `minSampleCount`
- `maxErrorDelta`
- `maxErrorRate`
- `minPassDelta`
- `minPassRate`
- `maxLatencyMs`
- `maxDrift`

The module supplies no production threshold defaults. The immutable policy
reference is bound to a SHA-256 record checksum, which telemetry, drift, and
canary evidence carry as `policyChecksum`.

## Telemetry and drift

Telemetry binds the release, resource, exact observation window, observed and
baseline aggregate metrics, source, evidence, baseline, and policy references
and checksums. Its assessment derives every required gate from the supplied
policy; arbitrary metrics and secret-bearing fields are rejected.

Drift records bind baseline and candidate references/checksums to a score,
policy threshold, and `within_threshold` or `drift` assessment. A mismatch in
policy scope or integrity fails closed.

## Manual decisions

Revalidation is an immutable `revalidation_required` schedule/decision with the
existing 30-day interval. Automatic revalidation is prohibited.

Canary evidence has the existing 24-hour duration and manual expansion. A
baseline reference, all gate results, and policy binding are mandatory. Passing
evidence can only claim `expansion_evidence_eligible`; it never claims
activation or promotion. Expansion, promotion, and activation execution are
not requested by the record.

## Kill switch

Signed, revisioned kill-switch candidate evidence preserves the exact
tenant/workspace/environment scope, complete stop path set, 300-second maximum
age, and issuance-bound signature digest. `verificationAuthority` is `null`:
the producer creates evidence only and performs no signature verification.
Changing or checking this evidence does not mutate a live control.

All producers reject unknown fields, missing policy/threshold inputs, invalid
digests, secret-bearing content, promotion requests, and live mutation. No
runtime, package, extension, or command wiring is part of this scope.
