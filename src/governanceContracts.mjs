import { createHash } from "node:crypto";

export const SUPPORTED_CONTRACT_VERSION = "1.0.0";
export const CATALOG_DISCOVERY_TOP_K = 5;

export const CONTRACT_LIFECYCLE_STATES = Object.freeze([
  "announced",
  "compatible",
  "restricted",
  "retired",
  "withdrawn",
]);

export const CONTRACT_LIFECYCLE_TRANSITIONS = Object.freeze({
  announced: Object.freeze(["compatible"]),
  compatible: Object.freeze(["restricted"]),
  restricted: Object.freeze(["retired"]),
  retired: Object.freeze(["withdrawn"]),
  withdrawn: Object.freeze([]),
});

export function isAuditRef(value) {
  return typeof value === "string" && /^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value);
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`,
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function immutableDigest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function isCompatibleContractVersion(value) {
  return /^\d+\.\d+\.\d+$/.test(value ?? "")
    && Number(value.split(".")[0])
      === Number(SUPPORTED_CONTRACT_VERSION.split(".")[0]);
}

export function normalizeCatalogTopK(topK) {
  const requested = Number.isInteger(topK) && topK >= 1 ? topK : CATALOG_DISCOVERY_TOP_K;
  if (requested > 10) throw new TypeError("Catalog topK must be bounded between 1 and 10");
  const effective = Math.min(requested, CATALOG_DISCOVERY_TOP_K);
  return {
    requestedTopK: requested,
    effectiveTopK: effective,
    migrationWarning: requested > CATALOG_DISCOVERY_TOP_K
      ? "legacy-top-k-clamped"
      : null,
  };
}

export function validateNewCatalogPersistence(record) {
  if (!record || !Number.isInteger(record.topK)
      || record.topK < 1 || record.topK > CATALOG_DISCOVERY_TOP_K) {
    throw new TypeError("New catalog persistence must use topK between 1 and 5");
  }
  return record;
}

export function assertCanonicalScope(scope, label = "scope", options = {}) {
  if (!scope || typeof scope !== "object" || Array.isArray(scope)) {
    throw new TypeError(`${label} must be an object`);
  }
  for (const field of ["tenantId", "workspaceId", "environmentId"]) {
    if (typeof scope[field] !== "string" || !scope[field].trim()) {
      throw new TypeError(`${label}.${field} is required`);
    }
  }
  if (options.requestIdentity) {
    for (const field of ["requestId", "actorId", "actorRole"]) {
      if (typeof scope[field] !== "string" || !scope[field].trim()) {
        throw new TypeError(`${label}.${field} is required`);
      }
    }
  }
  return scope;
}

export function assertContractLifecycle(record) {
  assertCanonicalScope(record, "Contract lifecycle", { requestIdentity: true });
  if (!isCompatibleContractVersion(record.contractVersion)
      || typeof record.contractId !== "string" || !record.contractId.trim()
      || !CONTRACT_LIFECYCLE_STATES.includes(record.state)
      || !isAuditRef(record.auditRef)
      || record.compatibility !== "preserved") {
    throw new TypeError("Contract lifecycle is invalid or compatibility was not preserved");
  }
  return record;
}

export function transitionContractLifecycle(record, nextState, context = {}) {
  assertContractLifecycle(record);
  if (!CONTRACT_LIFECYCLE_STATES.includes(record.state)
      || !CONTRACT_LIFECYCLE_STATES.includes(nextState)) {
    throw new TypeError("Unsupported contract lifecycle state");
  }
  if (!(CONTRACT_LIFECYCLE_TRANSITIONS[record.state] ?? []).includes(nextState)) {
    throw new TypeError(`Invalid contract lifecycle transition: ${record.state} -> ${nextState}`);
  }
  if (context.actorRole !== "management-validator"
      || typeof context.actorId !== "string" || !context.actorId.trim()
      || typeof context.requestId !== "string" || !context.requestId.trim()
      || context.requestId !== record.requestId
      || context.tenantId !== record.tenantId
      || context.workspaceId !== record.workspaceId
      || context.environmentId !== record.environmentId
      || !isAuditRef(context.decisionRef)) {
    throw new TypeError("Contract lifecycle transition lacks exact Management decision authority");
  }
  const transitioned = {
    ...record,
    state: nextState,
    transitionDecision: {
      from: record.state,
      to: nextState,
      actorId: context.actorId,
      actorRole: "management-validator",
      decisionRef: context.decisionRef,
      requestId: context.requestId,
    },
  };
  return {
    ...transitioned,
    lifecycleDigest: immutableDigest(transitioned),
  };
}
