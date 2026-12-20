function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertScope(scope) {
  if (!scope || !isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("Knowledge exchange requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

export function createSanitizedKnowledgeExchange(input = {}) {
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

  const records = new Map();
  const cache = new Map();
  const withdrawnSources = new Set();
  const audit = [];

  function auditEntry(event, recordId, outcome = "success") {
    audit.push(Object.freeze({
      event,
      recordId,
      outcome,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      timestamp: new Date().toISOString(),
    }));
  }

  function contribute(inputRecord = {}) {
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
    if (inputRecord.tenantId !== scope.tenantId ||
        inputRecord.workspaceId !== scope.workspaceId) {
      throw new TypeError("Knowledge scope mismatch");
    }
    if (!allowlist.includes(inputRecord.tenantId)) {
      throw new TypeError("Tenant is not allowlisted");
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

    const record = Object.freeze({
      contractVersion: "1.0.0",
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      recordId: inputRecord.recordId,
      sourceRef: inputRecord.sourceRef,
      provenanceRef: inputRecord.provenanceRef,
      classification: inputRecord.classification,
      contentRef: inputRecord.contentRef && /^audit:/.test(inputRecord.contentRef)
        ? inputRecord.contentRef
        : null,
      withdrawn: false,
      cacheInvalidated: false,
    });
    records.set(record.recordId, record);
    cache.delete(record.recordId);
    auditEntry("knowledge.contribute", record.recordId);
    return { ...record };
  }

  function withdraw(recordId, sourceRef) {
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
    if (record) {
      records.set(recordId, Object.freeze({ ...record, withdrawn: true, cacheInvalidated: true }));
    }
    if (resolvedSourceRef) {
      withdrawnSources.add(resolvedSourceRef);
      for (const [matchingId, matchingRecord] of records) {
        if (matchingRecord.sourceRef === resolvedSourceRef) {
          records.set(matchingId, Object.freeze({
            ...matchingRecord,
            withdrawn: true,
            cacheInvalidated: true,
          }));
          cache.delete(matchingId);
        }
      }
    }
    cache.delete(recordId);
    auditEntry("knowledge.withdraw", recordId);
    return record ? true : false;
  }

  function invalidateCache(recordId) {
    const removed = cache.delete(recordId);
    if (records.has(recordId)) {
      const record = records.get(recordId);
      records.set(recordId, Object.freeze({ ...record, cacheInvalidated: true }));
    }
    auditEntry("knowledge.cache.invalidate", recordId, removed ? "success" : "not_found");
    return removed;
  }

  function retrieve(recordId, requestScope) {
    if (!requestScope ||
        requestScope.tenantId !== scope.tenantId ||
        requestScope.workspaceId !== scope.workspaceId) {
      throw new TypeError("Knowledge retrieval scope mismatch");
    }
    const record = records.get(recordId);
    if (!record || record.withdrawn) return null;
    cache.set(recordId, record);
    auditEntry("knowledge.retrieve", recordId);
    return { ...record };
  }

  function abstainSource(sourceRef) {
    if (!isNonEmptyString(sourceRef) || !/^audit:/.test(sourceRef)) {
      throw new TypeError("Knowledge sourceRef must be an audit reference");
    }
    withdrawnSources.add(sourceRef);
    for (const [recordId, record] of records) {
      if (record.sourceRef === sourceRef) {
        records.set(recordId, Object.freeze({
          ...record,
          withdrawn: true,
          cacheInvalidated: true,
        }));
        cache.delete(recordId);
      }
    }
    auditEntry("knowledge.source.abstain", sourceRef);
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
