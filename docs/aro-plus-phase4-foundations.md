# Aro Plus Phase 4 Foundations

> **Historical framing:** This document records Plus-era foundation
> contracts retained for compatibility and evidence. Aro Plus is now the active
> standalone adaptive harness; this historical contract does not grant
> Plus current ownership or authority.

**Contract status:** Phase 4 foundations, non-activated

These in-repository modules provide the isolated MCP broker and workspace
memory foundations required for later controlled implementation. They are not
live MCP servers, memory databases, routing integrations, or activation paths.

## MCP broker

The MCP broker is default-deny. Its allowlist starts empty, and a call must match
the exact tenant, workspace, server, tool, and transport. Credentials are
accepted only as opaque `secret-ref:` references; proposal and memory records
must never contain credentials or raw secret values.

The foundation policy is:

- timeout: 30 seconds
- retries: 2
- concurrency: 4
- preferred transports: stdio and loopback
- network transport: TLS required, loopback destination allowlisting, no inbound listener
- complete call and outcome audit
- correlated actor/request envelopes
- lazy, allowlist-only catalog resource metadata
- arguments referenced only through immutable `audit://` refs

Network execution is not performed by this module. Callers provide an injected,
test-only execution function; no broker method opens a listener or makes an
external network request.

The MCP module rejects unsupported actor roles, cross-scope calls, duplicate or
ambiguous allowlist entries, non-loopback loopback destinations, raw argument
payloads, inbound listener declarations, and policy values above the fixed
bounds. Audits record the correlated tenant, workspace, actor, request, server,
tool, transport, argument reference, attempt/outcome, and timeout; they never
record secret values or raw arguments.

## Workspace memory

Memory is isolated by exact tenant and workspace scope. The default persistence
mode is `none`; session-end transient behavior clears records and cache entries.
The default TTL is 30 days. Consent and provenance must be audit references.
Writes redact obvious credential and private-key patterns before storage.

The lifecycle supports retrieval, provenance-linked cache entries, export,
deletion, expiration, cache invalidation, and session-end forgetting. Cross-
tenant or cross-workspace operations fail closed. No memory record is executable
and no memory operation activates routing or MCP behavior.

Every memory write and lifecycle operation carries a correlated Plus
memory actor, tenant, workspace, and request envelope. Records are bounded to
the 30-day default and may only reduce TTL. Withdrawal and deletion remove
active/cache state, cache invalidation requires exact scope, and export contains
redacted records only. Persistence remains disabled and session-end clearing
remains the transient default.

## Failure and authority boundaries

An MCP or memory failure does not dispatch workers, alter routing, approve
releases, or activate Plus state. Management retains live routing and
activation authority. Plus retains proposal, broker, memory, and audit state
only.
