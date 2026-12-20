const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const MEMORY_DEFAULT_POLICY = Object.freeze({
  persistence: "none",
  ttlMs: DEFAULT_TTL_MS,
  retentionDays: 30,
  sessionEndTransient: true,
});

export const MEMORY_STATES = Object.freeze([
  "active",
  "withdrawn",
  "deleted",
  "expired",
]);

export const MEMORY_ADAPTER_CONTRACT_VERSION = "1.0.0";

export const MEMORY_ADAPTER_CAPABILITIES = Object.freeze({
  persist: false,
  restore: false,
  sync: false,
  durableState: false,
  network: false,
  callback: false,
  provider: false,
});

export const MEMORY_ADAPTER_CONTRACT = Object.freeze({
  contractVersion: MEMORY_ADAPTER_CONTRACT_VERSION,
  methods: Object.freeze(["persist", "restore", "sync"]),
  capabilities: MEMORY_ADAPTER_CAPABILITIES,
  availability: "unavailable",
});

export const unavailableMemoryAdapter = Object.freeze({
  capabilities: MEMORY_ADAPTER_CAPABILITIES,
  persist: () => {
    throw new Error("workspace memory persist unavailable");
  },
  restore: () => {
    throw new Error("workspace memory restore unavailable");
  },
  sync: () => {
    throw new Error("workspace memory sync unavailable");
  },
});

export const DEFAULT_UNAVAILABLE_MEMORY_ADAPTER = unavailableMemoryAdapter;

