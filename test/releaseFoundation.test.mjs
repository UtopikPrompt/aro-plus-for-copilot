import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  canonicalJson,
  createCanaryCohort,
  createDriftRecord,
  createKillSwitchState,
  createRevalidationSchedule,
  createSignedReleaseBundle,
  createSnapshotLineage,
  createTelemetryRecord,
  operationBlockedByKillSwitch,
  transitionKillSwitchState,
  transitionReleaseState,
} from "../src/releaseFoundation.mjs";
import { createPhase6ReleaseFixtures } from "./fixtures/phase6ReleaseFixtures.mjs";

test("Phase 6 fixtures are immutable and candidate-only", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.equal(fixtures.release.state, "signed");
  assert.equal(fixtures.release.activationAuthority, "Aro Management");
  assert.equal(fixtures.release.liveMutation, false);
  assert.equal(fixtures.rollback.liveMutation, false);
  assert.ok(Object.isFrozen(fixtures.release));
  assert.ok(Object.isFrozen(fixtures.release.signature));
  assert.throws(() => {
    fixtures.release.state = "executed";
  }, TypeError);
});

test("release and snapshot lineage are checksum bound", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.match(fixtures.release.payloadDigest, /^[a-f0-9]{64}$/);
  assert.match(fixtures.release.bundleChecksum, /^[a-f0-9]{64}$/);
  assert.deepEqual(fixtures.snapshot.lineage, ["snapshot-base", "snapshot-000"]);
  assert.notEqual(fixtures.snapshot.lineageChecksum, fixtures.snapshot.contentsChecksum);
  assert.throws(() => createSnapshotLineage({
    ...fixtures.snapshot,
    snapshotId: "snapshot-001",
    previousSnapshot: { ...fixtures.snapshot.previousSnapshot },
    lineage: ["snapshot-base", "snapshot-000", "snapshot-base"],
  }), /lineage/);
});

test("release state only supports non-activating terminal transitions", () => {
  const fixtures = createPhase6ReleaseFixtures();
  const revoked = transitionReleaseState(fixtures.release, "revoked", {
    tenantId: fixtures.release.tenantId,
    workspaceId: fixtures.release.workspaceId,
    environmentId: fixtures.release.environmentId,
    actorId: fixtures.release.actorId,
    actorRole: "evolution-producer",
    requestId: "revocation-001",
  });
  assert.equal(revoked.state, "revoked");
  assert.equal(revoked.liveMutation, false);
  assert.equal(revoked.signature, undefined);
  assert.equal(revoked.originalSignature.signatureRef, fixtures.release.signature.signatureRef);
  assert.match(revoked.payloadDigest, /^[a-f0-9]{64}$/);
  const { bundleChecksum, ...terminalPayload } = revoked;
  assert.equal(
    createHash("sha256").update(canonicalJson(terminalPayload)).digest("hex"),
    bundleChecksum,
  );
  assert.throws(
    () => transitionReleaseState(fixtures.release, "executed", fixtures.release),
    /Unsupported/,
  );
  assert.throws(
    () => transitionReleaseState(
      { ...fixtures.release, diffRef: "audit://diff/tampered" },
      "revoked",
      fixtures.release,
    ),
    /integrity failed/,
  );
});

test("kill switch blocks every named path without runtime mutation", () => {
  const fixtures = createPhase6ReleaseFixtures();
  const issuedAt = "2026-12-19T20:11:00.000Z";
  const payload = {
    contractVersion: fixtures.killSwitch.contractVersion,
    tenantId: fixtures.killSwitch.tenantId,
    workspaceId: fixtures.killSwitch.workspaceId,
    environmentId: fixtures.killSwitch.environmentId,
    actorId: fixtures.killSwitch.actorId,
    actorRole: fixtures.killSwitch.actorRole,
    requestId: "kill-switch-002",
    authority: fixtures.killSwitch.authority,
    activated: true,
    stops: fixtures.killSwitch.stops,
    revision: fixtures.killSwitch.revision + 1,
    issuedAt,
    liveMutation: false,
  };
  const active = transitionKillSwitchState(fixtures.killSwitch, true, {
    tenantId: fixtures.killSwitch.tenantId,
    workspaceId: fixtures.killSwitch.workspaceId,
    environmentId: fixtures.killSwitch.environmentId,
    actorId: "safety-operator-001",
    actorRole: "safety-operator",
    requestId: "kill-switch-002",
    issuedAt,
    signature: {
      owner: "Safety Operator",
      backend: "safety-operator-signature-verifier",
      state: "signed",
      algorithm: "fixture-kill-switch-signature-v1",
      keyId: "kill-switch-key-v1",
      signatureRef: "audit://signature/kill-switch-001",
      value: "fixture-kill-switch-signature-001",
      payloadDigest: createHash("sha256")
        .update(canonicalJson(payload))
        .digest("hex"),
      signedAt: issuedAt,
    },
  });
  assert.equal(active.liveMutation, false);
  for (const path of active.stops) {
    assert.equal(operationBlockedByKillSwitch(active, path), true);
  }
  assert.equal(operationBlockedByKillSwitch(active, "routing_dispatch"), false);
  assert.throws(() => createKillSwitchState({
    ...fixtures.killSwitch,
    activated: "true",
  }), /explicit boolean/);
  assert.throws(() => transitionKillSwitchState(
    fixtures.killSwitch, 1, fixtures.killSwitch,
  ), /explicit boolean/);
});

