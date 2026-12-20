# P5 MCP Sandbox Contracts

P5 refactors the source-only MCP broker around explicit sandbox and resolver
interfaces. The modules and deterministic fixtures remain excluded from the
VSIX by the existing `src/*.mjs` and `test/**` rules.

## Boundaries

- Caller requests cannot inject an execution callback.
- Missing adapters are unavailable and sandboxing remains disabled by default.
- Scope, request identity, transport, TLS, allowlist, references, and policy
  fields are exact and fail closed.
- Policy bounds are a single cleanup-complete attempt, a 30-second maximum
  timeout, four concurrent calls, no returned output, and bounded memory.
- Raw secrets, outputs, adapter exceptions, and resolver exceptions never
  leave the broker. Audit records contain categorical event, outcome, and
  reason values only.
- A resolver supplies an opaque secret handle. The adapter receives that
  handle and an abort signal, but never a caller-provided callback.
- Every acquired execution is terminated and released once in `finally`.
  Resolver handles are released once. Timeout aborts first and does not retry
  before cleanup.

## Explicit exclusions

Sandbox capability declarations require all of the following to remain false:

- `realFilesystemIsolation`
- `process`
- `network`
- `productionSecretProvider`

P5 does not spawn a child process, create a container, open a network
connection, access a production secret provider, expose credentials, or
activate MCP. The tests use deterministic in-memory termination state only.
