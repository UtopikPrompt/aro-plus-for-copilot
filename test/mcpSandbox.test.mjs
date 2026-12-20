import assert from "node:assert/strict";
import test from "node:test";
import { createMcpBroker, MCP_DEFAULT_POLICY } from "../src/mcpBroker.mjs";
import {
  MCP_NO_LIVE_CAPABILITIES,
  MCP_SANDBOX_POLICY_BOUNDS,
  assertOpaqueReference,
  createDisabledSandboxAdapter,
  createOpaqueReference,
  createUnavailableSecretResolver,
  validateSandboxAdapter,
  validateSecretResolver,
} from "../src/mcpSandboxContracts.mjs";
import { createFakeMcpSandbox } from "./fixtures/fakeMcpSandbox.mjs";
import { createFakeSecretResolver } from "./fixtures/fakeSecretResolver.mjs";

const scope = { tenantId: "tenant-a", workspaceId: "workspace-a" };
const allowlist = [{
  serverId: "tool-server",
  toolName: "inspect",
  transport: "stdio",
  secretRef: "secret-ref:tenant-a.workspace-a.tool-server",
}];
const call = {
  tenantId: "tenant-a",
  workspaceId: "workspace-a",
  actorId: "actor-001",
  actorRole: "evolution-mcp",
  requestId: "request-001",
  serverId: "tool-server",
  toolName: "inspect",
  transport: "stdio",
  argsRef: "audit://mcp/request-001",
};

test("sandbox contracts are disabled and reject live-capability claims", () => {
  assert.deepEqual(MCP_NO_LIVE_CAPABILITIES, {
    realFilesystemIsolation: false,
    process: false,
    network: false,
    productionSecretProvider: false,
  });
  assert.deepEqual(MCP_SANDBOX_POLICY_BOUNDS, {
    timeoutMs: 30_000,
    maxConcurrency: 4,
    retries: 0,
    maxOutputBytes: 0,
    maxMemoryMb: 512,
  });
  validateSandboxAdapter(createDisabledSandboxAdapter());
  validateSecretResolver(createUnavailableSecretResolver());

  assert.throws(() => validateSandboxAdapter({
    capabilities: { ...MCP_NO_LIVE_CAPABILITIES, process: true },
    execute() {},
    terminate() {},
    release() {},
  }), /must be false/);
  assert.throws(() => validateSecretResolver({
    capabilities: MCP_NO_LIVE_CAPABILITIES,
    resolve() {},
  }), /approved fields/);
});

test("opaque handles cannot be fabricated by callers", () => {
  const handle = createOpaqueReference("secret-handle");
  assert.equal(assertOpaqueReference(handle, "secret-handle"), handle);
  assert.throws(
    () => assertOpaqueReference(Object.freeze({ kind: "secret-handle" }), "secret-handle"),
    /unavailable/,
  );
});

test("broker defaults disabled and never accepts an injected caller execute field", async () => {
  const broker = createMcpBroker({ scope, allowlist: [] });
  assert.equal(MCP_DEFAULT_POLICY.retries, 0);
  await assert.rejects(
    broker.executeTool({ ...call, execute: async () => "raw" }),
    /unsupported field/,
  );
  const enabledBroker = createMcpBroker({ scope, allowlist });
  await assert.rejects(enabledBroker.executeTool(call), /unavailable/);
  assert.deepEqual(enabledBroker.getAudit(), [
    { event: "mcp.call", outcome: "unavailable", reason: "adapter" },
  ]);
});

test("sandbox sequence resolves, executes, terminates, and releases exactly once", async () => {
  const sandboxAdapter = createFakeMcpSandbox();
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({ scope, allowlist, sandboxAdapter, secretResolver });

  const result = await broker.executeTool(call);

  assert.deepEqual(result, { outcome: "completed" });
  assert.equal(secretResolver.state.resolutions, 1);
  assert.equal(sandboxAdapter.state.executions, 1);
  assert.equal(sandboxAdapter.state.terminations, 1);
  assert.equal(sandboxAdapter.state.releases, 1);
  assert.equal(secretResolver.state.releases, 1);
  assert.equal(sandboxAdapter.state.terminated.size, 1);
  assert.equal(sandboxAdapter.state.released.size, 1);
  assert.deepEqual(broker.getAudit(), [
    { event: "mcp.call", outcome: "completed", reason: "none" },
  ]);
  const passed = sandboxAdapter.state.requests[0];
  assert.deepEqual(passed.scope, scope);
  assert.equal(passed.secretHandle, secretResolver.state.handles[0]);
  assert.equal(passed.limits.maxOutputBytes, 0);
  assert.doesNotMatch(JSON.stringify(result), /privateOutput/);
});

