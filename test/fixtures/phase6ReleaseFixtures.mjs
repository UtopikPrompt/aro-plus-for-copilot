import { createHash } from "node:crypto";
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
} from "../../src/releaseFoundation.mjs";

const scope = Object.freeze({
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "environment.alpha",
  actorId: "evolution-producer-001",
  actorRole: "evolution-producer",
  requestId: "phase6-request-001",
});

export function createPhase6ReleaseFixtures() {
  const previousSnapshot = {
    snapshotId: "snapshot-000",
    checksum: "0".repeat(64),
    lineageChecksum: createHash("sha256").update(canonicalJson({
      previousSnapshotChecksum: "f".repeat(64),
      contentsChecksum: "0".repeat(64),
      lineage: ["snapshot-base", "snapshot-000"],
    })).digest("hex"),
    producerActorId: scope.actorId,
    producerRequestId: scope.requestId,
  };
  const evidence = {
    baselineMetrics: { passRate: 0.98 },
    candidateMetrics: { passRate: 0.99 },
    dataset: {
      version: "dataset-2026-12-19",
      manifestRef: "audit://dataset/release-001",
    },
    heldOut: { evidenceRef: "audit://held-out/release-001", passed: true },
    securityPrivacy: {
      securityRef: "audit://security/release-001",
      privacyRef: "audit://privacy/release-001",
      passed: true,
    },
  };
  const target = {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
  };
  const policy = createReleaseSafetyPolicy({
    ...scope,
    policyRef: "audit://policy/release-001",
    thresholds: {
      minSampleCount: 100,
      maxErrorDelta: 0.01,
      maxErrorRate: 0.02,
      minPassDelta: 0,
      minPassRate: 0.98,
      maxLatencyMs: 100,
      maxDrift: 0.1,
    },
  });
  const revalidation = createRevalidationSchedule({
    ...scope,
    releaseId: "release-001",
    resourceId: "agent:Aro",
    scheduleRef: "audit://revalidation/release-001",
    decisionRef: "audit://decision/revalidation/release-001",
    decision: "revalidation_required",
    automatic: false,
    policy,
  });
  const rollback = {
    contractVersion: "1.0.0",
    ...scope,
    actorId: "management-validator-001",
    actorRole: "management-validator",
    requestId: "rollback-contract-001",
    releaseId: "release-001",
    snapshotId: previousSnapshot.snapshotId,
    checksum: previousSnapshot.checksum,
    trigger: "failed-canary-health",
    automaticRollback: true,
    atomicScope: "workspace.alpha",
    evidenceRef: "audit://rollback/release-001",
    smokePlan: {
      timeout: "PT10M",
      steps: ["verify-snapshot-checksum", "check-routing-health", "check-independent-baseline"],
      evidenceRef: "audit://rollback-smoke/release-001",
    },
    failureBehavior: "disable_candidate_keep_baseline_active",
    restoreOwner: "Aro Management",
    executionRequested: false,
    liveMutation: false,
  };
  const approverIdentity = {
    actorId: "human-approver-001",
    actorRole: "release-owner",
    role: "named activation approver",
    mfa: true,
    approvedAt: "2026-12-19T20:05:00.000Z",
    identityProofRef: "audit://identity/human-approver-001",
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    target: scope.workspaceId,
  };
  const unsignedApproval = {
    contractVersion: "1.0.0",
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    releaseId: "release-001",
    activationRequestId: "activation-001",
    target,
    diffRef: "audit://diff/release-001",
    evidence,
    approver: approverIdentity,
    previousSnapshot,
    rollback,
    revalidationScheduleRef: revalidation.scheduleRef,
    revalidationIntervalDays: 30,
  };
  const approvalPayloadDigest = createHash("sha256")
    .update(canonicalJson(unsignedApproval))
    .digest("hex");
  const approver = {
    ...approverIdentity,
    signature: {
      owner: approverIdentity.actorId,
      backend: "human-signature-verifier",
      state: "signed",
      algorithm: "fixture-approval-signature-v1",
      keyId: "human-approval-key-v1",
      signatureRef: "audit://signature/human-approver-001",
      value: "fixture-human-approval-signature",
      payloadDigest: approvalPayloadDigest,
      signedAt: approverIdentity.approvedAt,
    },
  };
  const authorization = {
    activationRequestId: "activation-001",
    target,
    evidence,
    approver,
    previousSnapshot,
    rollback,
    revalidationScheduleRef: revalidation.scheduleRef,
    revalidationIntervalDays: 30,
  };
  const unsigned = {
    contractVersion: "1.0.0",
    ...scope,
    releaseId: "release-001",
    state: "signed",
    diffRef: "audit://diff/release-001",
    artifactRefs: ["audit://artifact/release-001"],
    sourceCommitRefs: ["candidate-source-commit-001"],
    proposalIds: ["proposal-001"],
    previousSnapshot,
    authorization,
    activationAuthority: "Aro Management",
    liveMutation: false,
  };
  unsigned.payloadDigest = createHash("sha256")
    .update(canonicalJson(unsigned))
    .digest("hex");
  const signature = {
    owner: "Aro Evolution",
    backend: "KMS/HSM",
    state: "signed",
    algorithm: "fixture-signature-v1",
    keyId: "release-key-v1",
    signatureRef: "audit://signature/release-001",
    value: "fixture-cryptographic-signature",
    payloadDigest: unsigned.payloadDigest,
    signedAt: "2026-12-19T20:00:00.000Z",
    trustMaxDays: 180,
    revalidationDays: 30,
    revocationRequired: true,
  };
  const release = createSignedReleaseBundle({
    ...scope,
    releaseId: unsigned.releaseId,
    diffRef: unsigned.diffRef,
    artifactRefs: unsigned.artifactRefs,
    sourceCommitRefs: unsigned.sourceCommitRefs,
    proposalIds: unsigned.proposalIds,
    previousSnapshot,
    authorization,
    signature,
  });
  const candidateDisposition = createCandidateDisposition({
    contractVersion: "1.0.0",
    ...scope,
    releaseId: release.releaseId,
    payloadDigest: release.payloadDigest,
    bundleChecksum: release.bundleChecksum,
    previousSnapshot: release.previousSnapshot,
    decisionRef: "audit://decision/candidate-release-001",
    rationale: "Candidate release evidence is complete and remains inactive.",
    timestamp: "2026-12-19T20:06:00.000Z",
  });
  const snapshot = createSnapshotLineage({
    ...scope,
    snapshotId: "snapshot-000",
    releaseId: release.releaseId,
    contentsChecksum: "0".repeat(64),
    previousSnapshot: {
      snapshotId: "snapshot-base",
      checksum: "f".repeat(64),
    },
    lineage: ["snapshot-base"],
  });
  const cohort = createCanaryCohort({
    ...scope,
    releaseId: release.releaseId,
    selection: "100",
    durationHours: 24,
    baselineRef: "audit://baseline/release-001",
    evidenceRef: "audit://canary-evidence/release-001",
    policy,
    gateResults: {
      minSampleCount: true,
      maxErrorDelta: true,
      maxErrorRate: true,
      minPassDelta: true,
      minPassRate: true,
      maxLatency: true,
      maxDrift: true,
    },
  });
  const telemetry = createTelemetryRecord({
    ...scope,
    releaseId: release.releaseId,
    resourceId: "agent:Aro",
    window: {
      startedAt: "2026-12-18T20:10:00.000Z",
      endedAt: "2026-12-19T20:10:00.000Z",
    },
    observed: {
      sampleCount: 120,
      errorRate: 0.01,
      passRate: 0.99,
      latencyMs: 12,
      driftScore: 0.02,
    },
    baseline: {
      sampleCount: 120,
      errorRate: 0.012,
      passRate: 0.98,
      latencyMs: 14,
      driftScore: 0.01,
    },
    sourceRef: "audit://source/telemetry/release-001",
    sourceChecksum: "1".repeat(64),
    evidenceRef: "audit://evidence/telemetry/release-001",
    evidenceChecksum: "2".repeat(64),
    baselineRef: "audit://baseline/release-001",
    baselineChecksum: "3".repeat(64),
    policy,
  });
  const drift = createDriftRecord({
    ...scope,
    releaseId: release.releaseId,
    resourceId: "agent:Aro",
    baselineRef: "audit://baseline/release-001",
    baselineChecksum: "3".repeat(64),
    candidateRef: "audit://candidate/release-001",
    candidateChecksum: "4".repeat(64),
    score: 0.02,
    policy,
  });
  const killSwitchInput = {
    ...scope,
    actorId: "safety-operator-001",
    actorRole: "safety-operator",
    activated: false,
    revision: 0,
    issuedAt: "2026-12-19T20:10:00.000Z",
    maxAgeSeconds: 300,
    policy,
  };
  const killSwitchPayload = {
    contractVersion: "1.0.0",
    tenantId: killSwitchInput.tenantId,
    workspaceId: killSwitchInput.workspaceId,
    environmentId: killSwitchInput.environmentId,
    actorId: killSwitchInput.actorId,
    actorRole: killSwitchInput.actorRole,
    requestId: killSwitchInput.requestId,
    activated: killSwitchInput.activated,
    revision: killSwitchInput.revision,
    issuedAt: killSwitchInput.issuedAt,
    recordType: "kill_switch_candidate_evidence",
    authority: "Safety Operator",
    stops: [
      "proposal_activation", "canary_expansion", "fine_tuning_promotion",
      "mcp_activation", "cross_workspace_retrieval", "automatic_revalidation",
      "scheduled_revalidation", "rollback",
    ],
    maxAgeSeconds: 300,
    policyRef: policy.policyRef,
    policyChecksum: policy.policyChecksum,
    verificationAuthority: null,
    promotionRequested: false,
    selfPromotion: false,
    liveMutation: false,
  };
  const killSwitch = createKillSwitchState({
    ...killSwitchInput,
    signature: {
      owner: "Safety Operator",
      backend: "safety-operator-signature-verifier",
      state: "signed",
      algorithm: "fixture-kill-switch-signature-v1",
      keyId: "kill-switch-key-v1",
      signatureRef: "audit://signature/kill-switch-000",
      value: "fixture-kill-switch-signature",
      payloadDigest: createHash("sha256")
        .update(canonicalJson(killSwitchPayload))
        .digest("hex"),
      signedAt: killSwitchInput.issuedAt,
    },
  });
  return {
    release,
    candidateDisposition,
    snapshot,
    cohort,
    telemetry,
    drift,
    revalidation,
    rollback,
    policy,
    killSwitch,
  };
}
