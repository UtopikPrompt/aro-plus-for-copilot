"use strict";

const PROVIDER_API_VERSION = "1.0.0";
const PROVIDER_PROPOSAL_LIMIT = 5;
const PROVIDER_SUPPORTED_MAJOR_VERSIONS = Object.freeze([1]);

const PROVIDER_INFO = Object.freeze({
  name: "aro-evolution-for-copilot",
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
  return Object.freeze({
    apiVersion: PROVIDER_API_VERSION,
    supportedMajorVersions: cloneAndFreeze(PROVIDER_SUPPORTED_MAJOR_VERSIONS),
    getProviderInfo: createProviderInfo,
    listProposals,
  });
}

module.exports = {
  PROVIDER_API_VERSION,
  PROVIDER_INFO,
  PROVIDER_PROPOSAL_LIMIT,
  PROVIDER_SUPPORTED_MAJOR_VERSIONS,
  cloneAndFreeze,
  createProviderApi,
  getProviderInfo: createProviderInfo,
  listProposals,
  normalizeProposal,
};
