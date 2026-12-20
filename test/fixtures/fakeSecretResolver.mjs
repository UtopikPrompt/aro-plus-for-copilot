import { createOpaqueReference, MCP_NO_LIVE_CAPABILITIES } from "../../src/mcpSandboxContracts.mjs";

export function createFakeSecretResolver(options = {}) {
  const state = {
    resolutions: 0,
    releases: 0,
    handles: [],
    requests: [],
  };
  const resolver = {
    capabilities: MCP_NO_LIVE_CAPABILITIES,
    async resolve(input) {
      state.resolutions += 1;
      state.requests.push(input);
      if (options.failure) throw new Error("deterministic private resolver failure");
      const handle = createOpaqueReference("secret-handle");
      state.handles.push(handle);
      return handle;
    },
    async release(handle) {
      state.releases += 1;
      if (!state.handles.includes(handle)) throw new Error("unknown deterministic handle");
    },
  };
  Object.defineProperty(resolver, "state", { value: state });
  return Object.freeze(resolver);
}
