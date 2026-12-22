"use strict";

const { createShellAudit } = require("./shellAudit");
const { createShellState } = require("./shellState");
const { createCommandBoundary, COMMAND_NAMES } = require("./commandBoundary");
const { createProviderApi } = require("./providerApi");

function activate(context, api = require("vscode")) {
  if (!context || !Array.isArray(context.subscriptions)) {
    throw new TypeError("VS Code activation context is required");
  }

  const boundary = createCommandBoundary();
  const providerApi = createProviderApi();
  const inspectProviderProposals = (proposals) => {
    if (!Array.isArray(proposals)) {
      return providerApi.listProposals([]);
    }
    return providerApi.listProposals(proposals);
  };
  const p1Registrations = [
    api.commands.registerCommand("aro-plus.showStatus", () => createShellState()),
    api.commands.registerCommand("aro-plus.inspectProposals", inspectProviderProposals),
    api.commands.registerCommand("aro-plus.runHealthCheck", () => createShellAudit()),
    api.commands.registerCommand("aro-plus.createProposal", (input) => providerApi.createProposal(input)),
  ];
  const p2Registrations = COMMAND_NAMES.map((command) => {
    const commandId = `aro-plus.${command}`;
    return api.commands.registerCommand(commandId, (envelope) => boundary.validate(command, envelope));
  });
  const registrations = [
    ...p1Registrations,
    ...p2Registrations,
  ];
  context.subscriptions.push(...registrations);

  return providerApi;
}

function deactivate() {
  return undefined;
}

module.exports = {
  activate,
  deactivate,
};