export function createUnavailableMemoryAdapter() {
  return unavailableMemoryAdapter;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertExactKeys(value, allowed, label) {
  if (!isRecord(value)) throw new TypeError(`${label} must be an object`);
  const extraKey = Object.keys(value).find((key) => !allowed.includes(key));
  if (extraKey) throw new TypeError(`${label} contains unsupported field: ${extraKey}`);
  return value;
}

function assertScope(scope) {
  assertExactKeys(scope, ["tenantId", "workspaceId"], "Memory scope");
  if (!scope || !isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("Memory requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

function assertEnvelope(record, scope, allowedActorRole) {
  if (!record || !isRecord(record)) {
    throw new TypeError("Memory operation requires an authenticated scope and actor");
  }
  for (const field of ["tenantId", "workspaceId", "actorId", "actorRole", "requestId"]) {
    if (!isNonEmptyString(record[field])) {
      throw new TypeError(`Memory.${field} is required`);
    }
  }
  if (record.tenantId !== scope.tenantId || record.workspaceId !== scope.workspaceId) {
    throw new TypeError("Memory scope mismatch");
  }
  if (record.actorRole !== allowedActorRole) {
    throw new TypeError("Unsupported memory actor role");
  }
  return record;
}

function assertRequestEnvelope(record, scope, allowedActorRole) {
  if (!record) {
    throw new TypeError("Memory operation requires an authenticated scope and actor");
  }
  assertExactKeys(record, [
    "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
  ], "Memory request");
  return assertEnvelope(record, scope, allowedActorRole);
}

export function redactMemoryContent(value) {
  if (typeof value !== "string") return value;
  return value
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/gi, "[REDACTED]")
    .replace(/\b(AWS[_-]?ACCESS[_-]?KEY[_-]?ID|AWS[_-]?SECRET[_-]?ACCESS[_-]?KEY|GITHUB[_-]?TOKEN|PRIVATE[_-]?TOKEN|CLIENT[_-]?SECRET|API[_-]?KEY|AUTH[_-]?TOKEN|SESSION[_-]?TOKEN|ACCESS[_-]?TOKEN|PASSWORD|CREDENTIAL|COOKIE)\b\s*[:=]\s*[^\r\n,;}]+/gi, "$1=[REDACTED]")
    .replace(/"(authorization|credential|private[_-]?key|aws[_-]?secret[_-]?access[_-]?key|client[_-]?secret|access[_-]?key|password|secret|api[_-]?key|auth[_-]?token|session[_-]?token|cookie|token|name|full[_-]?name|address|street|postal[_-]?code|zip[_-]?code)"\s*:\s*"[^"]*"/gi, '"$1": "[REDACTED]"')
    .replace(/\b(authorization|credential|private[_-]?key|aws[_-]?secret[_-]?access[_-]?key|client[_-]?secret|access[_-]?key|password|secret|api[_-]?key|auth[_-]?token|session[_-]?token|cookie|token|name|full[_-]?name|address|street|postal[_-]?code|zip[_-]?code)\b\s*[:=]\s*[^\r\n,;}]+/gi, "$1=[REDACTED]")
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED:EMAIL]")
    .replace(/\b(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, "[REDACTED:PHONE]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED:ID]")
    .replace(/\b(?:\d[ -]*){13,19}\b/g, "[REDACTED:CARD]")
    .replace(/\b(?:password|secret|credential|api[_-]?key|access[_-]?key|private[_-]?key|token)\b\s+(?:is|was|equals?)\s+[^\r\n,;.]+/gi, "[REDACTED]")
    .replace(/\b(name|full[_-]?name|address|street|postal[_-]?code|zip[_-]?code)\b\s*[:=]\s*[^\r\n,;]+/gi, "$1=[REDACTED]");
}

export function createWorkspaceMemory(input = {}) {
  assertExactKeys(input, ["scope", "persistence", "ttlMs"], "Workspace memory");
  const scope = assertScope(input.scope);
  if (input.persistence !== undefined && input.persistence !== "none") {
    throw new TypeError("Phase 4 foundations require persistence to remain disabled");
  }
  if (input.ttlMs !== undefined &&
      (!Number.isInteger(input.ttlMs) || input.ttlMs <= 0 ||
       input.ttlMs > MEMORY_DEFAULT_POLICY.ttlMs)) {
    throw new TypeError("Memory TTL must be a positive integer no greater than 30 days");
  }

  const ttlMs = input.ttlMs ?? MEMORY_DEFAULT_POLICY.ttlMs;
  const records = new Map();
  const cache = new Map();
  const audit = [];

  function auditEntry(event, recordId, outcome = "success", envelope, evidence = {}) {
    const actor = assertEnvelope(envelope, scope, "evolution-memory");
    audit.push(Object.freeze({
      event,
      recordId,
      outcome,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      requestId: actor.requestId,
      timestamp: new Date().toISOString(),
      ...evidence,
    }));
  }

  function pruneRecords(requestScope, now = Date.now()) {
    let removed = 0;
    for (const [recordId, record] of records) {
      if (record.state === "active" && record.expiresAtMs <= now) {
        records.set(recordId, tombstone(record, "expired"));
        cache.delete(recordId);
        removed += 1;
        auditEntry("memory.expire", recordId, "expired", requestScope, {
          cacheInvalidated: true,
          tombstone: true,
        });
      }
    }
    return removed;
  }

  function prune(requestScope, now = Date.now()) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    return pruneRecords(requestScope, now);
  }

  function write(inputRecord) {
    if (!inputRecord || typeof inputRecord !== "object") {
      throw new TypeError("Memory record is required");
    }
    assertExactKeys(inputRecord, [
      "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
      "recordId", "consentRef", "provenanceRef", "content", "classification",
    ], "Memory record");
    assertEnvelope(inputRecord, scope, "evolution-memory");
    for (const field of ["recordId", "consentRef", "provenanceRef", "content"]) {
      if (field === "content") {
        if (typeof inputRecord.content !== "string" || inputRecord.content.length === 0) {
          throw new TypeError("Memory.content is required");
        }
      } else if (!isNonEmptyString(inputRecord[field]) ||
                 !/^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(inputRecord[field])) {
        throw new TypeError(`Memory.${field} must be an audit reference`);
      }
    }

    pruneRecords(inputRecord);
    if (records.has(inputRecord.recordId)) {
      throw new TypeError("Memory recordId is duplicate and immutable lineage already exists");
    }
    const now = Date.now();
    if (/liveMutation|activation|promotion|dispatch workers|executeTool|run shell|direct MCP|publish|deployment/gi.test(inputRecord.content)) {
      throw new TypeError("Memory content contains prohibited executable or live-operation instructions");
    }
    const record = Object.freeze({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: inputRecord.actorId,
      actorRole: inputRecord.actorRole,
      requestId: inputRecord.requestId,
      recordId: inputRecord.recordId,
      consentRef: inputRecord.consentRef,
      provenanceRef: inputRecord.provenanceRef,
      content: redactMemoryContent(inputRecord.content),
      state: "active",
      classification: inputRecord.classification ?? "workspace",
      createdAtMs: now,
      expiresAtMs: now + ttlMs,
      expiresAt: new Date(now + ttlMs).toISOString(),
    });
    records.set(record.recordId, record);
    cache.delete(record.recordId);
    auditEntry("memory.write", record.recordId, "success", inputRecord);
    return { ...record };
  }

  function retrieve(recordId, requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    pruneRecords(requestScope);
    if (cache.has(recordId)) {
      const cached = cache.get(recordId);
      if (cached.state !== "active") {
        cache.delete(recordId);
      } else {
        auditEntry("memory.retrieve.cache", recordId, "success", requestScope);
        return { ...cached };
      }
    }
    const record = records.get(recordId);
    if (!record || record.state !== "active") return null;
    cache.set(recordId, record);
    auditEntry("memory.retrieve.provenance", recordId, "success", requestScope);
    return {
      ...record,
      provenanceRef: record.provenanceRef,
      consentRef: record.consentRef,
    };
  }

  function remove(recordId, requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const record = records.get(recordId);
    const removed = Boolean(record && record.state === "active");
    if (removed) records.set(recordId, tombstone(record, "deleted"));
    cache.delete(recordId);
    auditEntry("memory.delete", recordId, removed ? "deleted" : "not_found", requestScope, {
      cacheInvalidated: true,
      tombstone: removed,
    });
    return removed;
  }

  function invalidateCache(recordId, requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const removed = cache.delete(recordId);
    auditEntry("memory.cache.invalidate", recordId, removed ? "success" : "not_found", requestScope);
    return removed;
  }

  function exportForWorkspace(requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    pruneRecords(requestScope);
    auditEntry("memory.export", "workspace", "success", requestScope);
    return Object.freeze({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      persistence: "none",
      durable: false,
      adapter: "unavailable",
      records: Object.freeze([...records.values()].map((record) =>
        Object.freeze({ ...record }))),
    });
  }

  function withdraw(recordId, requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const record = records.get(recordId);
    if (!record || record.state !== "active") {
      auditEntry("memory.withdraw", recordId, "not_found", requestScope);
      return false;
    }
    records.set(recordId, tombstone(record, "withdrawn"));
    cache.delete(recordId);
    auditEntry("memory.withdraw", recordId, "withdrawn", requestScope, {
      cacheInvalidated: true,
      tombstone: true,
    });
    return true;
  }

  function tombstone(record, state) {
    if (!MEMORY_STATES.includes(state) || state === "active") {
      throw new TypeError("Memory tombstone state is invalid");
    }
    return Object.freeze({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      recordId: record.recordId,
      consentRef: record.consentRef,
      provenanceRef: record.provenanceRef,
      state,
      contentExcluded: true,
      cacheInvalidated: true,
      createdAtMs: record.createdAtMs,
      expiresAtMs: record.expiresAtMs,
      expiresAt: record.expiresAt,
      tombstonedAt: new Date().toISOString(),
    });
  }

  function endSession(requestScope) {
    assertRequestEnvelope(requestScope, scope, "evolution-memory");
    const removedRecords = [...records.values()].filter((record) =>
      record.state === "active").length;
    const removedCache = cache.size;
    records.clear();
    cache.clear();
    auditEntry("memory.session.end", "session", "success", requestScope);
    return { removedRecords, removedCache };
  }

  return Object.freeze({
    scope,
    policy: Object.freeze({
      ...MEMORY_DEFAULT_POLICY,
      ttlMs,
    }),
    write,
    retrieve,
    remove,
    withdraw,
    prune,
    invalidateCache,
    exportForWorkspace,
    endSession,
    adapter: unavailableMemoryAdapter,
    adapterContract: MEMORY_ADAPTER_CONTRACT,
    getAudit: () => Object.freeze(audit.map((entry) => Object.freeze({ ...entry }))),
  });
}
