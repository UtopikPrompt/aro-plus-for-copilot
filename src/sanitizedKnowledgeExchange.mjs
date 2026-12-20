function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertScope(scope) {
  if (!scope || !isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("Knowledge exchange requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

function assertEnvelope(record, scope) {
  if (!record || typeof record !== "object") {
    throw new TypeError("Knowledge exchange requires an authenticated scope and actor");
  }
  for (const field of ["tenantId", "workspaceId", "actorId", "actorRole", "requestId"]) {
    if (!isNonEmptyString(record[field])) {
      throw new TypeError(`Knowledge.${field} is required`);
    }
  }
  if (record.tenantId !== scope.tenantId || record.workspaceId !== scope.workspaceId) {
    throw new TypeError("Knowledge scope mismatch");
  }
  if (record.actorRole !== "evolution-knowledge") {
    throw new TypeError("Unsupported knowledge actor role");
  }
  return record;
}

export function redactSanitizedKnowledgeContent(value) {
  if (typeof value !== "string") return value;
  return value
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/gi, "[REDACTED]")
    .replace(/\b(AWS[_-]?ACCESS[_-]?KEY[_-]?ID|AWS[_-]?SECRET[_-]?ACCESS[_-]?KEY|GITHUB[_-]?TOKEN|PRIVATE[_-]?TOKEN|CLIENT[_-]?SECRET|API[_-]?KEY|AUTH[_-]?TOKEN|SESSION[_-]?TOKEN|ACCESS[_-]?TOKEN|PASSWORD|CREDENTIAL|COOKIE|TOKEN)\b\s*[:=]\s*[^\r\n,;}]+/gi, "$1=[REDACTED]")
    .replace(/"(authorization|credential|private[_-]?key|aws[_-]?secret[_-]?access[_-]?key|client[_-]?secret|access[_-]?key|password|secret|api[_-]?key|auth[_-]?token|session[_-]?token|cookie|token|name|full[_-]?name|address|street|postal[_-]?code|zip[_-]?code)"\s*:\s*"[^"]*"/gi, '"$1": "[REDACTED]"')
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED:EMAIL]")
    .replace(/\b(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, "[REDACTED:PHONE]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED:ID]")
    .replace(/\b(?:\d[ -]*){13,19}\b/g, "[REDACTED:CARD]")
    .replace(/\b(name|full[_-]?name|address|street|postal[_-]?code|zip[_-]?code)\b\s*[:=]\s*[^\r\n,;]+/gi, "$1=[REDACTED]");
}

export function createSanitizedKnowledgeExchange(input = {}) {
  const factoryAllowedKeys = ["optIn", "scope", "tenantAllowlist", "tenantAllowlistRef"];
  const extraFactoryKey = Object.keys(input).find((key) => !factoryAllowedKeys.includes(key));
  if (extraFactoryKey) {
    throw new TypeError(`Knowledge exchange contains unsupported field: ${extraFactoryKey}`);
  }
  const scope = assertScope(input.scope);
  if (input.optIn !== true) {
    throw new TypeError("Knowledge exchange requires explicit opt-in");
  }

  const allowlist = Array.isArray(input.tenantAllowlist)
    ? [...new Set(input.tenantAllowlist.filter(isNonEmptyString))]
    : [];
  if (!allowlist.includes(scope.tenantId)) {
    throw new TypeError("Tenant is not allowlisted for knowledge exchange");
  }
  if (!isNonEmptyString(input.tenantAllowlistRef) ||
      !/^audit:/.test(input.tenantAllowlistRef)) {
    throw new TypeError("Knowledge tenantAllowlistRef must be an audit reference");
  }
  const tenantAllowlistRef = input.tenantAllowlistRef;

  const records = new Map();
  const cache = new Map();
  const withdrawnSources = new Set();
  const audit = [];

  function auditEntry(event, recordId, outcome = "success", envelope) {
    const actor = assertEnvelope(envelope, scope);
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

  function contribute(inputRecord = {}) {
    assertEnvelope(inputRecord, scope);
    const allowedKeys = [
      "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
      "recordId", "sourceRef", "provenanceRef", "classification", "contentRef", "content",
    ];
    const extraKey = Object.keys(inputRecord).find((key) => !allowedKeys.includes(key));
    if (extraKey) {
      throw new TypeError(`Knowledge exchange contains unsupported field: ${extraKey}`);
    }
    if (!inputRecord.sourceRef || !/^audit:/.test(inputRecord.sourceRef)) {
      throw new TypeError("Knowledge.sourceRef must be an audit reference");
    }
    if (!isNonEmptyString(inputRecord.recordId) ||
        !isNonEmptyString(inputRecord.provenanceRef) ||
        !/^audit:/.test(inputRecord.provenanceRef)) {
      throw new TypeError("Knowledge recordId and audit provenanceRef are required");
    }
    if (!isNonEmptyString(inputRecord.content) ||
        !isNonEmptyString(inputRecord.classification)) {
      throw new TypeError("Knowledge content and classification are required");
    }
    if (!["sanitized", "public", "internal"].includes(inputRecord.classification)) {
      throw new TypeError("Knowledge classification must be public, internal, or sanitized");
    }
    if (!isNonEmptyString(inputRecord.contentRef) ||
        !/^audit:/.test(inputRecord.contentRef)) {
      throw new TypeError("Knowledge contentRef must be an audit reference");
    }
    if (inputRecord.tenantId !== scope.tenantId ||
        inputRecord.workspaceId !== scope.workspaceId) {
      throw new TypeError("Knowledge scope mismatch");
    }
    if (!allowlist.includes(inputRecord.tenantId)) {
      throw new TypeError("Tenant is not allowlisted");
    }
    if (records.has(inputRecord.recordId)) {
      throw new TypeError("Knowledge recordId is duplicate and immutable lineage already exists");
    }
    if (withdrawnSources.has(inputRecord.sourceRef)) {
      throw new TypeError("Knowledge source has been withdrawn");
    }
    if (/password|secret|credential|api[_-]?key|bearer|-----BEGIN/gi.test(inputRecord.content)) {
      throw new TypeError("Knowledge content contains prohibited secret-bearing content");
    }
    if (/memoryContent|memory[-\s]?content|fine[-\s]?tune|live[-\s]?routing|activation|promotion|training|publish|publication|sign|signing|deploy|deployment/gi.test(inputRecord.content)) {
      throw new TypeError("Knowledge content contains prohibited operational content");
    }
    if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{3}-\d{2}-\d{4}\b|(?:\d[ -]*){13,19}\b/gi.test(inputRecord.recordId)) {
      throw new TypeError("Knowledge recordId contains prohibited identifier content");
    }
    const redactedContent = redactSanitizedKnowledgeContent(inputRecord.content);
    if (typeof redactedContent !== "string" || redactedContent.trim().length === 0 ||
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{3}-\d{2}-\d{4}\b|(?:\d[ -]*){13,19}\b|\b(?:token|password|secret|credential|api[_-]?key)\b\s*[:=]\s*(?!\[REDACTED\])[^\r\n,;}]+/gi.test(redactedContent)) {
      throw new TypeError("Knowledge content could not be reduced to a redacted shareable form");
    }

    const record = Object.freeze({
      contractVersion: "1.0.0",
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: inputRecord.actorId,
      actorRole: inputRecord.actorRole,
      requestId: inputRecord.requestId,
      recordId: inputRecord.recordId,
      knowledgeId: inputRecord.recordId,
      sourceRef: inputRecord.sourceRef,
      provenanceRef: inputRecord.provenanceRef,
      tenantAllowlistRef,
      classification: inputRecord.classification,
      contentRef: inputRecord.contentRef,
      state: "contributed",
      withdrawalRef: null,
      rawSourceExcluded: true,
      redacted: true,
      liveMutation: false,
      activation: false,
      withdrawn: false,
      cacheInvalidated: false,
    });
    records.set(record.recordId, record);
    cache.delete(record.recordId);
    auditEntry("knowledge.contribute", record.recordId, "success", inputRecord);
    return { ...record };
  }

  function withdraw(recordId, sourceRef, requestScope) {
    if (sourceRef && typeof sourceRef === "object") {
      requestScope = sourceRef;
      sourceRef = undefined;
    }
    assertEnvelope(requestScope, scope);
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Knowledge recordId is required");
    }
    const record = records.get(recordId);
    const resolvedSourceRef = isNonEmptyString(sourceRef)
      ? sourceRef
      : record?.sourceRef;
    if (sourceRef !== undefined && (!isNonEmptyString(sourceRef) || !/^audit:/.test(sourceRef))) {
      throw new TypeError("Knowledge sourceRef must be an audit reference");
    }
    if (resolvedSourceRef && !/^audit:/.test(resolvedSourceRef)) {
      throw new TypeError("Knowledge sourceRef must be an audit reference");
    }
    if (record && sourceRef !== undefined && record.sourceRef !== sourceRef) {
      throw new TypeError("Knowledge withdrawal sourceRef does not match the record");
    }
    if (record) {
      records.set(recordId, Object.freeze({
        ...record,
        state: "withdrawn",
        withdrawalRef: resolvedSourceRef,
        withdrawn: true,
        cacheInvalidated: true,
      }));
    }
    if (resolvedSourceRef) {
      withdrawnSources.add(resolvedSourceRef);
      for (const [matchingId, matchingRecord] of records) {
        if (matchingRecord.sourceRef === resolvedSourceRef) {
          records.set(matchingId, Object.freeze({
            ...matchingRecord,
            state: "withdrawn",
            withdrawalRef: resolvedSourceRef,
            withdrawn: true,
            cacheInvalidated: true,
          }));
          cache.delete(matchingId);
        }
      }
    }
    cache.delete(recordId);
    auditEntry("knowledge.withdraw", recordId, "success", requestScope);
    return record ? true : false;
  }

  function invalidateCache(recordId, requestScope) {
    assertEnvelope(requestScope, scope);
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Knowledge recordId is required");
    }
    const removed = cache.delete(recordId);
    if (records.has(recordId)) {
      const record = records.get(recordId);
      records.set(recordId, Object.freeze({ ...record, cacheInvalidated: true }));
    }
    auditEntry("knowledge.cache.invalidate", recordId, removed ? "success" : "not_found", requestScope);
    return removed;
  }

  function retrieve(recordId, requestScope) {
    assertEnvelope(requestScope, scope);
    if (!isNonEmptyString(recordId)) {
      throw new TypeError("Knowledge recordId is required");
    }
    const record = records.get(recordId);
    if (!record || record.withdrawn) return null;
    cache.set(recordId, record);
    auditEntry("knowledge.retrieve", recordId, "success", requestScope);
    return { ...record };
  }

  function abstainSource(sourceRef, requestScope) {
    assertEnvelope(requestScope, scope);
    if (!isNonEmptyString(sourceRef) || !/^audit:/.test(sourceRef)) {
      throw new TypeError("Knowledge sourceRef must be an audit reference");
    }
    withdrawnSources.add(sourceRef);
    for (const [recordId, record] of records) {
      if (record.sourceRef === sourceRef) {
        records.set(recordId, Object.freeze({
          ...record,
          state: "withdrawn",
          withdrawalRef: sourceRef,
          withdrawn: true,
          cacheInvalidated: true,
        }));
        cache.delete(recordId);
      }
    }
    auditEntry("knowledge.source.abstain", sourceRef, "success", requestScope);
    return true;
  }

  return Object.freeze({
    scope,
    optIn: true,
    tenantAllowlist: Object.freeze([...allowlist]),
    contribute,
    withdraw,
    invalidateCache,
    retrieve,
    abstainSource,
    getAudit: () => Object.freeze(audit.map((entry) => Object.freeze({ ...entry }))),
  });
}
