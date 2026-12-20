import {
  assertCanonicalScope,
  immutableDigest,
  isAuditRef,
  isCompatibleContractVersion,
} from "./governanceContracts.mjs";

export const PROPOSAL_STATES = Object.freeze([
  "draft",
  "validated",
  "blocked",
  "pendingApproval",
  "rejected",
  "superseded",
  "expired",
  "approved",
]);

export const PROPOSAL_TRANSITIONS = Object.freeze({
  draft: ["validated", "blocked", "rejected", "superseded", "expired"],
  validated: ["blocked", "pendingApproval", "rejected", "superseded", "expired"],
  blocked: ["rejected", "superseded", "expired"],
  pendingApproval: ["approved", "rejected", "superseded", "expired"],
  approved: ["rejected", "superseded", "expired"],
  rejected: [],
  superseded: [],
  expired: [],
});

export const PROPOSAL_MIGRATION_RECORD = Object.freeze({
  removedAutomaticProposalPromotion: true,
  removedDirectMutation: true,
  removedCompatibilityFallback: true,
  approvalOwner: "Aro Evolution",
  approvalAuthority: "external-human",
  proposalOwner: "Aro Evolution",
  activationOwner: "Aro Management",
  humanApprovalRequired: true,
  activationApprovalRequired: true,
  liveMutation: false,
});

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertActorContext(record, context) {
  assertCanonicalScope(context, "Proposal transition", { requestIdentity: true });
  if (!context || typeof context !== "object") {
    throw new TypeError("Proposal transition requires an authenticated actor context");
  }
  for (const field of [
    "actorId",
    "actorRole",
    "requestId",
    "tenantId",
    "workspaceId",
    "environmentId",
  ]) {
    if (!isNonEmptyString(context[field])) {
      throw new TypeError(`Proposal transition.${field} is required`);
    }
  }
  if (context.tenantId !== record.tenantId ||
      context.workspaceId !== record.workspaceId ||
      context.environmentId !== record.environmentId ||
      context.requestId !== record.requestId) {
    throw new TypeError("Proposal transition scope mismatch");
  }
  return context;
}

function assertTransitionAuthority(record, nextState, context) {
  const actor = assertActorContext(record, context);
  const requiredRole = nextState === "approved"
    ? "human-approver"
    : "evolution-producer";
  if (actor.actorRole !== requiredRole) {
    throw new TypeError(`Proposal transition to ${nextState} requires ${requiredRole}`);
  }
}

export function validateProposalRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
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
  ]) {
    if (!isNonEmptyString(record[field])) {
      throw new TypeError(`Proposal.${field} is required`);
    }
  }
  if (!isCompatibleContractVersion(record.contractVersion)) {
    throw new TypeError("Proposal.contractVersion is unsupported");
  }
  if (!PROPOSAL_STATES.includes(record.state)) {
    throw new TypeError(`Unsupported proposal state: ${record.state}`);
  }
  if (record.actorRole !== "evolution-producer") {
    throw new TypeError("Only Evolution may create proposals");
  }
  if (!isNonEmptyString(record.diffRef) || !/^audit:/.test(record.diffRef)) {
    throw new TypeError("Proposal.diffRef must be an audit reference");
  }
  if (!Array.isArray(record.evidenceRefs) ||
      !record.evidenceRefs.every((ref) => isNonEmptyString(ref) && /^audit:/.test(ref))) {
    throw new TypeError("Proposal.evidenceRefs must contain audit references");
  }
  if (!isNonEmptyString(record.risk)) {
    throw new TypeError("Proposal.risk is required");
  }
  if (!isNonEmptyString(record.expiresAt)) {
    throw new TypeError("Proposal.expiresAt is required");
  }
  if (record.source !== "evolution") {
    throw new TypeError("Proposal.source must be evolution");
  }
  if (!/^[a-f0-9]{64}$/i.test(record.proposalDigest)) {
    throw new TypeError("Proposal.proposalDigest must be a SHA-256 digest");
  }

  const forbidden = /(-----BEGIN|password|secret|credential|api[_-]?key|memoryContent|fineTune)/i;
  const serialized = JSON.stringify(record);
  if (forbidden.test(serialized)) {
    throw new TypeError("Proposal contains forbidden credential, memory, or fine-tuning payload");
  }
  return record;
}

export function createProposalRecord(input) {
  if (!input || typeof input !== "object") {
    throw new TypeError("Proposal input is required");
  }
  if (input.actorRole !== "evolution-producer") {
    throw new TypeError("Only Evolution may create proposals");
  }
  if (!isNonEmptyString(input.actorId)) {
    throw new TypeError("Proposal.actorId is required");
  }
  const record = {
    contractVersion: input.contractVersion ?? "1.0.0",
    tenantId: input.tenantId,
    workspaceId: input.workspaceId,
    environmentId: input.environmentId,
    actorId: input.actorId,
    actorRole: "evolution-producer",
    requestId: input.requestId,
    proposalId: input.proposalId,
    source: "evolution",
    state: "draft",
    diffRef: input.diffRef,
    evidenceRefs: Array.isArray(input.evidenceRefs) ? [...input.evidenceRefs] : [],
    risk: input.risk,
    expiresAt: input.expiresAt,
    changes: {
      source: input.changes?.source ?? null,
      routing: input.changes?.routing ?? null,
      skills: input.changes?.skills ?? null,
      mcp: input.changes?.mcp ?? null,
      memory: input.changes?.memory ?? null,
      configuration: input.changes?.configuration ?? null,
    },
  };
  if (input.supersedesProposalId) record.supersedesProposalId = input.supersedesProposalId;
  record.proposalDigest = immutableDigest(record);
  return validateProposalRecord(record);
}

