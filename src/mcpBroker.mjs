import { normalizeCatalogTopK } from "./governanceContracts.mjs";

const DEFAULT_RETRY_COUNT = 2;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_CONCURRENT = 4;

export const MCP_DEFAULT_POLICY = Object.freeze({
  defaultAllow: false,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  retries: DEFAULT_RETRY_COUNT,
  maxConcurrency: DEFAULT_MAX_CONCURRENT,
  networkRequiresTls: true,
  allowInboundListener: false,
  preferredTransports: Object.freeze(["stdio", "loopback"]),
});

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertScope(scope) {
  if (!scope || !isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("MCP broker requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

function assertCallEnvelope(call, scope) {
  if (!call || typeof call !== "object") {
    throw new TypeError("MCP call is required");
  }
  for (const field of ["tenantId", "workspaceId", "actorId", "actorRole", "requestId"]) {
    if (!isNonEmptyString(call[field])) {
      throw new TypeError(`MCP call.${field} is required`);
    }
  }
  if (call.tenantId !== scope.tenantId || call.workspaceId !== scope.workspaceId) {
    throw new TypeError("MCP call scope mismatch");
  }
  if (call.actorRole !== "evolution-mcp") {
    throw new TypeError("Unsupported MCP call actor role");
  }
  return call;
}

function validateArgsReference(argsRef) {
  if (argsRef === undefined || argsRef === null) return null;
  if (!isNonEmptyString(argsRef) || !/^audit:\/\/[A-Za-z0-9._~:/?-]+$/.test(argsRef)) {
    throw new TypeError("MCP argsRef must be an immutable audit reference");
  }
  return argsRef;
}

function containsForbiddenRawInput(call) {
  const forbiddenKeys = new Set([
    "args", "payload", "content", "prompt", "response",
    "secret", "password", "credential", "authorization", "token",
  ]);
  return Object.keys(call).some((key) => forbiddenKeys.has(key));
}

function resolvePolicy(inputPolicy = {}) {
  if (!inputPolicy || typeof inputPolicy !== "object" || Array.isArray(inputPolicy)) {
    throw new TypeError("MCP policy must be an object");
  }
  const timeoutMs = inputPolicy.timeoutMs ?? MCP_DEFAULT_POLICY.timeoutMs;
  const retries = inputPolicy.retries ?? MCP_DEFAULT_POLICY.retries;
  const maxConcurrency = inputPolicy.maxConcurrency ?? MCP_DEFAULT_POLICY.maxConcurrency;
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 ||
      timeoutMs > MCP_DEFAULT_POLICY.timeoutMs ||
      !Number.isInteger(retries) || retries < 0 ||
      retries > MCP_DEFAULT_POLICY.retries ||
      !Number.isInteger(maxConcurrency) || maxConcurrency <= 0 ||
      maxConcurrency > MCP_DEFAULT_POLICY.maxConcurrency) {
    throw new TypeError("MCP policy exceeds the bounded production defaults");
  }
  return Object.freeze({
    ...MCP_DEFAULT_POLICY,
    timeoutMs,
    retries,
    maxConcurrency,
  });
}

function validateSecretRef(secretRef, scope) {
  if (!isNonEmptyString(secretRef) || !/^secret-ref:[A-Za-z0-9._:-]+$/.test(secretRef)) {
    throw new TypeError("MCP credentials must use opaque secret-ref values");
  }
  const canonicalPrefix = `secret-ref:${scope.tenantId}.${scope.workspaceId}.`;
  if (!secretRef.startsWith(canonicalPrefix) ||
      secretRef.slice(canonicalPrefix.length).length === 0) {
    throw new TypeError("MCP secret-ref must be bound to the broker tenant and workspace scope");
  }
  return secretRef;
}

export function createMcpBroker(input = {}) {
  const scope = assertScope(input.scope);
  if (!Array.isArray(input.allowlist)) {
    throw new TypeError("MCP allowlist is required and defaults to empty");
  }
  const policy = resolvePolicy(input.policy);

  const allowlistKeys = new Set();
  const allowlist = Object.freeze(input.allowlist.map((entry) => {
    if (!entry || !isNonEmptyString(entry.serverId) ||
        !isNonEmptyString(entry.toolName)) {
      throw new TypeError("MCP allowlist entries require serverId and toolName");
    }
    if (!["stdio", "loopback", "network"].includes(entry.transport)) {
      throw new TypeError("Unsupported MCP transport");
    }
    if (entry.inboundListener === true) {
      throw new TypeError("Inbound MCP listeners are prohibited");
    }
    if (entry.transport === "stdio" && (entry.destination || entry.tls !== undefined)) {
      throw new TypeError("stdio MCP entries must not declare network destinations");
    }
    if (entry.transport === "loopback") {
      if (entry.destination !== undefined && entry.destination !== null) {
        if (!["localhost", "127.0.0.1", "::1"].includes(entry.destination)) {
          throw new TypeError("Loopback MCP destinations must use a loopback address");
        }
      }
      if (entry.tls === true) {
        throw new TypeError("Loopback MCP entries must not claim TLS network transport");
      }
    }
    if (entry.transport === "network") {
      if (entry.tls !== true || !isNonEmptyString(entry.destination)) {
        throw new TypeError("Network MCP entries require TLS and an explicit destination");
      }
    }
    const key = [
      entry.serverId,
      entry.toolName,
      entry.transport,
      entry.destination ?? "",
    ].join("|");
    if (allowlistKeys.has(key)) {
      throw new TypeError("MCP allowlist contains duplicate exact entries");
    }
    allowlistKeys.add(key);
    const secretRef = entry.secretRef ? validateSecretRef(entry.secretRef, scope) : null;
    return Object.freeze({
      serverId: entry.serverId,
      toolName: entry.toolName,
      transport: entry.transport,
      destination: entry.destination ?? null,
      tls: entry.transport === "network" ? true : entry.tls === true,
      inboundListener: false,
      secretRef,
    });
  }));

  const audit = [];
  let active = 0;
  const waiters = [];

  function auditEntry(entry) {
    const record = Object.freeze({
      ...entry,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      timestamp: new Date().toISOString(),
    });
    audit.push(record);
  }

  async function acquire() {
    if (active < policy.maxConcurrency) {
      active += 1;
      return;
    }
    await new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        timeout: setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          reject(new Error("MCP concurrency wait timed out"));
        }, policy.timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  function release() {
    active -= 1;
    const next = waiters.shift();
    if (next) {
      clearTimeout(next.timeout);
      active += 1;
      next.resolve();
    }
  }

  async function executeTool(inputCall) {
    const call = assertCallEnvelope(inputCall, scope);
    if (containsForbiddenRawInput(call)) {
      throw new TypeError("MCP calls must use argsRef and must not carry raw secret-bearing arguments");
    }
    const argsRef = validateArgsReference(call.argsRef);
    if (!isNonEmptyString(inputCall.serverId) || !isNonEmptyString(inputCall.toolName)) {
      throw new TypeError("MCP call requires serverId and toolName");
    }

    const entry = allowlist.find((candidate) =>
      candidate.serverId === inputCall.serverId &&
      candidate.toolName === inputCall.toolName &&
      candidate.transport === inputCall.transport);
    if (!entry) {
      auditEntry({
        event: "mcp.call",
        outcome: "denied",
        serverId: inputCall.serverId,
        toolName: inputCall.toolName,
        transport: inputCall.transport ?? null,
        argsRef,
        actorId: call.actorId,
        actorRole: call.actorRole,
        requestId: call.requestId,
        reason: "default-deny allowlist",
      });
      throw new Error("MCP call denied by default-deny allowlist");
    }
    if (entry.transport === "network" &&
        (inputCall.destination !== entry.destination || inputCall.tls !== true)) {
      auditEntry({
        event: "mcp.call",
        outcome: "denied",
        serverId: inputCall.serverId,
        toolName: inputCall.toolName,
        transport: inputCall.transport,
        argsRef,
        actorId: call.actorId,
        actorRole: call.actorRole,
        requestId: call.requestId,
        reason: "network destination or TLS mismatch",
      });
      throw new Error("MCP network destination or TLS mismatch");
    }
    if (!inputCall.execute || typeof inputCall.execute !== "function") {
      throw new TypeError("MCP call requires an injected execution function");
    }

    try {
      await acquire();
    } catch (error) {
      auditEntry({
        event: "mcp.call",
        outcome: "failure",
        serverId: entry.serverId,
        toolName: entry.toolName,
        transport: entry.transport,
        argsRef,
        actorId: call.actorId,
        actorRole: call.actorRole,
        requestId: call.requestId,
        reason: "concurrency limit reached",
      });
      throw error;
    }
    try {
      for (let attempt = 0; attempt <= policy.retries; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), policy.timeoutMs);
        try {
          const result = await Promise.race([
            Promise.resolve(inputCall.execute({
              secretRef: entry.secretRef,
              argsRef,
              signal: controller.signal,
            })),
            new Promise((_, reject) => {
              controller.signal.addEventListener("abort", () => {
                reject(new Error("MCP call timed out"));
              }, { once: true });
            }),
          ]);
          clearTimeout(timer);
          auditEntry({
            event: "mcp.call",
            outcome: "success",
            serverId: entry.serverId,
            toolName: entry.toolName,
            transport: entry.transport,
            attempt,
            timeoutMs: policy.timeoutMs,
            argsRef,
            actorId: call.actorId,
            actorRole: call.actorRole,
            requestId: call.requestId,
          });
          return result;
        } catch (error) {
          clearTimeout(timer);
          const reason = error?.message === "MCP call timed out"
            ? "execution timeout"
            : "execution failed";
          auditEntry({
            event: "mcp.retry",
            outcome: attempt < policy.retries ? "retrying" : "failure",
            serverId: entry.serverId,
            toolName: entry.toolName,
            transport: entry.transport,
            attempt,
            timeoutMs: policy.timeoutMs,
            argsRef,
            actorId: call.actorId,
            actorRole: call.actorRole,
            requestId: call.requestId,
            reason,
          });
        }
      }
      auditEntry({
        event: "mcp.call",
        outcome: "failure",
        serverId: entry.serverId,
        toolName: entry.toolName,
        transport: entry.transport,
        retries: policy.retries,
        timeoutMs: policy.timeoutMs,
        argsRef,
        actorId: call.actorId,
        actorRole: call.actorRole,
        requestId: call.requestId,
      });
      throw new Error("MCP call failed");
    } finally {
      release();
    }
  }

  function getCatalog(input = {}) {
    assertCallEnvelope({
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      requestId: input.requestId,
    }, scope);
    const catalogTopK = normalizeCatalogTopK(input.topK);
    const requestedTopK = catalogTopK.requestedTopK;
    const limit = catalogTopK.effectiveTopK;
    auditEntry({
      event: "mcp.catalog.list",
      outcome: "success",
      actorId: input.actorId,
      actorRole: input.actorRole,
      requestId: input.requestId,
      resultCount: Math.min(limit, allowlist.length),
      ...(requestedTopK > 5
        ? {
          warning: "legacy-top-k-clamped",
          requestedTopK,
          effectiveTopK: limit,
        }
        : {}),
    });
    const result = allowlist.slice(0, limit).map((entry) =>
      Object.freeze({
        serverId: entry.serverId,
        toolName: entry.toolName,
        transport: entry.transport,
        destination: entry.destination,
        tls: entry.tls,
        inboundListener: false,
        credentialRef: entry.secretRef ? "opaque" : null,
      }));
    Object.defineProperties(result, {
      topK: { value: limit, enumerable: true },
      migrationWarning: {
        value: catalogTopK.migrationWarning,
        enumerable: true,
      },
    });
    return Object.freeze(result);
  }

  function getCatalogResource(input = {}) {
    assertCallEnvelope({
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      requestId: input.requestId,
    }, scope);
    if (!isNonEmptyString(input.resourceRef) || !/^audit:\//.test(input.resourceRef)) {
      throw new TypeError("MCP catalog resourceRef must be an audit reference");
    }
    if (!isNonEmptyString(input.serverId) || !isNonEmptyString(input.toolName)) {
      throw new TypeError("MCP catalog resource requires serverId and toolName");
    }
    const entry = allowlist.find((candidate) =>
      candidate.serverId === input.serverId &&
      candidate.toolName === input.toolName &&
      (input.transport === undefined || candidate.transport === input.transport));
    if (!entry) {
      auditEntry({
        event: "mcp.catalog.resource",
        outcome: "denied",
        actorId: input.actorId,
        actorRole: input.actorRole,
        requestId: input.requestId,
        resourceRef: input.resourceRef,
        serverId: input.serverId,
        toolName: input.toolName,
        reason: "default-deny allowlist",
      });
      throw new Error("MCP catalog resource denied by default-deny allowlist");
    }
    auditEntry({
      event: "mcp.catalog.resource",
      outcome: "success",
      actorId: input.actorId,
      actorRole: input.actorRole,
      requestId: input.requestId,
      resourceRef: input.resourceRef,
      serverId: entry.serverId,
      toolName: entry.toolName,
      transport: entry.transport,
    });
    return Object.freeze({
      serverId: entry.serverId,
      toolName: entry.toolName,
      transport: entry.transport,
      resourceRef: input.resourceRef,
      activation: false,
      executionRequested: false,
      liveMutation: false,
    });
  }

  return Object.freeze({
    scope,
    allowlist,
    policy,
    executeTool,
    getCatalog,
    getCatalogResource,
    getAudit: () => audit.map((entry) => ({ ...entry })),
  });
}
