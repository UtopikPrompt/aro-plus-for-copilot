"use strict";

const { createShellAudit } = require("./shellAudit");
const { createShellState, inspectProposals } = require("./shellState");

function activate(context, api = require("vscode")) {
  if (!context || !Array.isArray(context.subscriptions)) {
    throw new TypeError("VS Code activation context is required");
  }

  const registrations = [
    api.commands.registerCommand("aro-evolution.showStatus", () => createShellState()),
    api.commands.registerCommand("aro-evolution.inspectProposals", (proposals) => inspectProposals(proposals)),
    api.commands.registerCommand("aro-evolution.runHealthCheck", () => createShellAudit()),
  ];
  context.subscriptions.push(...registrations);

  return Object.freeze({
    commands: Object.freeze(registrations.map(({ command }) => command)),
    operationalState: "permanently-inactive",
  });
}

function deactivate() {
  return undefined;
}

module.exports = {
  activate,
  deactivate,
};
