function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertAuditRef(value, field) {
  if (!isNonEmptyString(value) || !/^audit:/.test(value)) {
    throw new TypeError(`${field} must be an audit reference`);
  }
  return value;
}

export function createFineTuningCandidate(input = {}) {
  for (const field of [
    "candidateId",
    "tenantId",
    "workspaceId",
    "datasetManifestRef",
    "datasetChecksum",
    "consentRef",
    "baselineRef",
    "heldOutRef",
  ]) {
    if (!isNonEmptyString(input[field])) {
      throw new TypeError(`FineTuningCandidate.${field} is required`);
    }
  }
  assertAuditRef(input.datasetManifestRef, "FineTuningCandidate.datasetManifestRef");
  assertAuditRef(input.consentRef, "FineTuningCandidate.consentRef");
  assertAuditRef(input.baselineRef, "FineTuningCandidate.baselineRef");
  assertAuditRef(input.heldOutRef, "FineTuningCandidate.heldOutRef");
  if (!/^[a-f0-9]{64}$/i.test(input.datasetChecksum)) {
    throw new TypeError("FineTuningCandidate.datasetChecksum must be SHA-256");
  }
  if (input.isolated !== true) {
    throw new TypeError("Fine-tuning candidates require isolated tenant/workspace data");
  }
  if (!input.callerScope ||
      input.callerScope.tenantId !== input.tenantId ||
      input.callerScope.workspaceId !== input.workspaceId) {
    throw new TypeError("Fine-tuning candidate caller scope mismatch");
  }
  if (!Array.isArray(input.tenantAllowlist) ||
      input.tenantAllowlist.length === 0 ||
      !input.tenantAllowlist.includes(input.tenantId)) {
    throw new TypeError("Fine-tuning candidate tenant is not allowlisted");
  }
  if (input.manifestChecksumRef &&
      (!isNonEmptyString(input.manifestChecksumRef) ||
       !/^audit:/.test(input.manifestChecksumRef))) {
    throw new TypeError("FineTuningCandidate.manifestChecksumRef must be an audit reference");
  }

  const prohibited = /(promotion|activate|activation|live[-\s]?routing|deploy|deployment|execute[-\s]?training|training|publish|publication|sign|signing|MCP activation)/gi;
  const serialized = JSON.stringify(input);
  if (prohibited.test(serialized)) {
    throw new TypeError("Fine-tuning candidate contains promotion or activation intent");
  }

  return Object.freeze({
    contractVersion: "1.0.0",
    candidateId: input.candidateId,
    tenantId: input.tenantId,
    workspaceId: input.workspaceId,
    datasetManifestRef: input.datasetManifestRef,
    datasetChecksum: input.datasetChecksum.toLowerCase(),
    manifestChecksumRef: input.manifestChecksumRef ?? null,
    consentRef: input.consentRef,
    baselineRef: input.baselineRef,
    heldOutRef: input.heldOutRef,
    artifactRef: input.artifactRef ? assertAuditRef(input.artifactRef, "FineTuningCandidate.artifactRef") : null,
    isolated: true,
    state: "inactive",
    killSwitch: "armed",
    promotionAllowed: false,
    liveRoutingMutationAllowed: false,
  });
}

export function enforceFineTuningKillSwitch(candidate) {
  if (!candidate || typeof candidate !== "object") {
    throw new TypeError("Fine-tuning candidate is required");
  }
  return Object.freeze({
    ...candidate,
    state: "inactive",
    killSwitch: "activated",
    promotionAllowed: false,
    liveRoutingMutationAllowed: false,
  });
}
