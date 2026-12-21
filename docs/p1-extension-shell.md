# P1 Extension Shell

> **Historical framing:** This P1 document describes the Plus-era shell
> contract retained for compatibility and evidence. Aro Plus is now the active
> standalone adaptive harness; this historical shell boundary does not grant
> Plus current ownership or authority.

The `0.1.0` extension is a CommonJS, read-only inspection shell. VS Code
activates the extension only for one of its seven contributed commands. Command
activation is deliberately different from Plus operational activation:
the shell remains permanently operationally inactive.

## Commands

- `aro-plus.showStatus` returns immutable shell state.
- `aro-plus.inspectProposals` returns a frozen provider snapshot of at
  most five supplied proposal records. The command returns `NO_DATA` for a
  missing or non-array argument; direct provider helper calls reject malformed
  input.
- `aro-plus.runHealthCheck` reports P0 governance bindings and negative
  capability assertions.

All commands are read-only. They perform no write, migration, repair, proposal
transition, routing, dispatch, persistence, network, child-process, MCP,
memory, knowledge, training, deployment, or publication operation. The shell
does not import or call Aro Management and does not use VS Code memento storage.

The P0 governance modules remain unchanged. Proposal validation binds to
`src/proposalRecords.mjs`; authority and integration documents remain explicit
read-only evidence. Any proposal beyond the five-record inspection bound is
omitted, not persisted.

This package is not an operational activation, Marketplace publication, or
release approval. Packaging exists only to verify the exact extension shell.
