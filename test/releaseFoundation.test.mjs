import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  canonicalJson,
  createCandidateDisposition,
  createCanaryCohort,
  createDriftRecord,
  createKillSwitchState,
  createReleaseSafetyPolicy,
  createRevalidationSchedule,
  createSignedReleaseBundle,
  createSnapshotLineage,
  createTelemetryRecord,
  operationBlockedByKillSwitch,
  transitionCandidateDisposition,
  transitionKillSwitchState,
  transitionReleaseState,
} from "../src/releaseFoundation.mjs";
import { createPhase6ReleaseFixtures } from "./fixtures/phase6ReleaseFixtures.mjs";

function telemetryInput(fixtures) {
  return {
    tenantId: fixtures.telemetry.tenantId,
    workspaceId: fixtures.telemetry.workspaceId,
    environmentId: fixtures.telemetry.environmentId,
    actorId: fixtures.telemetry.actorId,
    actorRole: fixtures.telemetry.actorRole,
    requestId: fixtures.telemetry.requestId,
    releaseId: fixtures.telemetry.releaseId,
    resourceId: fixtures.telemetry.resourceId,
    window: { ...fixtures.telemetry.window },
    observed: { ...fixtures.telemetry.observed },
    baseline: {
      sampleCount: 120,
      errorRate: 0.012,
      passRate: 0.98,
      latencyMs: 14,
      driftScore: 0.01,
    },
    sourceRef: fixtures.telemetry.sourceRef,
    sourceChecksum: fixtures.telemetry.sourceChecksum,
    evidenceRef: fixtures.telemetry.evidenceRef,
    evidenceChecksum: fixtures.telemetry.evidenceChecksum,
    baselineRef: fixtures.telemetry.baselineRef,
    baselineChecksum: fixtures.telemetry.baselineChecksum,
    policy: fixtures.policy,
  };
}

test("Phase 6 fixtures are immutable and candidate-only", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.equal(fixtures.release.state, "signed");
  assert.equal(fixtures.release.activationAuthority, "Aro Management");
  assert.equal(fixtures.release.liveMutation, false);
  assert.equal(fixtures.rollback.liveMutation, false);
  assert.ok(Object.isFrozen(fixtures.release));
  assert.ok(Object.isFrozen(fixtures.release.signature));
  assert.equal(fixtures.candidateDisposition.state, "eligible");
  assert.equal(
    fixtures.candidateDisposition.decisionRef,
    fixtures.candidateDisposition.records[0].decisionRef,
  );
  assert.equal(fixtures.candidateDisposition.activationAuthority, "Aro Management");
  assert.equal(fixtures.candidateDisposition.executionRequested, false);
  assert.equal(fixtures.candidateDisposition.liveMutation, false);
  assert.ok(Object.isFrozen(fixtures.candidateDisposition));
  assert.throws(() => {
    fixtures.release.state = "executed";
  }, TypeError);
});

test("candidate dispositions append immutable forward-only evidence", () => {
  const fixtures = createPhase6ReleaseFixtures();
  const original = fixtures.candidateDisposition;
  const rejected = transitionCandidateDisposition(original, "rejected", {
    tenantId: original.tenantId,
    workspaceId: original.workspaceId,
    environmentId: original.environmentId,
    actorId: "evolution-producer-002",
    actorRole: "evolution-producer",
    requestId: "disposition-request-002",
    decisionRef: "audit://decision/candidate-release-001/rejected",
    rationale: "Candidate evidence does not satisfy the release gate.",
    timestamp: "2026-12-19T20:07:00.000Z",
  });
  const superseded = transitionCandidateDisposition(rejected, "superseded", {
    ...rejected,
    actorId: "evolution-producer-003",
    requestId: "disposition-request-003",
    decisionRef: "audit://decision/candidate-release-001/superseded",
    rationale: "A later candidate replaced this release.",
    timestamp: "2026-12-19T20:08:00.000Z",
  });
  const withdrawn = transitionCandidateDisposition(superseded, "withdrawn", {
    ...superseded,
    actorId: "evolution-producer-004",
    requestId: "disposition-request-004",
    decisionRef: "audit://decision/candidate-release-001/withdrawn",
    rationale: "The superseded candidate evidence is withdrawn.",
    timestamp: "2026-12-19T20:09:00.000Z",
  });
  assert.equal(original.state, "eligible");
  assert.equal(original.records.length, 1);
  assert.equal(withdrawn.disposition, "withdrawn");
  assert.equal(withdrawn.decisionRef, "audit://decision/candidate-release-001/withdrawn");
  assert.equal(withdrawn.records.length, 4);
  assert.deepEqual(withdrawn.records.map(({ state }) => state), [
    "eligible", "rejected", "superseded", "withdrawn",
  ]);
  assert.ok(Object.isFrozen(withdrawn.records));
  assert.ok(Object.isFrozen(withdrawn.records[3]));
  assert.throws(() => transitionCandidateDisposition(
    original, "superseded", original,
  ), /skipped or moved backward/);
  assert.throws(() => transitionCandidateDisposition(
    rejected, "eligible", rejected,
  ), /skipped or moved backward/);
  assert.throws(() => transitionCandidateDisposition(
    { ...original, rationale: "tampered" }, "rejected", original,
  ), /integrity failed/);
  assert.throws(() => transitionCandidateDisposition(original, "rejected", {
    ...original,
    tenantId: "tenant.other",
  }), /scope mismatch/);
});

