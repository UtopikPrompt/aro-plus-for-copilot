import { normalizeCatalogTopK } from "./governanceContracts.mjs";
import {
  MCP_SANDBOX_POLICY_BOUNDS,
  assertOpaqueReference,
  createDisabledSandboxAdapter,
  createOpaqueReference,
  createUnavailableSecretResolver,
  validateSandboxAdapter,
  validateSecretResolver,
} from "./mcpSandboxContracts.mjs";

export const MCP_DEFAULT_POLICY = Object.freeze({
  defaultAllow: false,
  timeoutMs: MCP_SANDBOX_POLICY_BOUNDS.timeoutMs,
  retries: MCP_SANDBOX_POLICY_BOUNDS.retries,
  maxConcurrency: MCP_SANDBOX_POLICY_BOUNDS.maxConcurrency,
  maxOutputBytes: MCP_SANDBOX_POLICY_BOUNDS.maxOutputBytes,
  maxMemoryMb: MCP_SANDBOX_POLICY_BOUNDS.maxMemoryMb,
  networkRequiresTls: true,
  allowInboundListener: false,
  preferredTransports: Object.freeze(["stdio", "loopback"]),
});

const CALL_FIELDS = Object.freeze([
  "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
  "serverId", "toolName", "transport", "argsRef", "destination", "tls",
]);
const IDENTITY_FIELDS = Object.freeze([
  "tenantId", "workspaceId", "actorId", "actorRole", "requestId",
]);
const ALLOWLIST_FIELDS = Object.freeze([
  "serverId", "toolName", "transport", "destination", "tls",
  "inboundListener", "secretRef",
]);
const POLICY_FIELDS = Object.freeze([
  "timeoutMs", "retries", "maxConcurrency", "maxOutputBytes", "maxMemoryMb",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertExactKeys(value, allowed, label) {
  if (!isRecord(value)) throw new TypeError(`${label} must be an object`);
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new TypeError(`${label} contains an unsupported field`);
  }
  return value;
}

function assertScope(scope) {
  assertExactKeys(scope, ["tenantId", "workspaceId"], "MCP scope");
  if (!isNonEmptyString(scope.tenantId) || !isNonEmptyString(scope.workspaceId)) {
    throw new TypeError("MCP broker requires tenantId and workspaceId");
  }
  return Object.freeze({ tenantId: scope.tenantId, workspaceId: scope.workspaceId });
}

function assertCallEnvelope(call, scope) {
  if (!isRecord(call)) throw new TypeError("MCP call is required");
  for (const field of IDENTITY_FIELDS) {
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

function validateArgsReference(value) {
  if (value === undefined || value === null) return null;
  if (!isNonEmptyString(value) || value.length > 512
      || !/^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value)) {
    throw new TypeError("MCP argsRef must be an immutable audit reference");
  }
  return value;
}

function validateSecretRef(secretRef, scope) {
  if (!isNonEmptyString(secretRef) || secretRef.length > 512
      || !/^secret-ref:[A-Za-z0-9._:-]+$/.test(secretRef)) {
    throw new TypeError("MCP credentials must use opaque secret-ref values");
  }
  const prefix = `secret-ref:${scope.tenantId}.${scope.workspaceId}.`;
  if (!secretRef.startsWith(prefix) || secretRef.length === prefix.length) {
    throw new TypeError("MCP secret-ref must be bound to the broker tenant and workspace scope");
  }
  return secretRef;
}

function resolvePolicy(inputPolicy = {}) {
  assertExactKeys(inputPolicy, POLICY_FIELDS, "MCP policy");
  const policy = {
    timeoutMs: inputPolicy.timeoutMs ?? MCP_DEFAULT_POLICY.timeoutMs,
    retries: inputPolicy.retries ?? MCP_DEFAULT_POLICY.retries,
    maxConcurrency: inputPolicy.maxConcurrency ?? MCP_DEFAULT_POLICY.maxConcurrency,
    maxOutputBytes: inputPolicy.maxOutputBytes ?? MCP_DEFAULT_POLICY.maxOutputBytes,
    maxMemoryMb: inputPolicy.maxMemoryMb ?? MCP_DEFAULT_POLICY.maxMemoryMb,
  };
  if (!Number.isInteger(policy.timeoutMs)
      || policy.timeoutMs < 1
      || policy.timeoutMs > MCP_SANDBOX_POLICY_BOUNDS.timeoutMs
      || policy.retries !== 0
      || !Number.isInteger(policy.maxConcurrency)
      || policy.maxConcurrency < 1
      || policy.maxConcurrency > MCP_SANDBOX_POLICY_BOUNDS.maxConcurrency
      || policy.maxOutputBytes !== 0
      || !Number.isInteger(policy.maxMemoryMb)
      || policy.maxMemoryMb < 1
      || policy.maxMemoryMb > MCP_SANDBOX_POLICY_BOUNDS.maxMemoryMb) {
    throw new TypeError("MCP policy exceeds the bounded production defaults");
  }
  return Object.freeze({
    ...policy,
    defaultAllow: false,
    networkRequiresTls: true,
    allowInboundListener: false,
  });
}

function validateAllowlistEntry(entry, scope) {
  assertExactKeys(entry, ALLOWLIST_FIELDS, "MCP allowlist entry");
  if (!isNonEmptyString(entry.serverId) || !isNonEmptyString(entry.toolName)) {
    throw new TypeError("MCP allowlist entries require serverId and toolName");
  }
  if (!["stdio", "loopback", "network"].includes(entry.transport)) {
    throw new TypeError("Unsupported MCP transport");
  }
  if (entry.inboundListener !== undefined && entry.inboundListener !== false) {
    throw new TypeError("Inbound MCP listeners are prohibited");
  }
  if (entry.transport === "stdio" && (entry.destination !== undefined || entry.tls !== undefined)) {
    throw new TypeError("stdio MCP entries must not declare network destinations");
  }
  if (entry.transport === "loopback") {
    if (entry.destination !== undefined
        && !["localhost", "127.0.0.1", "::1"].includes(entry.destination)) {
      throw new TypeError("Loopback MCP destinations must use a loopback address");
    }
    if (entry.tls !== undefined && entry.tls !== false) {
      throw new TypeError("Loopback MCP entries must not claim TLS network transport");
    }
  }
  if (entry.transport === "network"
      && (entry.tls !== true || !isNonEmptyString(entry.destination))) {
    throw new TypeError("Network MCP entries require TLS and an explicit destination");
  }
  return Object.freeze({
    serverId: entry.serverId,
    toolName: entry.toolName,
    transport: entry.transport,
    destination: entry.destination ?? null,
    tls: entry.transport === "network" ? true : false,
    inboundListener: false,
    secretRef: entry.secretRef === undefined
      ? null
      : validateSecretRef(entry.secretRef, scope),
  });
}

function validateExecutionCall(call, scope) {
  assertExactKeys(call, CALL_FIELDS, "MCP call");
  assertCallEnvelope(call, scope);
  if (!isNonEmptyString(call.serverId) || !isNonEmptyString(call.toolName)) {
    throw new TypeError("MCP call requires serverId and toolName");
  }
  if (!["stdio", "loopback", "network"].includes(call.transport)) {
    throw new TypeError("Unsupported MCP transport");
  }
  if (call.transport === "stdio" && (call.destination !== undefined || call.tls !== undefined)) {
    throw new TypeError("stdio MCP calls must not declare network destinations");
  }
  const argsRef = validateArgsReference(call.argsRef);
  return { argsRef };
}

function raceWithTimeout(operation, controller, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timeout"));
    }, timeoutMs);
  });
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

