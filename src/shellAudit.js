"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createShellState } = require("./shellState");

const P0_GOVERNANCE_BINDINGS = Object.freeze([
  "src/governanceContracts.mjs",
  "src/proposalRecords.mjs",
  "docs/aro-evolution-authority-contract.md",
  "docs/aro-evolution-integration-contract.md",
  "src/commandBoundary.js",
  "docs/p2-command-boundary.md",
]);

function createShellAudit() {
  const root = path.resolve(__dirname, "..");
  const bindings = P0_GOVERNANCE_BINDINGS.map((relativePath) => ({
    path: relativePath,
    present: fs.existsSync(path.join(root, relativePath)),
  }));

  return Object.freeze({
    state: createShellState(),
    p0Bindings: Object.freeze(bindings),
    logicalQuarantine: true,
    persistence: "none",
    externalCalls: "none",
    childProcesses: "none",
    managementDependency: "none",
    proposalMutation: false,
    commandBoundaryMutation: false,
    commandBoundaryActivation: false,
  });
}

module.exports = {
  P0_GOVERNANCE_BINDINGS,
  createShellAudit,
};
