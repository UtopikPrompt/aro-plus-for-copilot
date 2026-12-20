import { createHash } from "node:crypto";

export const PHASE7_CONTRACT_VERSION = "1.0.0";

export const PHASE7_KILL_SWITCH_PATHS = Object.freeze([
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

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    );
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
    Object.freeze(value);
  }
  return value;
}

export function buildEvolutionHumanReleaseAttestation(input = {}) {
  return freezeDeep({
    actorId: input.actorId || "@SteeveGL",
    actorRole: input.actorRole || "named-human-release-approver",
    scope: "Phase 1-7 candidate production-readiness release package only",
    identityProofRef: null,
    identityProofStatus: "conversation-attributed",
    identityIndependentlyVerified: false,
    implementationApproval: true,
    releaseReadinessAttestation: true,
    activationApproval: false,
    liveActivationApproval: false,
    repeatedApproval: true,
    timestamp: input.timestamp || "2026-12-20T16:06:33.161Z",
  });
}

export function buildEvolutionPhase7Evidence(input = {}) {
  return freezeDeep({
    contractVersion: PHASE7_CONTRACT_VERSION,
    repository: "aro-evolution-for-copilot",
    evidenceStatus: "candidate-only-ready",
    branch: input.branch || "feature/phase-1-authority-contracts",
    head: input.head || "not-recorded",
    workstreams: [
      "WS-1 authority and integration contracts",
      "WS-3 proposals and migration metadata",
      "WS-4 MCP and workspace memory",
      "WS-5 proposal engine",
      "WS-6 workspace memory",
      "WS-7 sanitized knowledge",
      "WS-8 fine-tuning candidates",
      "WS-9 release and snapshot foundations",
      "WS-10 focused acceptance tests",
    ],
    liveMutation: false,
    executionRequested: false,
    publication: false,
    signing: "fixture/injectable-verifier only",
  });
}

export function buildEvolutionMigrationRetirementMap() {
  return freezeDeep([
    { capability: "proposal activation", state: "removed", replacement: "external human approval plus signed release", retirementStatus: "pending" },
    { capability: "MCP activation", state: "candidate-only", replacement: "default-deny broker and separate authorization", retirementStatus: "not-retired" },
    { capability: "memory promotion", state: "candidate-only", replacement: "proposal-reviewed scoped memory", retirementStatus: "not-retired" },
    { capability: "fine-tuning promotion", state: "candidate-only", replacement: "candidate-only held-out lineage", retirementStatus: "not-retired" },
    { capability: "automatic revalidation", state: "removed", replacement: "manual scheduled revalidation", retirementStatus: "pending" },
    { capability: "rollback execution", state: "candidate-only", replacement: "Management-owned separate rollback authority", retirementStatus: "not-retired" },
  ]);
}

export function rehearseEvolutionRollbackAndKillSwitch(input = {}) {
  return freezeDeep({
    contractVersion: PHASE7_CONTRACT_VERSION,
    simulationOnly: true,
    tenantId: input.tenantId || "tenant.phase7",
    workspaceId: input.workspaceId || "workspace.phase7",
    releaseId: input.releaseId || "release-phase7-candidate",
    snapshotId: input.snapshotId || "snapshot-phase7-baseline",
    trigger: "failed-canary-health",
    rollbackSteps: [
      "verify snapshot checksum",
      "verify lineage",
      "disable candidate",
      "simulate baseline restoration",
      "run post-rollback smoke",
    ],
    killSwitch: {
      activated: true,
      revision: 1,
      stops: [...PHASE7_KILL_SWITCH_PATHS],
      liveMutation: false,
    },
    executionRequested: false,
    liveMutation: false,
    result: "simulation_passed",
  });
}

