import { createHash } from "node:crypto";
import {
  assertCanonicalScope,
  isCompatibleContractVersion,
} from "./governanceContracts.mjs";

export const RELEASE_CONTRACT_VERSION = "1.0.0";
export const CANDIDATE_DISPOSITIONS = Object.freeze([
  "eligible",
  "rejected",
  "superseded",
  "withdrawn",
]);
export const CANDIDATE_DISPOSITION_TRANSITIONS = Object.freeze({
  eligible: "rejected",
  rejected: "superseded",
  superseded: "withdrawn",
  withdrawn: null,
});
export const TRUST_MAX_DAYS = 180;
export const REVALIDATION_DAYS = 30;
export const CANARY_DURATION_HOURS = 24;
export const KILL_SWITCH_MAX_AGE_SECONDS = 300;
export const KILL_SWITCH_PATHS = Object.freeze([
  "proposal_activation",
  "canary_expansion",
  "fine_tuning_promotion",
  "mcp_activation",
  "cross_workspace_retrieval",
  "automatic_revalidation",
  "scheduled_revalidation",
  "rollback",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

function auditRef(value, field) {
  text(value, field);
  if (!value.startsWith("audit://")) throw new TypeError(`${field} must be an immutable audit reference`);
  return value;
}

function sha256(value) {
  return /^[a-f0-9]{64}$/i.test(value);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    return Object.freeze(value);
  }
  return value;
}

function copyRecord(value) {
  if (!isRecord(value)) return value;
  return JSON.parse(JSON.stringify(value));
}

function scope(input, role = "evolution-producer") {
  if (!isRecord(input)) throw new TypeError("Release foundation input is required");
  assertCanonicalScope(input, "Release foundation", { requestIdentity: true });
  const fields = [
    "tenantId",
    "workspaceId",
    "environmentId",
    "actorId",
    "actorRole",
    "requestId",
  ];
  for (const field of fields) text(input[field], field);
  if (input.actorRole !== role) throw new TypeError(`actorRole must be ${role}`);
  return Object.fromEntries(fields.map((field) => [field, input[field]]));
}

function candidateDecision(actor, disposition, context, sequence, previousState) {
  return {
    sequence,
    previousState,
    state: disposition,
    disposition,
    actorId: text(actor.actorId, "actorId"),
    actorRole: text(actor.actorRole, "actorRole"),
    requestId: text(actor.requestId, "requestId"),
    decisionRef: auditRef(context.decisionRef, "decisionRef"),
    rationale: text(context.rationale, "rationale"),
    timestamp: text(context.timestamp, "timestamp"),
  };
}

function candidateChecksum(record) {
  return digest({
    ...record,
    recordChecksum: undefined,
  });
}

function assertCandidateDisposition(record) {
  if (!isRecord(record) || record.contractVersion !== RELEASE_CONTRACT_VERSION) {
    throw new TypeError(`Candidate disposition contractVersion must be ${RELEASE_CONTRACT_VERSION}`);
  }
  scope(record);
  if (!CANDIDATE_DISPOSITIONS.includes(record.state)
      || record.disposition !== record.state) {
    throw new TypeError(`Unsupported candidate disposition: ${record.disposition}`);
  }
  if (record.activationAuthority !== "Aro Management"
      || record.executionRequested !== false
      || record.liveMutation !== false) {
    throw new TypeError("Candidate disposition must remain candidate-only evidence");
  }
  if (!sha256(record.recordChecksum)
      || record.recordChecksum !== candidateChecksum(record)) {
    throw new TypeError("Candidate disposition integrity failed");
  }
  text(record.releaseId, "releaseId");
  if (!sha256(record.payloadDigest) || !sha256(record.bundleChecksum)) {
    throw new TypeError("Candidate release digests and checksums must be SHA-256");
  }
  const previous = record.previousSnapshot;
  if (!isRecord(previous)
      || !text(previous.snapshotId, "previousSnapshot.snapshotId")
      || !sha256(previous.checksum)
      || !sha256(previous.lineageChecksum)) {
    throw new TypeError("Previous snapshot identity, content, and lineage checksums are required");
  }
  if (!Array.isArray(record.records) || record.records.length === 0
      || !record.records.every((entry, index) =>
        isRecord(entry)
        && entry.sequence === index
        && CANDIDATE_DISPOSITIONS.includes(entry.state)
        && entry.disposition === entry.state
        && entry.actorRole === "evolution-producer"
        && entry.previousState === (index === 0 ? null : record.records[index - 1].state))
      || record.records[0].state !== "eligible"
      || record.records.at(-1).state !== record.state
      || record.records.at(-1).actorId !== record.actorId
      || record.records.at(-1).actorRole !== record.actorRole
      || record.records.at(-1).requestId !== record.requestId
      || record.records.at(-1).decisionRef !== record.decisionRef
      || record.records.at(-1).rationale !== record.rationale
      || record.records.at(-1).timestamp !== record.timestamp) {
    throw new TypeError("Candidate disposition record history is incomplete or invalid");
  }
  for (let index = 1; index < record.records.length; index += 1) {
    if (CANDIDATE_DISPOSITION_TRANSITIONS[record.records[index - 1].state]
        !== record.records[index].state) {
      throw new TypeError("Candidate disposition transition skipped or moved backward");
    }
  }
  for (const entry of record.records) {
    candidateDecision(entry, entry.state, entry, entry.sequence, entry.previousState);
  }
  return record;
}

export function createCandidateDisposition(input = {}) {
  if (input.contractVersion !== RELEASE_CONTRACT_VERSION) {
    throw new TypeError(`Candidate disposition contractVersion must be ${RELEASE_CONTRACT_VERSION}`);
  }
  const envelope = scope(input);
  if (input.activationAuthority !== undefined
      && input.activationAuthority !== "Aro Management") {
    throw new TypeError("Candidate disposition activationAuthority must be Aro Management");
  }
  if (input.executionRequested !== undefined && input.executionRequested !== false) {
    throw new TypeError("Candidate dispositions may not request execution");
  }
  if (input.liveMutation !== undefined && input.liveMutation !== false) {
    throw new TypeError("Candidate dispositions may not mutate live state");
  }
  const decision = candidateDecision(envelope, "eligible", input, 0, null);
  const record = {
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...envelope,
    releaseId: text(input.releaseId, "releaseId"),
    payloadDigest: text(input.payloadDigest, "payloadDigest").toLowerCase(),
    bundleChecksum: text(input.bundleChecksum, "bundleChecksum").toLowerCase(),
    previousSnapshot: {
      snapshotId: text(input.previousSnapshot?.snapshotId, "previousSnapshot.snapshotId"),
      checksum: text(input.previousSnapshot?.checksum, "previousSnapshot.checksum").toLowerCase(),
      lineageChecksum: text(
        input.previousSnapshot?.lineageChecksum,
        "previousSnapshot.lineageChecksum",
      ).toLowerCase(),
    },
    state: "eligible",
    disposition: "eligible",
    decisionRef: decision.decisionRef,
    rationale: decision.rationale,
    timestamp: decision.timestamp,
    records: [decision],
    activationAuthority: "Aro Management",
    executionRequested: false,
    liveMutation: false,
  };
  record.recordChecksum = candidateChecksum(record);
  return freezeDeep(assertCandidateDisposition(record));
}

export function transitionCandidateDisposition(record, nextState, actorContext) {
  assertCandidateDisposition(record);
  if (!CANDIDATE_DISPOSITIONS.includes(nextState)) {
    throw new TypeError(`Unsupported candidate disposition: ${nextState}`);
  }
  if (CANDIDATE_DISPOSITION_TRANSITIONS[record.state] !== nextState) {
    throw new TypeError(
      `Candidate disposition transition skipped or moved backward: ${record.state} -> ${nextState}`,
    );
  }
  const actor = scope(actorContext);
  if (actor.tenantId !== record.tenantId
      || actor.workspaceId !== record.workspaceId
      || actor.environmentId !== record.environmentId) {
    throw new TypeError("Candidate disposition transition scope mismatch");
  }
  const decision = candidateDecision(
    actor,
    nextState,
    actorContext,
    record.records.length,
    record.state,
  );
  const transitioned = {
    ...record,
    ...actor,
    state: nextState,
    disposition: nextState,
    decisionRef: decision.decisionRef,
    rationale: decision.rationale,
    timestamp: decision.timestamp,
    records: [...record.records, decision],
  };
  delete transitioned.recordChecksum;
  transitioned.recordChecksum = candidateChecksum(transitioned);
  return freezeDeep(assertCandidateDisposition(transitioned));
}

export function createSignedReleaseBundle(input = {}) {
  const envelope = scope(input);
  const release = {
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...envelope,
    releaseId: text(input.releaseId, "releaseId"),
    state: "signed",
    diffRef: auditRef(input.diffRef, "diffRef"),
    artifactRefs: input.artifactRefs?.map((ref) => auditRef(ref, "artifactRefs")) ?? [],
    sourceCommitRefs: input.sourceCommitRefs?.map((ref) => text(ref, "sourceCommitRefs")) ?? [],
    proposalIds: input.proposalIds?.map((id) => text(id, "proposalIds")) ?? [],
    previousSnapshot: {
      snapshotId: text(input.previousSnapshot?.snapshotId, "previousSnapshot.snapshotId"),
      checksum: text(input.previousSnapshot?.checksum, "previousSnapshot.checksum"),
      lineageChecksum: text(
        input.previousSnapshot?.lineageChecksum,
        "previousSnapshot.lineageChecksum",
      ),
      producerActorId: text(
        input.previousSnapshot?.producerActorId,
        "previousSnapshot.producerActorId",
      ),
      producerRequestId: text(
        input.previousSnapshot?.producerRequestId,
        "previousSnapshot.producerRequestId",
      ),
    },
    authorization: copyRecord(input.authorization),
    activationAuthority: "Aro Management",
    liveMutation: false,
  };
  if (!isRecord(release.authorization) || Object.keys(release.authorization).length === 0 ||
      !isRecord(release.authorization.approver) ||
      Object.keys(release.authorization.approver).length === 0 ||
      !isRecord(release.authorization.evidence) ||
      Object.keys(release.authorization.evidence).length === 0 ||
      !isRecord(release.authorization.rollback) ||
      Object.keys(release.authorization.rollback).length === 0) {
    throw new TypeError("Release authorization evidence, approver, and rollback must be non-empty");
  }
  if (release.artifactRefs.length === 0 || release.sourceCommitRefs.length === 0 ||
      release.proposalIds.length === 0) {
    throw new TypeError("Release requires non-empty artifact, source commit, and proposal references");
  }
  if (!sha256(release.previousSnapshot.checksum)
      || !sha256(release.previousSnapshot.lineageChecksum)) {
    throw new TypeError("Previous snapshot checksums must be SHA-256");
  }
  if (release.previousSnapshot.producerActorId !== release.actorId
      || release.previousSnapshot.producerRequestId !== release.requestId) {
    throw new TypeError("Previous snapshot producer identity must match release scope");
  }
  if (canonicalJson(release.authorization.previousSnapshot) !==
      canonicalJson(release.previousSnapshot)) {
    throw new TypeError("Release authorization must bind the complete previous snapshot");
  }
  release.payloadDigest = digest(release);
  const signature = isRecord(input.signature) ? input.signature : {};
  if (signature.owner !== "Aro Evolution" || signature.backend !== "KMS/HSM" ||
      signature.state !== "signed" || signature.trustMaxDays !== TRUST_MAX_DAYS ||
      signature.revalidationDays !== REVALIDATION_DAYS ||
      signature.revocationRequired !== true) {
    throw new TypeError("Release requires Evolution KMS/HSM signature policy evidence");
  }
  if (signature.payloadDigest !== release.payloadDigest) {
    throw new TypeError("Signature payloadDigest does not bind the release payload");
  }
  release.signature = {
    owner: "Aro Evolution",
    backend: "KMS/HSM",
    state: "signed",
    algorithm: text(signature.algorithm, "signature.algorithm"),
    keyId: text(signature.keyId, "signature.keyId"),
    signatureRef: auditRef(signature.signatureRef, "signature.signatureRef"),
    value: text(signature.value, "signature.value"),
    payloadDigest: release.payloadDigest,
    signedAt: text(signature.signedAt, "signature.signedAt"),
    trustMaxDays: TRUST_MAX_DAYS,
    revalidationDays: REVALIDATION_DAYS,
    revocationRequired: true,
  };
  release.bundleChecksum = digest(release);
  return freezeDeep(release);
}

export function transitionReleaseState(release, nextState, actorContext) {
  if (!release || !isCompatibleContractVersion(release.contractVersion) ||
      release.state !== "signed") {
    throw new TypeError("Only a signed release may transition");
  }
  const actor = scope(actorContext);
  if (actor.tenantId !== release.tenantId || actor.workspaceId !== release.workspaceId
      || actor.environmentId !== release.environmentId
      || actor.actorId !== release.actorId) {
    throw new TypeError("Release transition scope mismatch");
  }
  if (!["revoked", "superseded"].includes(nextState)) {
    throw new TypeError(`Unsupported signed release transition: ${nextState}`);
  }
  const {
    signature,
    payloadDigest,
    bundleChecksum,
    ...releaseEvidence
  } = release;
  if (!isRecord(signature) || signature.payloadDigest !== payloadDigest
      || digest(releaseEvidence) !== payloadDigest
      || digest({ ...release, bundleChecksum: undefined }) !== bundleChecksum) {
    throw new TypeError("Signed release integrity failed before transition");
  }
  const transitioned = {
    ...releaseEvidence,
    state: nextState,
    originalSignature: copyRecord(signature),
    originalPayloadDigest: payloadDigest,
    originalBundleChecksum: bundleChecksum,
  };
  transitioned.payloadDigest = digest(transitioned);
  transitioned.bundleChecksum = digest({ ...transitioned, bundleChecksum: undefined });
  return freezeDeep(transitioned);
}

export function createSnapshotLineage(input = {}) {
  const envelope = scope(input);
  const previous = isRecord(input.previousSnapshot) ? input.previousSnapshot : {};
  const lineage = Array.isArray(input.lineage) ? [...input.lineage] : [];
  const snapshot = {
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...envelope,
    snapshotId: text(input.snapshotId, "snapshotId"),
    releaseId: text(input.releaseId, "releaseId"),
    contentsChecksum: text(input.contentsChecksum, "contentsChecksum"),
    checksumAlgorithm: "SHA-256",
    previousSnapshot: {
      snapshotId: text(previous.snapshotId, "previousSnapshot.snapshotId"),
      checksum: text(previous.checksum, "previousSnapshot.checksum"),
    },
    lineage,
    createdBy: "Aro Evolution",
    restoreOwner: "Aro Management",
    state: "checksum_verified",
    liveMutation: false,
  };
  if (!sha256(snapshot.contentsChecksum) || !sha256(snapshot.previousSnapshot.checksum)) {
    throw new TypeError("Snapshot and previous checksums must be SHA-256");
  }
  if (lineage.length === 0 || !lineage.every((id) =>
    typeof id === "string" && id.trim().length > 0)
      || new Set(lineage).size !== lineage.length
      || lineage.includes(snapshot.snapshotId)
      || lineage.at(-1) !== snapshot.previousSnapshot.snapshotId) {
    throw new TypeError("Snapshot lineage must end at the previous snapshot");
  }
  snapshot.lineage = [...lineage, snapshot.snapshotId];
  snapshot.lineageChecksum = createHash("sha256")
    .update(canonicalJson({
      previousSnapshotChecksum: snapshot.previousSnapshot.checksum,
      contentsChecksum: snapshot.contentsChecksum,
      lineage: snapshot.lineage,
    }))
    .digest("hex");
  return freezeDeep(snapshot);
}

export function createCanaryCohort(input = {}) {
  const envelope = scope(input);
  if (!["100", "10-percent"].includes(input.selection)) {
    throw new TypeError("Cohort selection must be 100 or 10-percent");
  }
  return freezeDeep({
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...envelope,
    releaseId: text(input.releaseId, "releaseId"),
    selection: input.selection,
    durationHours: CANARY_DURATION_HOURS,
    manualExpansion: true,
    automaticPromotion: false,
    state: "candidate",
    liveMutation: false,
  });
}

function observation(input, type) {
  return freezeDeep({
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...scope(input),
    recordType: type,
    releaseId: text(input.releaseId, "releaseId"),
    resourceId: text(input.resourceId, "resourceId"),
    observedAt: text(input.observedAt, "observedAt"),
    liveMutation: false,
  });
}

export function createTelemetryRecord(input = {}) {
  const allowedMetrics = new Set([
    "latencyMs", "durationMs", "passRate", "errorRate", "driftScore",
    "passedChecks", "failedChecks", "sampleCount", "candidateCount",
  ]);
  if (!isRecord(input.metrics) || Object.keys(input.metrics).length === 0
      || !Object.entries(input.metrics).every(([name, value]) =>
        allowedMetrics.has(name)
        && (typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)))) {
    throw new TypeError("Telemetry metrics must contain at least one observation");
  }
  return freezeDeep({ ...observation(input, "telemetry"), metrics: { ...input.metrics } });
}

