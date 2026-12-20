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

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertScope(scope) {
  if (!scope || !isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("Memory requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

function assertEnvelope(record, scope, allowedActorRole) {
  if (!record || typeof record !== "object") {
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

  function auditEntry(event, recordId, outcome = "success", envelope) {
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
    }));
  }

  function prune(requestScope, now = Date.now()) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    let removed = 0;
    for (const [recordId, record] of records) {
      if (record.expiresAtMs <= now) {
        records.delete(recordId);
        cache.delete(recordId);
        removed += 1;
        auditEntry("memory.expire", recordId, "expired", record);
      }
    }
    return removed;
  }

  function write(inputRecord) {
    if (!inputRecord || typeof inputRecord !== "object") {
      throw new TypeError("Memory record is required");
    }
    assertEnvelope(inputRecord, scope, "evolution-memory");
    for (const field of ["recordId", "consentRef", "provenanceRef", "content"]) {
      if (field === "content") {
        if (typeof inputRecord.content !== "string" || inputRecord.content.length === 0) {
          throw new TypeError("Memory.content is required");
        }
      } else if (!isNonEmptyString(inputRecord[field]) ||
                 !/^audit:/.test(inputRecord[field])) {
        throw new TypeError(`Memory.${field} must be an audit reference`);
      }
    }

    prune(inputRecord);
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
    assertEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    prune(requestScope);
    if (cache.has(recordId)) {
      auditEntry("memory.retrieve.cache", recordId, "success", requestScope);
      return { ...cache.get(recordId) };
    }
    const record = records.get(recordId);
    if (!record) return null;
    cache.set(recordId, record);
    auditEntry("memory.retrieve.provenance", recordId, "success", requestScope);
    return {
      ...record,
      provenanceRef: record.provenanceRef,
      consentRef: record.consentRef,
    };
  }

  function remove(recordId, requestScope) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const removed = records.delete(recordId);
    cache.delete(recordId);
    auditEntry("memory.delete", recordId, removed ? "success" : "not_found", requestScope);
    return removed;
  }

  function invalidateCache(recordId, requestScope) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const removed = cache.delete(recordId);
    auditEntry("memory.cache.invalidate", recordId, removed ? "success" : "not_found", requestScope);
    return removed;
  }

  function exportForWorkspace(requestScope) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    prune(requestScope);
    auditEntry("memory.export", "workspace", "success", requestScope);
    return Object.freeze({
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      persistence: "none",
      records: [...records.values()].map((record) => ({ ...record })),
    });
  }

  function withdraw(recordId, requestScope) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Memory recordId is required");
    }
    const record = records.get(recordId);
    if (!record) {
      auditEntry("memory.withdraw", recordId, "not_found", requestScope);
      return false;
    }
    records.delete(recordId);
    cache.delete(recordId);
    auditEntry("memory.withdraw", recordId, "withdrawn", requestScope);
    return true;
  }

  function endSession(requestScope) {
    assertEnvelope(requestScope, scope, "evolution-memory");
    const removedRecords = records.size;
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
    getAudit: () => audit.map((entry) => ({ ...entry })),
  });
}