test("candidate disposition requires exact release and snapshot evidence", () => {
  const fixtures = createPhase6ReleaseFixtures();
  const valid = fixtures.candidateDisposition;
  assert.throws(() => createCandidateDisposition({
    ...valid,
    contractVersion: "1.1.0",
  }), /contractVersion/);
  assert.throws(() => createCandidateDisposition({
    ...valid,
    previousSnapshot: {
      ...valid.previousSnapshot,
      lineageChecksum: "not-a-checksum",
    },
    decisionRef: valid.records[0].decisionRef,
    rationale: valid.records[0].rationale,
    timestamp: valid.records[0].timestamp,
  }), /content, and lineage checksums/);
  assert.throws(() => createCandidateDisposition({
    ...valid,
    executionRequested: true,
  }), /may not request execution/);
  assert.equal(valid.records[0].decisionRef, "audit://decision/candidate-release-001");
  assert.match(valid.recordChecksum, /^[a-f0-9]{64}$/);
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
    recordType: fixtures.killSwitch.recordType,
    authority: fixtures.killSwitch.authority,
    activated: true,
    stops: fixtures.killSwitch.stops,
    revision: fixtures.killSwitch.revision + 1,
    issuedAt,
    maxAgeSeconds: 300,
    policyRef: fixtures.policy.policyRef,
    policyChecksum: fixtures.policy.policyChecksum,
    verificationAuthority: null,
    promotionRequested: false,
    selfPromotion: false,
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
    policy: fixtures.policy,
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
  assert.equal(active.maxAgeSeconds, 300);
  assert.equal(active.verificationAuthority, null);
  for (const path of active.stops) {
    assert.equal(operationBlockedByKillSwitch(active, path), true);
  }
  assert.equal(operationBlockedByKillSwitch(active, "routing_dispatch"), false);
  assert.throws(() => createKillSwitchState({
    tenantId: fixtures.killSwitch.tenantId,
    workspaceId: fixtures.killSwitch.workspaceId,
    environmentId: fixtures.killSwitch.environmentId,
    actorId: fixtures.killSwitch.actorId,
    actorRole: fixtures.killSwitch.actorRole,
    requestId: fixtures.killSwitch.requestId,
    revision: fixtures.killSwitch.revision,
    issuedAt: fixtures.killSwitch.issuedAt,
    maxAgeSeconds: fixtures.killSwitch.maxAgeSeconds,
    policy: fixtures.policy,
    signature: fixtures.killSwitch.signature,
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

test("telemetry rejects unknown metrics and sensitive observations", () => {
  const fixtures = createPhase6ReleaseFixtures();
  const validInput = telemetryInput(fixtures);
  assert.throws(() => createTelemetryRecord({
    ...validInput,
    observed: { ...validInput.observed, rawMemory: "secret memory" },
  }), /unknown field/);
  assert.throws(() => createTelemetryRecord({
    ...validInput,
    evidenceRef: "audit://evidence/credential=TOKEN",
  }), /secret-bearing/);
  assert.throws(() => createTelemetryRecord({
    ...validInput,
    policy: {
      ...fixtures.policy,
      policyChecksum: "0".repeat(64),
    },
  }), /checksum mismatch/);
});

test("policy, cohort, drift, and revalidation remain candidate-only evidence", () => {
  const fixtures = createPhase6ReleaseFixtures();
  assert.deepEqual(Object.keys(fixtures.policy.thresholds), [
    "minSampleCount", "maxErrorDelta", "maxErrorRate", "minPassDelta",
    "minPassRate", "maxLatencyMs", "maxDrift",
  ]);
  assert.match(fixtures.policy.policyChecksum, /^[a-f0-9]{64}$/);
  assert.ok(Object.isFrozen(fixtures.policy));
  assert.equal(fixtures.cohort.selection, "100");
  assert.equal(fixtures.cohort.durationHours, 24);
  assert.equal(fixtures.cohort.manualExpansion, true);
  assert.equal(fixtures.cohort.automaticPromotion, false);
  assert.equal(fixtures.cohort.decision, "expansion_evidence_eligible");
  assert.equal(fixtures.cohort.promotionRequested, false);
  assert.equal(fixtures.cohort.baselineRef, "audit://baseline/release-001");
  assert.equal(fixtures.cohort.liveMutation, false);
  assert.equal(fixtures.drift.assessment, "within_threshold");
  assert.equal(fixtures.drift.liveMutation, false);
  assert.equal(fixtures.revalidation.intervalDays, 30);
  assert.equal(fixtures.revalidation.automatic, false);
  assert.equal(fixtures.revalidation.decision, "revalidation_required");
  assert.equal(fixtures.revalidation.liveMutation, false);
  assert.equal(fixtures.telemetry.assessment.decision, "eligible");
  assert.deepEqual(
    Object.values(fixtures.telemetry.assessment.gateResults),
    [true, true, true, true, true, true, true],
  );
  assert.throws(() => createCanaryCohort({
    ...Object.fromEntries(Object.entries(fixtures.cohort).filter(([key]) =>
      ![
        "contractVersion", "recordType", "manualExpansion", "automaticExpansion",
        "policyRef", "policyChecksum", "decision", "activationRequested",
        "promotionRequested", "selfPromotion", "automaticPromotion",
        "liveMutation", "recordChecksum",
      ].includes(key))),
    policy: fixtures.policy,
    selection: "50-percent",
  }), /Cohort selection/);
  assert.throws(() => createDriftRecord({
    tenantId: fixtures.drift.tenantId,
    workspaceId: fixtures.drift.workspaceId,
    environmentId: fixtures.drift.environmentId,
    actorId: fixtures.drift.actorId,
    actorRole: fixtures.drift.actorRole,
    requestId: fixtures.drift.requestId,
    releaseId: fixtures.drift.releaseId,
    resourceId: fixtures.drift.resourceId,
    baselineRef: fixtures.drift.baselineRef,
    baselineChecksum: fixtures.drift.baselineChecksum,
    candidateRef: fixtures.drift.candidateRef,
    candidateChecksum: fixtures.drift.candidateChecksum,
    policy: fixtures.policy,
    score: "0.2",
  }), /finite number/);
  assert.throws(() => createRevalidationSchedule({
    tenantId: fixtures.revalidation.tenantId,
    workspaceId: fixtures.revalidation.workspaceId,
    environmentId: fixtures.revalidation.environmentId,
    actorId: fixtures.revalidation.actorId,
    actorRole: fixtures.revalidation.actorRole,
    requestId: fixtures.revalidation.requestId,
    releaseId: fixtures.revalidation.releaseId,
    resourceId: fixtures.revalidation.resourceId,
    scheduleRef: fixtures.revalidation.scheduleRef,
    decisionRef: fixtures.revalidation.decisionRef,
    decision: fixtures.revalidation.decision,
    automatic: true,
    policy: fixtures.policy,
  }), /Automatic revalidation/);
  assert.throws(() => createReleaseSafetyPolicy({
    tenantId: fixtures.policy.tenantId,
    workspaceId: fixtures.policy.workspaceId,
    environmentId: fixtures.policy.environmentId,
    actorId: fixtures.policy.actorId,
    actorRole: fixtures.policy.actorRole,
    requestId: fixtures.policy.requestId,
    policyRef: fixtures.policy.policyRef,
    thresholds: {
      ...fixtures.policy.thresholds,
      minSampleCount: undefined,
    },
  }), /finite number/);
});
