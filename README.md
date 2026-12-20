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

**Phase 7 status:** Complete candidate-readiness packaging is present in
`docs/phase-7-readiness-package.md` and `docs/phase-7-evidence.md`. It combines
migration/retirement, ownership, provenance, and safe in-memory rollback/
kill-switch rehearsal without live activation or external effect. Overall
production activation remains NO-GO. `@SteeveGL` has recorded
conversation-attributed release-package approval for the candidate Phase 1-7
scope; live production activation remains separately unauthorized.

## P1 extension shell

P1 adds a CommonJS `0.1.0` VS Code inspection shell with exactly three read-only
commands. VS Code startup activation only registers those commands; Evolution
remains permanently operationally inactive. Proposal inspection is bounded to
five records, invalid proposals are logically quarantined, and no runtime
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