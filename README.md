# Aro Evolution for Copilot

Aro Evolution is the governed evolution repository for proposals, candidate
releases, future MCP/memory services, knowledge exchange, fine-tuning
candidates, and reversible activation evidence. Aro Management retains live
routing, dispatch, Judge, approval, activation, and rollback authority.

**Status:** Phase 1 contracts are complete. Phase 3 adds governed proposal
records and explicit state transitions only; it does not implement MCP, memory,
fine-tuning, activation, publication, live mutation, or proposal application.
Proposal records remain non-authoritative and Evolution never dispatches workers
or changes live routing.

**Phase 4 status:** Isolated MCP and workspace-memory foundations are
implemented in contract-only modules. MCP remains default-deny and memory
remains tenant/workspace scoped with no default persistence. These foundations
are not activated and do not perform live routing or external network calls.
The MCP module is lazy-catalog, bounded, and audit-only for network execution.

**Phase 5 status:** Sanitized knowledge exchange and fine-tuning candidate
foundations are candidate-only. Knowledge is opt-in, redacted, exact-scope,
withdrawable, and cache-invalidated. Fine-tuning candidates retain passing
baseline/held-out lineage but cannot execute training, promote, publish, sign,
deploy, or mutate live routing.

**Phase 6 status:** Immutable release, snapshot lineage, canary, telemetry,
drift, revalidation, and kill-switch candidate foundations are implemented.
Evolution never signs with live key material, activates routing, publishes,
deploys, or rolls back production state. Management owns activation and
restoration authority; cryptographic verification remains injectable and
candidate-only.

**Phase 7 status:** A controlled, fixture-only P0-P6 NO-GO rehearsal is present
in `src/phase7Readiness.mjs`. It is permanently blocked, has zero
auto-promotion, and keeps `executionRequested`, `liveMutation`, and `activation`
false. It performs no real source call, key access, network operation, signing,
package build, extension call, rollback, or activation. See
`docs/phase-7-readiness-package.md` and `docs/phase-7-evidence.md`.

## Provider API

The extension activates only when one of its seven contributed commands is
invoked. Its frozen CommonJS provider API is version `1.0.0`, with exactly
major version `1` supported. `getProviderInfo()` returns immutable provider
metadata, and `listProposals()` returns a discriminated `NO_DATA` or `READY`
result. Proposal results are cloned, frozen, limited to five records, and
whitelisted to `id`, `state`, and `risk`.

Direct proposal-list helper calls reject malformed input. The
`aro-evolution.inspectProposals` command converts a missing or non-array
argument into a safe `NO_DATA` result. The provider performs no writes,
external calls, extension-storage access, webview rendering, activation, or
persistence and has no Aro Management dependency. Consumers must fail closed on
unsupported provider major versions.

## P1 extension shell

P1 adds a CommonJS `0.1.0` VS Code inspection shell with exactly three read-only
commands. VS Code command activation only registers the shell; Evolution
remains permanently operationally inactive. Provider proposal inspection is
bounded to five records, invalid direct-helper input is rejected, and no runtime
integration with Aro Management, write, migration, repair, external call,
persistence, or activation is provided. See
`docs/p1-extension-shell.md` for the complete boundary.

## P2 command boundary

P2 adds four default-disabled, version `1.0.0` validation-only commands beside
the P1 commands: command-boundary validation, compatibility validation,
proposal-readiness inspection, and failure-disposition inspection. Identity is
structural only (`identityVerified:false`); no key, MFA, session, secret, or
independent identity is resolved. Every response preserves the baseline and
declares `mutation:false` and `activationAllowed:false`.

The boundary rejects unknown fields and inconsistent scope, actor, role,
request, idempotency, evidence, target, expiry, and nonce data. Replay is
bounded to process memory, so restart loss is accepted; this shell remains
read-only and permanently operationally inactive. See
`docs/p2-command-boundary.md` and its exact mirror in Aro Management.

## P5 MCP sandbox contracts

P5 adds source-only MCP sandbox contracts and refactors the broker to use
explicit sandbox and secret-resolver adapters. Caller-injected execution is
forbidden; defaults are disabled/unavailable; requests, TLS, scope, allowlists,
timeouts, output, and memory are bounded; and cleanup is completed before any
categorical result is returned. Raw secrets, adapter output, and exception
details cannot cross the boundary.

The implementation declares no real filesystem isolation, process control,
network access, or production secret-provider access. Tests use deterministic
in-memory fixtures and do not invoke MCP, external services, credentials, a
container, or a child process. The `.mjs` source and fixtures remain excluded
from the VSIX. See `docs/p5-mcp-sandbox-contracts.md`.