export function createDriftRecord(input = {}) {
  if (!["none", "within_threshold", "drift"].includes(input.state)) {
    throw new TypeError("Unsupported drift state");
  }
  return freezeDeep({ ...observation(input, "drift"), state: input.state });
}

export function createRevalidationSchedule(input = {}) {
  if (input.automatic !== false) throw new TypeError("Automatic revalidation is prohibited");
  return freezeDeep({
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...scope(input),
    releaseId: text(input.releaseId, "releaseId"),
    resourceId: text(input.resourceId, "resourceId"),
    scheduleRef: auditRef(input.scheduleRef, "scheduleRef"),
    intervalDays: REVALIDATION_DAYS,
    automatic: false,
    state: "scheduled",
    liveMutation: false,
  });
}

export function createKillSwitchState(input = {}) {
  const envelope = scope(input, "safety-operator");
  if (typeof input.activated !== "boolean") {
    throw new TypeError("Kill-switch activation must be an explicit boolean");
  }
  if (!Number.isSafeInteger(input.revision) || input.revision < 0) {
    throw new TypeError("Kill-switch revision must be a non-negative safe integer");
  }
  text(input.issuedAt, "issuedAt");
  const state = {
    contractVersion: RELEASE_CONTRACT_VERSION,
    ...envelope,
    authority: "Safety Operator",
    activated: input.activated,
    stops: [...KILL_SWITCH_PATHS],
    revision: input.revision,
    issuedAt: input.issuedAt,
    liveMutation: false,
  };
  const signature = copyRecord(input.signature);
  if (!isRecord(signature) || signature.owner !== "Safety Operator"
      || signature.backend !== "safety-operator-signature-verifier"
      || signature.state !== "signed" || signature.signedAt !== state.issuedAt
      || signature.payloadDigest !== digest(state)) {
    throw new TypeError("Kill-switch state requires a signature binding exact state and issuance time");
  }
  text(signature.algorithm, "signature.algorithm");
  text(signature.keyId, "signature.keyId");
  text(signature.value, "signature.value");
  auditRef(signature.signatureRef, "signature.signatureRef");
  return freezeDeep({ ...state, signature });
}

export function transitionKillSwitchState(state, activated, actorContext) {
  if (!state || state.authority !== "Safety Operator" ||
      state.actorRole !== "safety-operator") {
    throw new TypeError("Invalid kill-switch state");
  }
  const actor = scope(actorContext, "safety-operator");
  if (actor.tenantId !== state.tenantId || actor.workspaceId !== state.workspaceId) {
    throw new TypeError("Kill-switch transition scope mismatch");
  }
  if (typeof activated !== "boolean") {
    throw new TypeError("Kill-switch activation must be an explicit boolean");
  }
  if (state.activated === activated) return state;
  return createKillSwitchState({
    ...state,
    ...actor,
    activated,
    revision: state.revision + 1,
    issuedAt: actorContext.issuedAt,
    signature: actorContext.signature,
  });
}

export function operationBlockedByKillSwitch(state, operation) {
  return state?.activated === true && KILL_SWITCH_PATHS.includes(operation) &&
    state.stops?.includes(operation);
}