test("adapter failures are categorical and cannot leak private errors or output", async () => {
  const sandboxAdapter = createFakeMcpSandbox({ failure: true });
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({ scope, allowlist, sandboxAdapter, secretResolver });

  await assert.rejects(broker.executeTool(call), /MCP call unavailable/);

  assert.equal(sandboxAdapter.state.terminations, 1);
  assert.equal(sandboxAdapter.state.releases, 1);
  assert.equal(secretResolver.state.releases, 1);
  const auditText = JSON.stringify(broker.getAudit());
  assert.doesNotMatch(auditText, /deterministic private|secret-ref|privateOutput/);
  assert.deepEqual(broker.getAudit(), [
    { event: "mcp.call", outcome: "unavailable", reason: "adapter" },
  ]);
});

test("timeout aborts, cleans up once, and does not retry before cleanup", async () => {
  const sandboxAdapter = createFakeMcpSandbox({ waitForAbort: true });
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({
    scope,
    allowlist,
    policy: { timeoutMs: 5 },
    sandboxAdapter,
    secretResolver,
  });

  await assert.rejects(broker.executeTool(call), /MCP call unavailable/);
  assert.equal(sandboxAdapter.state.requests[0].signal.aborted, true);
  assert.equal(sandboxAdapter.state.executions, 1);
  assert.equal(sandboxAdapter.state.terminations, 1);
  assert.equal(sandboxAdapter.state.releases, 1);
  assert.equal(secretResolver.state.releases, 1);
  assert.deepEqual(broker.getAudit(), [
    { event: "mcp.call", outcome: "timeout", reason: "timeout" },
  ]);
});

test("request, scope, transport, TLS, allowlist, and resource policy fail closed", async () => {
  const sandboxAdapter = createFakeMcpSandbox();
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({ scope, allowlist, sandboxAdapter, secretResolver });

  await assert.rejects(
    broker.executeTool({ ...call, workspaceId: "workspace-b" }),
    /scope mismatch/,
  );
  await assert.rejects(
    broker.executeTool({ ...call, payload: "raw" }),
    /unsupported field/,
  );
  assert.throws(
    () => createMcpBroker({ scope, allowlist, policy: { retries: 1 } }),
    /bounded production defaults/,
  );
  assert.throws(
    () => createMcpBroker({ scope, allowlist, policy: { maxOutputBytes: 1 } }),
    /bounded production defaults/,
  );
  await assert.rejects(
    broker.executeTool({ ...call, serverId: "not-allowed" }),
    /default-deny/,
  );

  const networkBroker = createMcpBroker({
    scope,
    allowlist: [{
      serverId: "remote",
      toolName: "inspect",
      transport: "network",
      destination: "service.invalid",
      tls: true,
    }],
    sandboxAdapter,
    secretResolver,
  });
  await assert.rejects(
    networkBroker.executeTool({
      ...call,
      serverId: "remote",
      transport: "network",
      destination: "service.invalid",
      tls: false,
    }),
    /TLS mismatch/,
  );
});

test("cleanup remains idempotent in sequence when terminate fails", async () => {
  const base = createFakeMcpSandbox();
  const sandboxAdapter = {
    capabilities: base.capabilities,
    execute: base.execute,
    terminate: async () => {
      throw new Error("private termination failure");
    },
    release: base.release,
  };
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({ scope, allowlist, sandboxAdapter, secretResolver });

  await broker.executeTool(call);
  assert.equal(base.state.executions, 1);
  assert.equal(base.state.releases, 1);
  assert.equal(secretResolver.state.releases, 1);
});