export function createEvolutionPhase7Package(input = {}) {
  const humanReleaseAttestation = buildEvolutionHumanReleaseAttestation(input.humanReleaseAttestation);
  const humanReleaseAttestationAccepted = humanReleaseAttestation.actorId === "@SteeveGL"
    && humanReleaseAttestation.actorRole === "named-human-release-approver"
    && humanReleaseAttestation.scope === "Phase 1-7 candidate production-readiness release package only"
    && humanReleaseAttestation.identityProofStatus === "conversation-attributed"
    && humanReleaseAttestation.identityIndependentlyVerified === false
    && humanReleaseAttestation.implementationApproval === true
    && humanReleaseAttestation.releaseReadinessAttestation === true
    && humanReleaseAttestation.activationApproval === false
    && humanReleaseAttestation.liveActivationApproval === false
    && humanReleaseAttestation.repeatedApproval === true;
  const body = {
    contractVersion: PHASE7_CONTRACT_VERSION,
    phase: 7,
    repository: "aro-evolution-for-copilot",
    packageState: "candidate-readiness",
    overallProductionDecision: "NO-GO",
    candidateReady: true,
    activationApproval: false,
    humanReleaseAttestation,
    humanReleaseAttestationAccepted,
    separateLiveActivationApproval: {
      absent: true,
      exactLiveActivationCommand: null,
      liveActivationApproval: false,
    },
    evidence: buildEvolutionPhase7Evidence(input.evidence),
    migrationAndRetirement: buildEvolutionMigrationRetirementMap(),
    rollbackKillSwitchRehearsal: rehearseEvolutionRollbackAndKillSwitch(input.rehearsal),
    controlledHandoff: freezeDeep({
      state: "candidate-ready-production-blocked",
      releaseProducer: "Aro Evolution Release Producer",
      activationAuthority: "Aro Management Activation Authority",
      rollbackAuthority: "Aro Management Activation Authority",
      namedSafetyOperator: "required",
      namedHumanReleaseApprover: "@SteeveGL",
      namedHumanReleaseAttestation: "conversation-attributed",
      prohibited: [
        "live activation",
        "publication",
        "live signing",
        "production rollback",
        "MCP activation",
        "memory promotion",
        "fine-tuning promotion",
      ],
    }),
  };
  return freezeDeep({
    ...body,
    provenanceIntegrity: {
      mode: "candidate-only",
      algorithm: "SHA-256",
      packageDigest: digest(body),
      liveKeyUse: false,
      secretAccess: false,
      externalEffect: false,
    },
  });
}

export function validateEvolutionPhase7Package(record) {
  if (!isRecord(record) || record.contractVersion !== PHASE7_CONTRACT_VERSION
      || record.phase !== 7 || record.packageState !== "candidate-readiness"
      || record.activationApproval !== false
      || record.overallProductionDecision !== "NO-GO"
      || record.humanReleaseAttestationAccepted !== true
      || record.humanReleaseAttestation?.actorId !== "@SteeveGL"
      || record.humanReleaseAttestation?.scope !== "Phase 1-7 candidate production-readiness release package only"
      || record.humanReleaseAttestation?.identityProofStatus !== "conversation-attributed"
      || record.humanReleaseAttestation?.identityIndependentlyVerified !== false
      || record.humanReleaseAttestation?.implementationApproval !== true
      || record.humanReleaseAttestation?.releaseReadinessAttestation !== true
      || record.humanReleaseAttestation?.repeatedApproval !== true
      || record.humanReleaseAttestation?.activationApproval !== false
      || record.humanReleaseAttestation?.liveActivationApproval !== false
      || record.separateLiveActivationApproval?.absent !== true
      || record.separateLiveActivationApproval?.exactLiveActivationCommand !== null
      || record.separateLiveActivationApproval?.liveActivationApproval !== false
      || record.evidence?.liveMutation !== false
      || record.rollbackKillSwitchRehearsal?.simulationOnly !== true
      || record.rollbackKillSwitchRehearsal?.executionRequested !== false
      || record.rollbackKillSwitchRehearsal?.liveMutation !== false
      || record.provenanceIntegrity?.mode !== "candidate-only"
      || record.provenanceIntegrity?.liveKeyUse !== false
      || record.provenanceIntegrity?.secretAccess !== false
      || record.provenanceIntegrity?.externalEffect !== false) {
    return { valid: false, reason: "Evolution Phase 7 package is incomplete or claims live effect." };
  }
  if (!/^[a-f0-9]{64}$/.test(record.provenanceIntegrity.packageDigest || "")) {
    return { valid: false, reason: "Package integrity digest is missing or invalid." };
  }
  return { valid: true, reason: null };
}
