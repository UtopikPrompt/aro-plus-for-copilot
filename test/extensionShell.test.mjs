import assert from "node:assert/strict";
import test from "node:test";
import extension from "../src/extension.js";
import shellState from "../src/shellState.js";
import shellAudit from "../src/shellAudit.js";

const proposal = (proposalId, overrides = {}) => ({
  contractVersion: "1.0.0",
  tenantId: "tenant-1",
  workspaceId: "workspace-1",
  environmentId: "development",
  actorId: "evolution-1",
  actorRole: "evolution-producer",
  requestId: `request-${proposalId}`,
  proposalId,
  source: "evolution",
  state: "draft",
  diffRef: "audit://diff/1",
  evidenceRefs: ["audit://evidence/1"],
  risk: "low",
  expiresAt: "2027-01-01T00:00:00.000Z",
  changes: {},
  proposalDigest: "0".repeat(64),
  ...overrides,
});

test("shell state is permanently operationally inactive and immutable", () => {
  const state = shellState.createShellState();
  assert.equal(state.startupActivated, false);
  assert.equal(state.operationalState, "permanently-inactive");
  assert.equal(state.operationalActivation, false);
  assert.equal(state.governance.writes, false);
  assert.equal(state.governance.activationOwner, "Aro Management");
  assert.ok(Object.isFrozen(state));
  assert.ok(Object.isFrozen(state.governance));
});

test("proposal inspection is bounded to five and uses logical quarantine", async () => {
  const proposals = Array.from({ length: 7 }, (_, index) => proposal(`proposal-${index}`));
  proposals[1] = { proposalId: "invalid" };
  const result = await shellState.inspectProposals(proposals);
  assert.equal(result.inspected.length, 4);
  assert.equal(result.quarantined.length, 1);
  assert.equal(result.omittedCount, 2);
  assert.equal(result.maximumInspected, 5);
  assert.ok(Object.isFrozen(result.inspected));
  assert.deepEqual(result.inspected.map((item) => item.proposalId), [
    "proposal-0", "proposal-2", "proposal-3", "proposal-4",
  ]);
});

test("proposal inspection rejects non-array input without mutation", async () => {
  await assert.rejects(shellState.inspectProposals(undefined), /requires an array/);
});

test("shell audit binds P0 governance without Management runtime dependency", () => {
  const audit = shellAudit.createShellAudit();
  assert.equal(audit.logicalQuarantine, true);
  assert.equal(audit.persistence, "none");
  assert.equal(audit.managementDependency, "none");
  assert.equal(audit.proposalMutation, false);
  assert.ok(audit.p0Bindings.every(({ present }) => present));
});

test("extension registers exactly seven read-only commands", () => {
  const handlers = new Map();
  const context = { subscriptions: [] };
  const api = {
    commands: {
      registerCommand(command, handler) {
        handlers.set(command, handler);
        return { command, dispose() {} };
      },
    },
  };
  const activation = extension.activate(context, api);
  assert.deepEqual([...handlers.keys()], [
    "aro-evolution.showStatus",
    "aro-evolution.inspectProposals",
    "aro-evolution.runHealthCheck",
    "aro-evolution.validateCommandBoundary",
    "aro-evolution.validateCompatibility",
    "aro-evolution.inspectProposalReadiness",
    "aro-evolution.inspectFailureDisposition",
  ]);
  assert.equal(context.subscriptions.length, 7);
  assert.equal(activation.apiVersion, "1.0.0");
  assert.ok(Object.isFrozen(activation));
  assert.equal(activation.getProviderInfo().operationalState, "permanently-inactive");
  assert.equal(handlers.get("aro-evolution.showStatus")().operationalActivation, false);
  assert.equal(handlers.get("aro-evolution.runHealthCheck")().proposalMutation, false);
  assert.equal(handlers.get("aro-evolution.validateCompatibility")({}).code, "BOUNDARY_DISABLED");
});

test("inspect command returns safe no-data information when no array is supplied", async () => {
  const handlers = new Map();
  const context = { subscriptions: [] };
  const api = {
    commands: {
      registerCommand(command, handler) {
        handlers.set(command, handler);
        return { command, dispose() {} };
      },
    },
  };
  extension.activate(context, api);
  const inspect = handlers.get("aro-evolution.inspectProposals");
  assert.doesNotThrow(() => inspect());
  assert.deepEqual(inspect(), { status: "NO_DATA", proposals: [] });
  assert.deepEqual(inspect("not-an-array"), { status: "NO_DATA", proposals: [] });
});
