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

test("clone helper recursively freezes without retaining nested references", () => {
  const input = { nested: { values: [1, 2] } };
  const cloned = cloneAndFreeze(input);
  assert.notEqual(cloned, input);
  assert.notEqual(cloned.nested, input.nested);
  assert.notEqual(cloned.nested.values, input.nested.values);
  assert.ok(Object.isFrozen(cloned.nested));
  assert.ok(Object.isFrozen(cloned.nested.values));
});
