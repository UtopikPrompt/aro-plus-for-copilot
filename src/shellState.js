"use strict";

const OPERATIONAL_STATE = "permanently-inactive";
const PROPOSAL_INSPECTION_LIMIT = 5;

function freezeRecord(value) {
  return Object.freeze({ ...value });
}

function validateP0ProposalBinding(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new TypeError("Proposal must be an object");
  }
  for (const field of [
    "contractVersion",
    "tenantId",
    "workspaceId",
    "environmentId",
    "actorId",
    "actorRole",
    "requestId",
    "proposalId",
    "state",
    "diffRef",
    "risk",
    "expiresAt",
    "source",
    "proposalDigest",
  ]) {
    if (typeof candidate[field] !== "string" || !candidate[field].trim()) {
      throw new TypeError(`Proposal.${field} is required`);
    }
  }
  if (candidate.actorRole !== "evolution-producer" || candidate.source !== "evolution") {
    throw new TypeError("Proposal is not Evolution-owned");
  }
  if (!/^audit:/.test(candidate.diffRef)
      || !Array.isArray(candidate.evidenceRefs)
      || !candidate.evidenceRefs.every((ref) => typeof ref === "string" && /^audit:/.test(ref))) {
    throw new TypeError("Proposal evidence references are invalid");
  }
  if (!/^[a-f0-9]{64}$/i.test(candidate.proposalDigest)) {
    throw new TypeError("Proposal.proposalDigest must be a SHA-256 digest");
  }
  return candidate;
}

function createShellState() {
  return Object.freeze({
    contractVersion: "1.0.0",
    extensionVersion: "0.1.0",
    startupActivated: false,
    operationalState: OPERATIONAL_STATE,
    operationalActivation: false,
    permanentOperationalInactive: true,
    proposalInspectionLimit: PROPOSAL_INSPECTION_LIMIT,
    commandBoundary: Object.freeze({
      boundaryVersion: "1.0.0",
      enabled: false,
      mode: "validation-only",
      identityMode: "structural-only",
      identityVerified: false,
      mutation: false,
      activationAllowed: false,
      baselinePreserved: true,
    }),
    governance: Object.freeze({
      proposalOwner: "Aro Evolution",
      activationOwner: "Aro Management",
      routingOwner: "Aro Management",
      writes: false,
      migrations: false,
      repairs: false,
      externalCalls: false,
      persistence: false,
    }),
  });
}

async function inspectProposals(proposals) {
  if (!Array.isArray(proposals)) {
    throw new TypeError("Proposal inspection requires an array");
  }

  const candidates = proposals.slice(0, PROPOSAL_INSPECTION_LIMIT);
  const inspected = [];
  const quarantined = [];

  for (const candidate of candidates) {
    try {
      validateP0ProposalBinding(candidate);
      inspected.push(freezeRecord(candidate));
    } catch (error) {
      quarantined.push(Object.freeze({
        proposalId: typeof candidate?.proposalId === "string" ? candidate.proposalId : null,
        reason: error instanceof Error ? error.message : "Invalid proposal",
      }));
    }
  }

  return Object.freeze({
    operationalState: OPERATIONAL_STATE,
    inspected: Object.freeze(inspected),
    quarantined: Object.freeze(quarantined),
    omittedCount: Math.max(0, proposals.length - PROPOSAL_INSPECTION_LIMIT),
    maximumInspected: PROPOSAL_INSPECTION_LIMIT,
  });
}

module.exports = {
  OPERATIONAL_STATE,
  PROPOSAL_INSPECTION_LIMIT,
  createShellState,
  inspectProposals,
  validateP0ProposalBinding,
};
