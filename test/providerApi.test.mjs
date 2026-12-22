import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  PROVIDER_API_VERSION,
  PROVIDER_INFO,
  PROVIDER_PROPOSAL_LIMIT,
  PROVIDER_SUPPORTED_MAJOR_VERSIONS,
  cloneAndFreeze,
  createProviderApi,
  getProviderInfo,
  listProposals,
} = require("../src/providerApi.js");

test("provider API exports exactly version 1.0.0 compatibility metadata", () => {
  const api = createProviderApi();
  assert.equal(PROVIDER_API_VERSION, "1.0.0");
  assert.equal(api.apiVersion, "1.0.0");
  assert.deepEqual([...api.supportedMajorVersions], [1]);
  assert.deepEqual([...PROVIDER_SUPPORTED_MAJOR_VERSIONS], [1]);
  assert.ok(Object.isFrozen(api));
  assert.ok(Object.isFrozen(api.supportedMajorVersions));
  assert.ok(Object.isFrozen(PROVIDER_INFO));
});

test("provider info is frozen, cloned, and persistence-free", () => {
  const first = getProviderInfo();
  const second = getProviderInfo();
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  assert.notEqual(first.supportedMajorVersions, second.supportedMajorVersions);
  assert.equal(first.persistence, "none");
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.supportedMajorVersions));
});

test("provider API exposes real shell state and health read-only", () => {
  const api = createProviderApi();
  assert.equal(typeof api.getShellState, "function");
  assert.equal(typeof api.getShellAudit, "function");
  assert.equal(api.getShellState().operationalActivation, false);
  assert.equal(api.getShellAudit().proposalMutation, false);
  assert.equal(api.getShellAudit().persistence, "none");
});

test("proposal listing discriminates no data and ready snapshots", () => {
  const noData = listProposals([]);
  assert.equal(noData.status, "NO_DATA");
  assert.deepEqual(noData.proposals, []);

  const input = {
    proposalId: "proposal-1",
    state: "draft",
    risk: "low",
    ignored: { mutable: true },
  };
  const ready = listProposals([input]);
  assert.equal(ready.status, "READY");
  assert.deepEqual(ready.proposals, [{ id: "proposal-1", state: "draft", risk: "low" }]);
  assert.ok(Object.isFrozen(ready));
  assert.ok(Object.isFrozen(ready.proposals));
  assert.ok(Object.isFrozen(ready.proposals[0]));
  input.state = "validated";
  assert.equal(ready.proposals[0].state, "draft");
});

test("proposal listing rejects malformed direct input and caps at five", () => {
  assert.throws(() => listProposals(), /requires an array/);
  assert.throws(() => listProposals(null), /requires an array/);
  assert.throws(() => listProposals([{}]), /proposalId/);
  assert.throws(() => listProposals([{ proposalId: "p", state: "draft", risk: 1 }]), /risk/);

  const proposals = Array.from({ length: 7 }, (_, index) => ({
    proposalId: `proposal-${index}`,
    state: "draft",
    risk: "low",
  }));
  assert.equal(listProposals(proposals).proposals.length, PROVIDER_PROPOSAL_LIMIT);
});

test("provider API creates and lists process-local draft proposals", () => {
  const api = createProviderApi();
  assert.equal(api.listProposals().status, "NO_DATA");
  const created = api.createProposal({
    requestedChange: "Add a real proposal source",
    evidence: "src/plusIntegration.js currently passes an empty array",
    risk: "high",
  });
  assert.match(created.id, /^proposal-/);
  assert.equal(created.state, "draft");
  assert.equal(created.risk, "high");
  assert.deepEqual(api.listProposals(), {
    status: "READY",
    proposals: [{ id: created.id, state: "draft", risk: "high" }],
  });
  assert.throws(() => api.createProposal({
    requestedChange: "",
    evidence: "",
    risk: "low",
  }), /requestedChange/);
});

test("clone helper recursively freezes without retaining nested references", () => {
  const input = { nested: { values: [1, 2] } };
  const cloned = cloneAndFreeze(input);
  assert.notEqual(cloned, input);
  assert.notEqual(cloned.nested, input.nested);
  assert.notEqual(cloned.nested.values, input.nested.values);
  assert.ok(Object.isFrozen(cloned.nested));
  assert.ok(Object.isFrozen(cloned.nested.values));
});