test("signature evidence must bind the canonical release digest", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.throws(
    () => createSignedReleaseBundle({
      tenantId: fixtures.release.tenantId,
      workspaceId: fixtures.release.workspaceId,
      environmentId: fixtures.release.environmentId,
      actorId: fixtures.release.actorId,
      actorRole: fixtures.release.actorRole,
      requestId: fixtures.release.requestId,
      releaseId: fixtures.release.releaseId,
      diffRef: fixtures.release.diffRef,
      artifactRefs: fixtures.release.artifactRefs,
      sourceCommitRefs: fixtures.release.sourceCommitRefs,
      proposalIds: fixtures.release.proposalIds,
      previousSnapshot: fixtures.release.previousSnapshot,
      authorization: fixtures.release.authorization,
      signature: { ...fixtures.release.signature, payloadDigest: "0".repeat(64) },
    }),
    /payloadDigest/,
  );
  assert.throws(
    () => createSignedReleaseBundle({
      tenantId: fixtures.release.tenantId,
      workspaceId: fixtures.release.workspaceId,
      environmentId: fixtures.release.environmentId,
      actorId: fixtures.release.actorId,
      actorRole: fixtures.release.actorRole,
      requestId: fixtures.release.requestId,
      releaseId: fixtures.release.releaseId,
      diffRef: fixtures.release.diffRef,
      artifactRefs: fixtures.release.artifactRefs,
      sourceCommitRefs: fixtures.release.sourceCommitRefs,
      proposalIds: fixtures.release.proposalIds,
      previousSnapshot: fixtures.release.previousSnapshot,
      authorization: {
        ...fixtures.release.authorization,
        previousSnapshot: {
          snapshotId: fixtures.release.previousSnapshot.snapshotId,
          checksum: fixtures.release.previousSnapshot.checksum,
        },
      },
      signature: fixtures.release.signature,
    }),
    /complete previous snapshot/,
  );
});

test("telemetry rejects raw or arbitrary sensitive observations", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.throws(() => createTelemetryRecord({
    ...fixtures.release,
    resourceId: "agent:Aro",
    observedAt: "2026-12-19T20:10:00.000Z",
    metrics: { rawMemory: "secret memory", credential: "TOKEN" },
  }), /at least one observation/);
});

test("cohort, drift, and revalidation remain candidate-only evidence", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.equal(fixtures.cohort.selection, "100");
  assert.equal(fixtures.cohort.durationHours, 24);
  assert.equal(fixtures.cohort.manualExpansion, true);
  assert.equal(fixtures.cohort.automaticPromotion, false);
  assert.equal(fixtures.cohort.liveMutation, false);
  assert.equal(fixtures.drift.state, "within_threshold");
  assert.equal(fixtures.drift.liveMutation, false);
  assert.equal(fixtures.revalidation.intervalDays, 30);
  assert.equal(fixtures.revalidation.automatic, false);
  assert.equal(fixtures.revalidation.liveMutation, false);
  assert.throws(() => createCanaryCohort({
    ...fixtures.cohort,
    selection: "50-percent",
  }), /Cohort selection/);
  assert.throws(() => createDriftRecord({
    ...fixtures.drift,
    state: "critical",
  }), /Unsupported drift state/);
  assert.throws(() => createRevalidationSchedule({
    ...fixtures.revalidation,
    automatic: true,
  }), /Automatic revalidation/);
});