export function transitionProposalRecord(record, nextState, context = {}) {
  validateProposalRecord(record);
  if (!PROPOSAL_STATES.includes(nextState)) {
    throw new TypeError(`Unsupported proposal state: ${nextState}`);
  }
  if (!(PROPOSAL_TRANSITIONS[record.state] ?? []).includes(nextState)) {
    throw new TypeError(`Invalid proposal transition: ${record.state} -> ${nextState}`);
  }
  assertTransitionAuthority(record, nextState, context);
  if (record.proposalDigest !== immutableDigest({
    ...record,
    proposalDigest: undefined,
    transitionReason: undefined,
    transitionDecision: undefined,
  })) {
    throw new TypeError("Proposal digest does not bind the current proposal scope and content");
  }
  if (!isAuditRef(context.decisionRef)
      && nextState === "approved") {
    throw new TypeError("Governed proposal transition requires an audit decision reference");
  }
  const transitioned = {
    ...record,
    state: nextState,
    ...(context.decisionRef
      ? {
        transitionDecision: {
          from: record.state,
          to: nextState,
          actorId: context.actorId,
          actorRole: context.actorRole,
          requestId: context.requestId,
          decisionRef: context.decisionRef,
        },
      }
      : {}),
  };
  if (context.reason) transitioned.transitionReason = context.reason;
  if (context.evidenceRef) {
    if (!/^audit:/.test(context.evidenceRef)) {
      throw new TypeError("Transition evidenceRef must be an audit reference");
    }
    transitioned.evidenceRefs = [...record.evidenceRefs, context.evidenceRef];
  }
  if (nextState === "superseded") {
    if (!isNonEmptyString(context.supersedesProposalId)) {
      throw new TypeError("Supersession requires supersedesProposalId");
    }
    transitioned.supersedesProposalId = context.supersedesProposalId;
  }
  transitioned.proposalDigest = immutableDigest({
    ...transitioned,
    proposalDigest: undefined,
    transitionDecision: undefined,
    transitionReason: undefined,
  });
  return validateProposalRecord(transitioned);
}

export function createProposalApprovalRequest(record, input = {}) {
  validateProposalRecord(record);
  if (record.state !== "pendingApproval") {
    throw new TypeError("Human approval request requires pendingApproval proposal state");
  }
  if (input.tenantId !== record.tenantId || input.workspaceId !== record.workspaceId
      || input.environmentId !== record.environmentId) {
    throw new TypeError("Approval request scope mismatch");
  }
  if (!isNonEmptyString(input.approvalRequestId) || !isNonEmptyString(input.actorId)
    || input.actorRole !== "management-human-approval") {
    throw new TypeError("Approval request requires authenticated Management human-approval context");
  }
  return {
    contractVersion: "1.0.0",
    tenantId: record.tenantId,
    workspaceId: record.workspaceId,
    environmentId: record.environmentId,
    proposalId: record.proposalId,
    approvalRequestId: input.approvalRequestId,
    requestId: record.requestId,
    actorId: input.actorId,
    actorRole: "management-human-approval",
    state: "pending",
    humanApprovalRequired: true,
    implementationApproval: true,
    activationApproval: false,
  };
}

export function validateProposalExternalApprovalHook(record, approval) {
  validateProposalRecord(record);
  if (!approval || typeof approval !== "object") {
    throw new TypeError("External human approval is required");
  }
  if (approval.tenantId !== record.tenantId || approval.workspaceId !== record.workspaceId
    || approval.proposalId !== record.proposalId) {
    throw new TypeError("External approval scope mismatch");
  }
  if (approval.state !== "approved"
    || approval.actorRole !== "human-approver"
    || !isNonEmptyString(approval.actorId)
    || approval.environmentId !== record.environmentId
    || approval.proposalDigest !== record.proposalDigest
    || !isAuditRef(approval.decisionRef)
    || approval.identityProofStatus !== "not-provided") {
    throw new TypeError("External approval hook is not an implementation approval");
  }
  if (approval.implementationApproval !== true || approval.activationApproval !== false) {
    throw new TypeError("Phase 3 approval hook permits implementation only, never activation");
  }
  return {
    approved: true,
    proposalId: record.proposalId,
    tenantId: record.tenantId,
    workspaceId: record.workspaceId,
    implementationApproval: true,
    activationApproval: false,
  };
}

export function applyExternalProposalApproval(record, approval) {
  const hook = validateProposalExternalApprovalHook(record, approval);
  const approved = transitionProposalRecord(record, "approved", {
    tenantId: approval.tenantId,
    workspaceId: approval.workspaceId,
    environmentId: approval.environmentId,
    actorId: approval.actorId,
    actorRole: approval.actorRole,
    requestId: record.requestId,
    decisionRef: approval.decisionRef,
  });
  return { ...hook, record: approved };
}
