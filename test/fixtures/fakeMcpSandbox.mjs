import { createOpaqueReference, MCP_NO_LIVE_CAPABILITIES } from "../../src/mcpSandboxContracts.mjs";

export function createFakeMcpSandbox(options = {}) {
  const state = {
    executions: 0,
    terminations: 0,
    releases: 0,
    terminated: new Set(),
    released: new Set(),
    requests: [],
  };
  const adapter = {
    capabilities: MCP_NO_LIVE_CAPABILITIES,
    async execute(input) {
      state.executions += 1;
      state.requests.push(input);
      if (options.waitForAbort) {
        await new Promise((resolve) => {
          input.signal.addEventListener("abort", resolve, { once: true });
          if (input.signal.aborted) resolve();
        });
      }
      if (options.failure) throw new Error("deterministic private adapter failure");
      return Object.freeze({ privateOutput: "must-not-escape" });
    },
    async terminate(executionRef) {
      state.terminations += 1;
      state.terminated.add(executionRef);
    },
    async release(executionRef) {
      state.releases += 1;
      state.released.add(executionRef);
    },
  };
  Object.defineProperty(adapter, "state", { value: state });
  return Object.freeze(adapter);
}

export function createFakeExecutionReference() {
  return createOpaqueReference("sandbox-execution");
}
