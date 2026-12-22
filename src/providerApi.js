"use strict";

const crypto = require("node:crypto");
const { createShellAudit } = require("./shellAudit");
const { createShellState } = require("./shellState");

const PROVIDER_API_VERSION = "1.0.0";
const PROVIDER_PROPOSAL_LIMIT = 5;
const PROVIDER_SUPPORTED_MAJOR_VERSIONS = Object.freeze([1]);

const PROVIDER_INFO = Object.freeze({
  name: "aro-plus-for-copilot",
  apiVersion: PROVIDER_API_VERSION,
  supportedMajorVersions: PROVIDER_SUPPORTED_MAJOR_VERSIONS,
  operationalState: "permanently-inactive",
  persistence: "none",
});

function cloneAndFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAndFreeze(item)));
  }
  if (value !== null && typeof value === "object") {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneAndFreeze(item)]),
    ));
  }
  return value;
}

function createProviderInfo() {
  return cloneAndFreeze(PROVIDER_INFO);
}

function normalizeProposal(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new TypeError("Proposal must be an object");
  }
  for (const [field, value] of [
    ["proposalId", candidate.proposalId],
    ["state", candidate.state],
    ["risk", candidate.risk],
  ]) {
    if (typeof value !== "string" || value.trim() !== value || value.length === 0) {
      throw new TypeError(`Proposal.${field} must be a non-blank string`);
    }
  }
  return Object.freeze({
    id: candidate.proposalId,
    state: candidate.state,
    risk: candidate.risk,
  });
}

function listProposals(proposals) {
  if (!Array.isArray(proposals)) {
    throw new TypeError("Provider proposal listing requires an array");
  }

  if (proposals.length === 0) {
    return Object.freeze({
      status: "NO_DATA",
      proposals: Object.freeze([]),
    });
  }

  return Object.freeze({
    status: "READY",
    proposals: Object.freeze(
      proposals.slice(0, PROVIDER_PROPOSAL_LIMIT).map(normalizeProposal),
    ),
  });
}

function createProviderApi() {
  const proposals = new Map();

  function createProposal(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new TypeError("Proposal input must be an object");
    }
    const requestedChange = typeof input.requestedChange === "string"
      ? input.requestedChange.trim()
      : "";
    if (!requestedChange || requestedChange.length > 500) {
      throw new TypeError("Proposal.requestedChange must contain 1-500 characters");
    }
    const risk = typeof input.risk === "string" ? input.risk : "";
    if (!["low", "medium", "high"].includes(risk)) {
      throw new TypeError("Proposal.risk must be low, medium, or high");
    }
    const evidence = typeof input.evidence === "string"
      ? input.evidence.trim()
      : "";
    if (evidence.length > 1000) {
      throw new TypeError("Proposal.evidence must contain at most 1000 characters");
    }
    const proposalId = `proposal-${crypto.randomUUID()}`;
    const record = Object.freeze({
      proposalId,
      state: "draft",
      risk,
      requestedChange,
      evidence,
      tenantId: typeof input.tenantId === "string" && input.tenantId.trim()
        ? input.tenantId.trim()
        : "tenant.local",
      workspaceId: typeof input.workspaceId === "string" && input.workspaceId.trim()
        ? input.workspaceId.trim()
        : "workspace.current",
      environmentId: typeof input.environmentId === "string" && input.environmentId.trim()
        ? input.environmentId.trim()
        : "environment.development-host",
      createdAt: new Date().toISOString(),
    });
    proposals.set(proposalId, record);
    return normalizeProposal(record);
  }

  function listProviderProposals(input) {
    if (arguments.length === 0 || input === undefined) {
      return listProposals([...proposals.values()]);
    }
    return listProposals(input);
  }

  return Object.freeze({
    apiVersion: PROVIDER_API_VERSION,
    supportedMajorVersions: cloneAndFreeze(PROVIDER_SUPPORTED_MAJOR_VERSIONS),
    getProviderInfo: createProviderInfo,
    getShellState: createShellState,
    getShellAudit: createShellAudit,
    listProposals: listProviderProposals,
    createProposal,
  });
}

module.exports = {
  PROVIDER_API_VERSION,
  PROVIDER_INFO,
  PROVIDER_PROPOSAL_LIMIT,
  PROVIDER_SUPPORTED_MAJOR_VERSIONS,
  cloneAndFreeze,
  createProviderApi,
  getShellState: createShellState,
  getShellAudit: createShellAudit,
  getProviderInfo: createProviderInfo,
  listProposals,
  normalizeProposal,
};
