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

function validateSecretRef(secretRef) {
  if (!isNonEmptyString(secretRef) || !/^secret-ref:[A-Za-z0-9._:-]+$/.test(secretRef)) {
    throw new TypeError("MCP credentials must use opaque secret-ref values");
  }
  return secretRef;
}

export function createMcpBroker(input = {}) {
  const scope = assertScope(input.scope);
  if (!Array.isArray(input.allowlist)) {
    throw new TypeError("MCP allowlist is required and defaults to empty");
  }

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
    if (entry.transport === "network") {
      if (entry.tls !== true || !isNonEmptyString(entry.destination)) {
        throw new TypeError("Network MCP entries require TLS and an explicit destination");
      }
    }
    return Object.freeze({
      serverId: entry.serverId,
      toolName: entry.toolName,
      transport: entry.transport,
      destination: entry.destination ?? null,
      tls: entry.transport === "network" ? true : entry.tls === true,
      inboundListener: false,
      secretRef: entry.secretRef ? validateSecretRef(entry.secretRef) : null,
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
    if (active < MCP_DEFAULT_POLICY.maxConcurrency) {
      active += 1;
      return;
    }
    await new Promise((resolve) => waiters.push(resolve));
  }

  function release() {
    active -= 1;
    const next = waiters.shift();
    if (next) {
      active += 1;
      next();
    }
  }

  async function executeTool(inputCall) {
    if (!inputCall || typeof inputCall !== "object") {
      throw new TypeError("MCP call is required");
    }
    if (inputCall.tenantId !== scope.tenantId ||
        inputCall.workspaceId !== scope.workspaceId) {
      throw new TypeError("MCP call scope mismatch");
    }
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
      });
      throw new Error("MCP network destination or TLS mismatch");
    }
    if (!inputCall.execute || typeof inputCall.execute !== "function") {
      throw new TypeError("MCP call requires an injected execution function");
    }

    await acquire();
    try {
      let lastError;
      for (let attempt = 0; attempt <= MCP_DEFAULT_POLICY.retries; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), MCP_DEFAULT_POLICY.timeoutMs);
        try {
          const result = await Promise.race([
            Promise.resolve(inputCall.execute({
              secretRef: entry.secretRef,
              argsRef: inputCall.argsRef ?? null,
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
          });
          return result;
        } catch (error) {
          clearTimeout(timer);
          lastError = error;
        }
      }
      auditEntry({
        event: "mcp.call",
        outcome: "failure",
        serverId: entry.serverId,
        toolName: entry.toolName,
        transport: entry.transport,
        retries: MCP_DEFAULT_POLICY.retries,
      });
      throw lastError;
    } finally {
      release();
    }
  }

  return Object.freeze({
    scope,
    allowlist,
    policy: MCP_DEFAULT_POLICY,
    executeTool,
    getAudit: () => audit.map((entry) => ({ ...entry })),
  });
}
