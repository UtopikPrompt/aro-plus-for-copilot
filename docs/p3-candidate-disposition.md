# P3 Candidate Disposition Evidence

> **Historical framing:** This P3 document records Plus-era candidate
> dispositions retained for compatibility and evidence. Aro Plus is now the
> active standalone adaptive harness; this historical evidence does not grant
> Plus current ownership or authority.

Plus produces candidate disposition records only. It does not activate,
execute, publish, route, restore, train, sign through a network, or otherwise
mutate a live system.

## Record contract

`createCandidateDisposition(input)` creates one immutable, checksum-bound
`eligible` record. A record must name contract version `1.0.0`, the canonical
tenant/workspace/environment scope, Plus producer actor and request
identity, release ID and its payload and bundle checksums, and the previous
snapshot identity, content checksum, and lineage checksum. Every appended
decision requires an immutable audit decision reference, rationale, and
timestamp.

`state` and `disposition` are always identical. The only values are:

```text
eligible -> rejected -> superseded -> withdrawn
```

Transitions are forward-only. Skips, backward movement, terminal re-entry, and
tampered record checksums are rejected. `transitionCandidateDisposition` first
verifies integrity and exact scope, then returns a new deeply frozen record with
one appended decision entry. Neither the prior record nor its history is
mutated.

`recordChecksum` is the SHA-256 digest of the canonical record body, excluding
the checksum field. Release `payloadDigest` and `bundleChecksum` remain the exact
opaque checksums produced for the candidate release.

## Authority boundary

Every disposition record fixes:

```json
{
  "activationAuthority": "Aro Management",
  "executionRequested": false,
  "liveMutation": false
}
```

The disposition vocabulary does not contain activation, execution, rollback, or
recovery authority. Plus only produces append-only candidate evidence for
an independently governed Management decision. No runtime caller, command,
package, extension, signer, network, storage, MCP, training, or execution path
is added by this contract.