async function cleanupOnce(operation) {
  try {
    await operation();
  } catch {
    // Cleanup failures are intentionally categorical and must not mask the call result.
  }
}

export function createMcpBroker(input = {}) {
  assertExactKeys(
    input,
    ["scope", "allowlist", "policy", "sandboxAdapter", "secretResolver"],
    "MCP broker configuration",
  );
  const scope = assertScope(input.scope);
  if (!Array.isArray(input.allowlist)) {
    throw new TypeError("MCP allowlist is required and defaults to empty");
  }
  const policy = resolvePolicy(input.policy);
  const sandboxAdapter = validateSandboxAdapter(
    input.sandboxAdapter ?? createDisabledSandboxAdapter(),
  );
  const secretResolver = validateSecretResolver(
    input.secretResolver ?? createUnavailableSecretResolver(),
  );

  const keys = new Set();
  const allowlist = Object.freeze(input.allowlist.map((rawEntry) => {
    const entry = validateAllowlistEntry(rawEntry, scope);
    const key = `${entry.serverId}\0${entry.toolName}\0${entry.transport}\0${entry.destination ?? ""}`;
    if (keys.has(key)) throw new TypeError("MCP allowlist contains duplicate exact entries");
    keys.add(key);
    return entry;
  }));

  const audit = [];
  const waiters = [];
  let active = 0;

  function auditEntry(event, outcome, reason) {
    audit.push(Object.freeze({ event, outcome, reason }));
  }

  async function acquire() {
    if (active < policy.maxConcurrency) {
      active += 1;
      return;
    }
    await new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        timer: setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          reject(new Error("capacity"));
        }, policy.timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  function releaseCapacity() {
    active -= 1;
    const next = waiters.shift();
    if (next) {
      clearTimeout(next.timer);
      active += 1;
      next.resolve();
    }
  }

  function findAllowlistEntry(call) {
    return allowlist.find((entry) =>
      entry.serverId === call.serverId
      && entry.toolName === call.toolName
      && entry.transport === call.transport);
  }

  async function executeTool(inputCall) {
    let acquired = false;
    let secretHandle;
    let timedOut = false;
    const controller = new AbortController();
    const executionRef = createOpaqueReference("sandbox-execution");

    const { argsRef } = validateExecutionCall(inputCall, scope);
    const entry = findAllowlistEntry(inputCall);
    if (!entry) {
      auditEntry("mcp.call", "denied", "allowlist");
      throw new Error("MCP call denied by default-deny allowlist");
    }
    if (entry.transport === "network"
        && (inputCall.destination !== entry.destination || inputCall.tls !== true)) {
      auditEntry("mcp.call", "denied", "tls-destination");
      throw new Error("MCP network destination or TLS mismatch");
    }
    if (entry.transport === "loopback"
        && ((inputCall.destination ?? null) !== entry.destination
          || inputCall.tls !== undefined)) {
      auditEntry("mcp.call", "denied", "transport-mismatch");
      throw new Error("MCP call transport destination mismatch");
    }

    try {
      try {
        await acquire();
        acquired = true;
      } catch {
        auditEntry("mcp.call", "unavailable", "capacity");
        throw new Error("MCP call unavailable");
      }
      const deadline = Date.now() + policy.timeoutMs;

      secretHandle = await raceWithTimeout(
        secretResolver.resolve({
          scope,
          secretRef: entry.secretRef,
          executionRef,
          signal: controller.signal,
        }),
        controller,
        Math.max(1, deadline - Date.now()),
      ).catch((error) => {
        timedOut = controller.signal.aborted;
        throw error;
      });
      assertOpaqueReference(secretHandle, "secret-handle", "secret resolver handle");

      await raceWithTimeout(
        sandboxAdapter.execute({
          scope,
          serverId: entry.serverId,
          toolName: entry.toolName,
          transport: entry.transport,
          destination: entry.destination,
          tls: entry.tls,
          argsRef,
          secretHandle,
          executionRef,
          signal: controller.signal,
          limits: Object.freeze({
            timeoutMs: policy.timeoutMs,
            maxOutputBytes: policy.maxOutputBytes,
            maxMemoryMb: policy.maxMemoryMb,
          }),
        }),
        controller,
        Math.max(1, deadline - Date.now()),
      ).catch((error) => {
        timedOut = controller.signal.aborted;
        throw error;
      });
      auditEntry("mcp.call", "completed", "none");
      return Object.freeze({ outcome: "completed" });
    } catch {
      auditEntry("mcp.call", timedOut ? "timeout" : "unavailable", timedOut ? "timeout" : "adapter");
      throw new Error("MCP call unavailable");
    } finally {
      if (acquired) {
        await cleanupOnce(() => sandboxAdapter.terminate(executionRef));
        await cleanupOnce(() => sandboxAdapter.release(executionRef));
        if (secretHandle !== undefined) {
          await cleanupOnce(() => secretResolver.release(secretHandle));
        }
        releaseCapacity();
      }
    }
  }

  function getCatalog(input = {}) {
    assertExactKeys(
      input,
      [...IDENTITY_FIELDS, "topK"],
      "MCP catalog request",
    );
    assertCallEnvelope(input, scope);
    const catalogTopK = normalizeCatalogTopK(input.topK);
    auditEntry("mcp.catalog.list", "completed", "none");
    const result = allowlist.slice(0, catalogTopK.effectiveTopK).map((entry) =>
      Object.freeze({
        serverId: entry.serverId,
        toolName: entry.toolName,
        transport: entry.transport,
        destination: entry.destination,
        tls: entry.tls,
        inboundListener: false,
        credentialRef: entry.secretRef === null ? null : "opaque",
      }));
    Object.defineProperties(result, {
      topK: { value: catalogTopK.effectiveTopK, enumerable: true },
      migrationWarning: { value: catalogTopK.migrationWarning, enumerable: true },
    });
    return Object.freeze(result);
  }

  function getCatalogResource(input = {}) {
    assertExactKeys(
      input,
      [...IDENTITY_FIELDS, "resourceRef", "serverId", "toolName", "transport"],
      "MCP catalog resource request",
    );
    assertCallEnvelope(input, scope);
    if (!isNonEmptyString(input.resourceRef) || !/^audit:\/\//.test(input.resourceRef)) {
      throw new TypeError("MCP catalog resourceRef must be an audit reference");
    }
    if (!isNonEmptyString(input.serverId) || !isNonEmptyString(input.toolName)) {
      throw new TypeError("MCP catalog resource requires serverId and toolName");
    }
    const entry = findAllowlistEntry({
      ...input,
      transport: input.transport ?? allowlist.find((candidate) =>
        candidate.serverId === input.serverId && candidate.toolName === input.toolName)?.transport,
    });
    if (!entry) {
      auditEntry("mcp.catalog.resource", "denied", "allowlist");
      throw new Error("MCP catalog resource denied by default-deny allowlist");
    }
    auditEntry("mcp.catalog.resource", "completed", "none");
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
    getAudit: () => Object.freeze(audit.map((entry) => Object.freeze({ ...entry }))),
  });
}
