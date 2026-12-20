"use strict";

const { createShellAudit } = require("./shellAudit");
const { createShellState, inspectProposals } = require("./shellState");
const { createCommandBoundary, COMMAND_NAMES } = require("./commandBoundary");

function activate(context, api = require("vscode")) {
  if (!context || !Array.isArray(context.subscriptions)) {
    throw new TypeError("VS Code activation context is required");
  }

  const boundary = createCommandBoundary();
  const p1Registrations = [
    api.commands.registerCommand("aro-evolution.showStatus", () => createShellState()),
    api.commands.registerCommand("aro-evolution.inspectProposals", (proposals) => inspectProposals(proposals)),
    api.commands.registerCommand("aro-evolution.runHealthCheck", () => createShellAudit()),
  ];
  const p2Registrations = COMMAND_NAMES.map((command) => {
    const commandId = `aro-evolution.${command}`;
    return api.commands.registerCommand(commandId, (envelope) => boundary.validate(command, envelope));
  });
  const registrations = [
    ...p1Registrations,
    ...p2Registrations,
  ];
  context.subscriptions.push(...registrations);

  return Object.freeze({
    commands: Object.freeze(registrations.map(({ command }) => command)),
    operationalState: "permanently-inactive",
    commandBoundary: boundary.inspect(),
  });
}

function deactivate() {
  return undefined;
}

module.exports = {
  activate,
  deactivate,
};
