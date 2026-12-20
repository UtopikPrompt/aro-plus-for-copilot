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
  const allowedKeys = [
    "candidateId", "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
    "datasetManifestRef", "datasetChecksum", "manifestChecksumRef", "consentRef",
    "baselineRef", "heldOutRef", "artifactRef", "isolated", "callerScope",
    "tenantAllowlist", "baselinePassed", "heldOutPassed", "executionRequested",
    "liveMutation", "activation",
  ];
  const extraKey = Object.keys(input).find((key) => !allowedKeys.includes(key));
  if (extraKey) {
    throw new TypeError(`Fine-tuning candidate contains unsupported field: ${extraKey}`);
  }
  for (const field of [
    "candidateId",
    "tenantId",
    "workspaceId",
    "actorId",
    "actorRole",
    "requestId",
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
  if (input.actorRole !== "evolution-fine-tuning") {
    throw new TypeError("Unsupported fine-tuning candidate actor role");
  }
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
  if (input.manifestChecksumRef !== undefined &&
      input.manifestChecksumRef !== null &&
      (!isNonEmptyString(input.manifestChecksumRef) ||
       !/^audit:/.test(input.manifestChecksumRef))) {
    throw new TypeError("FineTuningCandidate.manifestChecksumRef must be an audit reference");
  }
  if (input.artifactRef !== undefined &&
      input.artifactRef !== null &&
      (!isNonEmptyString(input.artifactRef) ||
       !/^audit:/.test(input.artifactRef))) {
    throw new TypeError("FineTuningCandidate.artifactRef must be an audit reference");
  }
  if (input.baselinePassed !== true || input.heldOutPassed !== true) {
    throw new TypeError("Fine-tuning candidates require passing baseline and held-out evaluation");
  }
  if (input.executionRequested !== undefined && input.executionRequested !== false) {
    throw new TypeError("Fine-tuning candidates may not request execution");
  }
  if (input.liveMutation !== undefined && input.liveMutation !== false) {
    throw new TypeError("Fine-tuning candidates may not enable live routing mutation");
  }
  if (input.activation !== undefined && input.activation !== false) {
    throw new TypeError("Fine-tuning candidates may not enable activation");
  }

  const prohibited = /(promotion|activate|activation|live[-\s]?routing|deploy|deployment|execute[-\s]?training|training|publish|publication|sign|signing|MCP activation)/gi;
  const operationEnvelope = { ...input };
  for (const identityField of [
    "actorId", "actorRole", "requestId", "candidateId", "tenantId", "workspaceId",
    "datasetManifestRef", "datasetChecksum", "manifestChecksumRef", "consentRef",
    "baselineRef", "heldOutRef", "artifactRef", "callerScope", "tenantAllowlist",
    "isolated", "baselinePassed", "heldOutPassed",
  ]) {
    delete operationEnvelope[identityField];
  }
  const serialized = JSON.stringify(operationEnvelope);
  if (prohibited.test(serialized)) {
    throw new TypeError("Fine-tuning candidate contains promotion or activation intent");
  }

  return Object.freeze({
    contractVersion: "1.0.0",
    candidateId: input.candidateId,
    tenantId: input.tenantId,
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    actorRole: input.actorRole,
    requestId: input.requestId,
    datasetManifestRef: input.datasetManifestRef,
    datasetChecksum: input.datasetChecksum.toLowerCase(),
    manifestChecksumRef: input.manifestChecksumRef ?? null,
    consentRef: input.consentRef,
    baselineRef: input.baselineRef,
    heldOutRef: input.heldOutRef,
    baselinePassed: true,
    heldOutPassed: true,
    artifactRef: input.artifactRef ? assertAuditRef(input.artifactRef, "FineTuningCandidate.artifactRef") : null,
    tenantAllowlist: Object.freeze([...input.tenantAllowlist]),
    isolated: true,
    state: "inactive",
    killSwitch: "armed",
    promotionAllowed: false,
    executionRequested: false,
    liveRoutingMutationAllowed: false,
    liveMutation: false,
    activation: false,
    selfPromotion: false,
  });
}

export function enforceFineTuningKillSwitch(candidate) {
  if (!candidate || typeof candidate !== "object") {
    throw new TypeError("Fine-tuning candidate is required");
  }
  for (const field of ["candidateId", "tenantId", "workspaceId", "actorId", "actorRole", "requestId"]) {
    if (!isNonEmptyString(candidate[field])) {
      throw new TypeError(`FineTuningCandidate.${field} is required for kill switch`);
    }
  }
  if (candidate.actorRole !== "evolution-fine-tuning") {
    throw new TypeError("Unsupported fine-tuning candidate actor role");
  }
  return Object.freeze({
    ...candidate,
    state: "inactive",
    killSwitch: "activated",
    promotionAllowed: false,
    executionRequested: false,
    liveRoutingMutationAllowed: false,
    liveMutation: false,
    activation: false,
    selfPromotion: false,
  });
}
