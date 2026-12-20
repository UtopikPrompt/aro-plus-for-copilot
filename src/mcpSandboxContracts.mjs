const LIVE_FIELDS = Object.freeze([
  "realFilesystemIsolation",
  "process",
  "network",
  "productionSecretProvider",
]);

const ADAPTER_METHODS = Object.freeze(["execute", "terminate", "release"]);
const RESOLVER_METHODS = Object.freeze(["resolve", "release"]);
const opaqueReferences = new WeakSet();

export const MCP_SANDBOX_POLICY_BOUNDS = Object.freeze({
  timeoutMs: 30_000,
  maxConcurrency: 4,
  retries: 0,
  maxOutputBytes: 0,
  maxMemoryMb: 512,
});

export const MCP_NO_LIVE_CAPABILITIES = Object.freeze({
  realFilesystemIsolation: false,
  process: false,
  network: false,
  productionSecretProvider: false,
});

function assertRecord(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function assertExactKeys(value, expected, label) {
  const keys = Object.keys(assertRecord(value, label)).sort();
  const wanted = [...expected].sort();
  if (keys.length !== wanted.length || keys.some((key, index) => key !== wanted[index])) {
    throw new TypeError(`${label} must contain only approved fields`);
  }
}

export function validateNoLiveCapabilities(capabilities) {
  assertExactKeys(capabilities, LIVE_FIELDS, "MCP capabilities");
  for (const field of LIVE_FIELDS) {
    if (capabilities[field] !== false) {
      throw new TypeError(`MCP capability ${field} must be false`);
    }
  }
  return Object.freeze({ ...capabilities });
}

function assertInterface(value, methods, label) {
  assertRecord(value, label);
  validateNoLiveCapabilities(value.capabilities);
  assertExactKeys(value, ["capabilities", ...methods], label);
  for (const method of methods) {
    if (typeof value[method] !== "function") {
      throw new TypeError(`${label}.${method} is required`);
    }
  }
  return value;
}

export function validateSandboxAdapter(adapter) {
  return assertInterface(adapter, ADAPTER_METHODS, "MCP sandboxAdapter");
}

export function validateSecretResolver(resolver) {
  return assertInterface(resolver, RESOLVER_METHODS, "MCP secretResolver");
}

export function createOpaqueReference(kind) {
  if (typeof kind !== "string" || !/^[a-z][a-z0-9-]*$/.test(kind)) {
    throw new TypeError("Opaque reference kind is invalid");
  }
  const reference = Object.freeze({ kind });
  opaqueReferences.add(reference);
  return reference;
}

export function isOpaqueReference(value) {
  return typeof value === "object" && value !== null && opaqueReferences.has(value);
}

export function assertOpaqueReference(value, expectedKind, label = "opaque reference") {
  if (!isOpaqueReference(value) || (expectedKind !== undefined && value.kind !== expectedKind)) {
    throw new TypeError(`${label} is unavailable`);
  }
  return value;
}

export const disabledSandboxAdapter = Object.freeze({
  capabilities: MCP_NO_LIVE_CAPABILITIES,
  execute: async () => {
    throw new Error("sandbox unavailable");
  },
  terminate: async () => {
    throw new Error("sandbox unavailable");
  },
  release: async () => {},
});

export const unavailableSecretResolver = Object.freeze({
  capabilities: MCP_NO_LIVE_CAPABILITIES,
  resolve: async () => {
    throw new Error("secret resolver unavailable");
  },
  release: async () => {},
});

export const DEFAULT_DISABLED_SANDBOX_ADAPTER = disabledSandboxAdapter;
export const DEFAULT_UNAVAILABLE_SECRET_RESOLVER = unavailableSecretResolver;

export function createDisabledSandboxAdapter() {
  return disabledSandboxAdapter;
}

export function createUnavailableSecretResolver() {
  return unavailableSecretResolver;
}
