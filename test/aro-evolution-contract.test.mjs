import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  createProposalRecord,
  transitionProposalRecord as rawTransitionProposalRecord,
  validateProposalRecord,
  PROPOSAL_TRANSITIONS,
  PROPOSAL_MIGRATION_RECORD,
  createProposalApprovalRequest,
  validateProposalExternalApprovalHook,
} from "../src/proposalRecords.mjs";
import { createMcpBroker, MCP_DEFAULT_POLICY } from "../src/mcpBroker.mjs";
import { createFakeMcpSandbox } from "./fixtures/fakeMcpSandbox.mjs";
import { createFakeSecretResolver } from "./fixtures/fakeSecretResolver.mjs";
import {
  transitionContractLifecycle,
  CONTRACT_LIFECYCLE_STATES,
} from "../src/governanceContracts.mjs";
import {
  createWorkspaceMemory,
  MEMORY_DEFAULT_POLICY,
  MEMORY_ADAPTER_CAPABILITIES,
  unavailableMemoryAdapter,
} from "../src/workspaceMemory.mjs";
import {
  createSanitizedKnowledgeExchange,
  redactSanitizedKnowledgeContent,
  KNOWLEDGE_EXCHANGE_CAPABILITIES,
} from "../src/sanitizedKnowledgeExchange.mjs";
import {
  createFineTuningCandidate,
  enforceFineTuningKillSwitch,
  FINE_TUNING_JOB_ADAPTER_CAPABILITIES,
  disabledFineTuningJobAdapter,
} from "../src/fineTuningCandidates.mjs";

const docs = new URL("../docs/", import.meta.url);

function transitionProposalRecord(record, nextState, context = {}) {
  return rawTransitionProposalRecord(record, nextState, {
    requestId: record.requestId,
    ...context,
  });
}

async function readDoc(name) {
  return readFile(new URL(name, docs), "utf8");
}

function jsonExamples(markdown) {
  return [...markdown.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((match) =>
    JSON.parse(match[1]),
  );
}

function assertEnvelope(record) {
  assert.match(record.contractVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(typeof record.tenantId, "string");
  assert.ok(record.tenantId.length > 0);
  assert.equal(typeof record.workspaceId, "string");
  assert.ok(record.workspaceId.length > 0);
}

function assertCorrelatedEnvelope(record) {
  assertEnvelope(record);
  assert.equal(typeof record.actorId, "string");
  assert.ok(record.actorId.length > 0);
  assert.equal(typeof record.actorRole, "string");
  assert.ok(record.actorRole.length > 0);
  assert.equal(typeof record.requestId, "string");
  assert.ok(record.requestId.length > 0);
}

function phase5KnowledgeEnvelope(requestId = "knowledge-request") {
  return {
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-knowledge-001",
    actorRole: "evolution-knowledge",
    requestId,
  };
}

function phase5FineTuningEnvelope(requestId = "fine-tuning-request") {
  return {
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    requestId,
    baselinePassed: true,
    heldOutPassed: true,
  };
}

test("Phase 1 authority contract preserves Management and Evolution domains", async () => {
  const markdown = await readDoc("aro-evolution-authority-contract.md");
  assert.match(markdown, /\*\*Contract status:\*\* Phase 1 contract-only/);
  assert.match(markdown, /Routing and dispatch \| Aro Management/);
  assert.match(markdown, /Evolution dispatching workers or changing routing directly/);
  assert.match(markdown, /Activation and rollback \| Aro Management/);
  assert.match(markdown, /Evolution activating or rolling back live behavior/);
  assert.match(markdown, /Runtime identity \| Aro Management/);
  assert.match(markdown, /Knowledge exchange \| Aro Evolution/);
  assert.match(markdown, /Credentials, fine-tuning artifacts, and memory content are excluded/);
  assert.match(markdown, /Management may not create a proposal or own its approval-state transition/);
  assert.match(markdown, /Evolution.*record.*approval decision[\s\S]*never.*grant/i);
});

test("integration contract examples have the required envelope shape", async () => {
  const markdown = await readDoc("aro-evolution-integration-contract.md");
  const examples = jsonExamples(markdown);
  assert.equal(examples.length, 2);
  for (const record of examples) {
    assertCorrelatedEnvelope(record);
  }

  assert.equal(examples[0].actorId, "user-123");
  assert.equal(examples[0].actorRole, "contract-author");
  assert.equal(examples[0].payload.constructor, Object);

  assert.equal(examples[1].actorId, "management-router-001");
  assert.equal(examples[1].actorRole, "management-routing");
  assert.equal(examples[1].status, "selected");
  assert.equal(examples[1].fallbackUsed, false);
  assert.equal(examples[1].judgeRequired, true);
  assert.match(markdown, /\| Memory record \| Evolution \| Management \|/);
  assert.match(markdown, /\| Knowledge record \| Evolution \| Management \|/);
  assert.match(markdown, /\| Fine-tuning record \| Evolution \| Management \|/);
  assert.match(markdown, /\| MCP credential reference \| Evolution \| Management \|/);
});

test("core contract examples use valid states and tenant boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");
  const examples = jsonExamples(markdown);
  assert.equal(examples.length, 14);
  for (const record of examples) {
    assertCorrelatedEnvelope(record);
  }

  assert.ok(["draft", "validated", "superseded", "expired", "rejected"].includes(examples[0].state));
  assert.equal(examples[0].source, "evolution");
  assert.equal(examples[0].actorRole, "evolution-producer");
  assert.equal(examples[0].requestId, "proposal-request-001");
  assert.match(examples[0].diffRef, /^audit:/);

  assert.equal(examples[1].state, "approved");
  assert.equal(examples[1].requestId, "approval-request-001");
  assert.equal(examples[1].actorRole, "release-owner");

  assert.equal(examples[3].state, "signed");
  assert.equal(examples[3].previousSnapshotId, "snapshot-000");
  assertCorrelatedEnvelope(examples[3].activationRequest);
  assert.equal(examples[3].activationRequest.requestId, "activation-001");
  assert.equal(examples[3].activationRequest.state, "pending");

  assert.equal(examples[4].judgeId, "quality-journal");
  assert.equal(examples[4].state, "accepted");

  const explicitApproval = examples.find((record) => record.approvalId === "approval-phase1-20261220");
  assert.ok(explicitApproval);
  assert.equal(explicitApproval.actorId, "@SteeveGL");
  assert.equal(explicitApproval.actorRole, "human-approver");
  assert.equal(explicitApproval.state, "approved");
  assert.equal(explicitApproval.identityProofRef, null);
  assert.equal(explicitApproval.identityProofStatus, "not-provided");
  assert.equal(explicitApproval.implementationApproval, true);
  assert.equal(explicitApproval.activationApproval, false);

  for (const recordName of [
    "Runtime identity",
    "Routing outcome",
    "Rollback record",
    "Memory",
    "Knowledge",
    "Fine-tuning candidate",
    "MCP credential reference",
  ]) {
    assert.match(markdown, new RegExp(`\\| ${recordName} \\|`));
  }

  assert.equal(examples.find((record) => record.memoryId)?.contentExcluded, true);
  assert.equal(examples.find((record) => record.knowledgeId)?.rawSourceExcluded, true);
  assert.equal(examples.find((record) => record.candidateId)?.liveMutation, false);
  assert.equal(examples.find((record) => record.mcpCredentialId)?.secretValueExcluded, true);
});

test("proposal and approval transitions enforce authority boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");

  assert.match(markdown, /draft --> validated/);
  assert.match(markdown, /pending --> approved/);
  assert.match(markdown, /approved --> expired/);
  assert.match(markdown, /Proposal creation and approval-state transitions belong exclusively to\s+Evolution/);
  assert.match(markdown, /Management may not create a proposal or own its approval-state transitions/);
  assert.match(markdown, /Evolution records the exact external human decision but never grants that/);
  assert.match(markdown, /Management owns digest-bound validated live application and restore[\s\S]*evidence/);
});

test("Evolution remains unavailable and cannot dispatch or activate", async () => {
  const failure = await readDoc("aro-evolution-failure-compatibility.md");
  const authority = await readDoc("aro-evolution-authority-contract.md");

  assert.match(failure, /Evolution unavailable/);
  assert.match(failure, /Continue existing routing and approved fallback/);
  assert.match(failure, /Evolution failure cannot dispatch workers or activate, promote, or roll back live state/);
  assert.match(authority, /Evolution dispatching workers or changing routing directly/);
});

test("failure compatibility contract is fail-safe and supports unavailable Evolution", async () => {
  const markdown = await readDoc("aro-evolution-failure-compatibility.md");
  assert.match(markdown, /Evolution unavailable/);
  assert.match(markdown, /Continue existing routing and approved fallback/);
  assert.match(markdown, /Missing snapshot or checksum/);
  assert.match(markdown, /Evolution failure cannot dispatch workers or activate, promote, or roll back live state/);
  assert.match(markdown, /Unsupported major versions fail closed/);
});

test("proposal records validate scope, evidence, and governed transitions", () => {
  const proposal = createProposalRecord({
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    requestId: "proposal-request-001",
    proposalId: "proposal-001",
    diffRef: "audit://diff/proposal-001",
    evidenceRefs: ["audit://judge/preflight-001"],
    risk: "medium",
    expiresAt: "2026-12-26T17:01:31Z",
    changes: {
      source: "audit://source/proposal-001",
      routing: "audit://routing/proposal-001",
      skills: "audit://skills/proposal-001",
      mcp: "audit://change/mcp/proposal-001",
      memory: "audit://change/memory/proposal-001",
      configuration: "audit://configuration/proposal-001",
    },
  });

  assert.equal(validateProposalRecord(proposal), proposal);
  assert.equal(proposal.state, "draft");
  const validated = transitionProposalRecord(proposal, "validated", {
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    reason: "contract validation passed",
    evidenceRef: "audit://validation/proposal-001",
  });
  assert.equal(validated.state, "validated");
  assert.ok(validated.evidenceRefs.includes("audit://validation/proposal-001"));
  assert.ok(PROPOSAL_TRANSITIONS.validated.includes("pendingApproval"));
  assert.throws(
    () => rawTransitionProposalRecord(validated, "pendingApproval", {
      actorId: "evolution-agent-001",
      actorRole: "evolution-producer",
      tenantId: validated.tenantId,
      workspaceId: validated.workspaceId,
      environmentId: validated.environmentId,
    }),
    /requestId is required/,
  );
  assert.throws(
    () => transitionProposalRecord(proposal, "applied", {
      actorId: "evolution-agent-001",
      actorRole: "evolution-producer",
      tenantId: "tenant.example",
      workspaceId: "workspace.alpha",
      environmentId: "environment.alpha",
    }),
    /Unsupported proposal state/,
  );
  assert.throws(
    () => createProposalRecord({
      tenantId: "tenant.example",
      workspaceId: "workspace.alpha",
        environmentId: "environment.alpha",
      actorId: "evolution-agent-002",
      actorRole: "evolution-producer",
      requestId: "proposal-request-002",
      proposalId: "proposal-002",
      diffRef: "audit://diff/proposal-002",
      evidenceRefs: [],
      risk: "medium",
      expiresAt: "2026-12-26T17:01:31Z",
      changes: { memory: "memoryContent" },
    }),
  );
});

test("proposal approval records remain Evolution-owned and reject live state transitions", () => {
  const proposal = createProposalRecord({
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    requestId: "proposal-request-security",
    proposalId: "proposal-security",
    diffRef: "audit://diff/proposal-security",
    evidenceRefs: ["audit://judge/preflight-security"],
    risk: "medium",
    expiresAt: "2026-12-26T17:01:31Z",
  });
  const validated = transitionProposalRecord(proposal, "validated", {
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
  });
  const pending = transitionProposalRecord(validated, "pendingApproval", {
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
  });

  assert.throws(
    () => transitionProposalRecord(pending, "approved"),
    /tenantId is required/,
  );
  assert.throws(
    () => transitionProposalRecord(pending, "applied"),
    /Unsupported proposal state/,
  );
  const approved = transitionProposalRecord(pending, "approved", {
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    actorId: "human-approver-001",
    actorRole: "human-approver",
    decisionRef: "audit://decision/proposal-security",
  });
  assert.equal(approved.state, "approved");
  assert.throws(
    () => transitionProposalRecord(approved, "applied", {
      tenantId: "tenant.example",
      workspaceId: "workspace.alpha",
      environmentId: "environment.alpha",
      actorId: "management-validator-001",
      actorRole: "management-validator",
      decisionRef: "audit://application/proposal-security",
    }),
    /Unsupported proposal state/,
  );
});

test("contract lifecycle is exact, forward-only, and version-compatible", () => {
  assert.deepEqual(CONTRACT_LIFECYCLE_STATES, [
    "announced", "compatible", "restricted", "retired", "withdrawn",
  ]);
  const announced = {
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    requestId: "contract-request-001",
    actorId: "management-validator-001",
    actorRole: "management-validator",
    contractVersion: "1.1.0",
    contractId: "catalog-contract",
    state: "announced",
    auditRef: "audit://contract/catalog-announced",
    compatibility: "preserved",
  };
  const context = {
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    requestId: announced.requestId,
    actorId: "management-validator-001",
    actorRole: "management-validator",
    decisionRef: "audit://contract/compatible",
  };
  assert.equal(transitionContractLifecycle(
    announced,
    "compatible",
    context,
  ).state, "compatible");
  assert.throws(
    () => transitionContractLifecycle(announced, "restricted", context),
    /Invalid contract lifecycle transition/,
  );
  assert.throws(
    () => transitionContractLifecycle(
      { ...announced, contractVersion: "2.0.0" },
      "compatible",
      context,
    ),
    /lifecycle is invalid/,
  );
});

test("Phase 3 human approval hook is proposal-only and cannot activate", () => {
  const proposal = createProposalRecord({
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    requestId: "proposal-request-approval-hook",
    proposalId: "proposal-approval-hook",
    diffRef: "audit://diff/proposal-approval-hook",
    evidenceRefs: ["audit://judge/preflight-approval-hook"],
    risk: "medium",
    expiresAt: "2026-12-26T17:01:31Z",
  });

  const validated = transitionProposalRecord(proposal, "validated", {
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
  });
  const pending = transitionProposalRecord(validated, "pendingApproval", {
    actorId: "evolution-agent-001",
    actorRole: "evolution-producer",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
  });
  const request = createProposalApprovalRequest(pending, {
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    approvalRequestId: "approval-request-phase3",
    actorId: "management-human-owner",
    actorRole: "management-human-approval",
  });
  assert.equal(request.state, "pending");
  assert.equal(request.implementationApproval, true);
  assert.equal(request.activationApproval, false);
  assert.deepEqual(validateProposalExternalApprovalHook(pending, {
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    environmentId: "environment.alpha",
    proposalId: "proposal-approval-hook",
    proposalDigest: pending.proposalDigest,
    decisionRef: "audit://decision/approval-hook",
    approvalId: "approval-phase3",
    actorId: "@SteeveGL",
    actorRole: "human-approver",
    identityProofStatus: "not-provided",
    state: "approved",
    implementationApproval: true,
    activationApproval: false,
  }), {
    approved: true,
    proposalId: "proposal-approval-hook",
    tenantId: "tenant.example",
    workspaceId: "workspace.alpha",
    implementationApproval: true,
    activationApproval: false,
  });
  assert.throws(
    () => validateProposalExternalApprovalHook(pending, {
      tenantId: "tenant.example",
      workspaceId: "workspace.alpha",
      environmentId: "environment.alpha",
      proposalId: "proposal-approval-hook",
      proposalDigest: pending.proposalDigest,
      decisionRef: "audit://decision/approval-hook-denied",
      actorId: "@SteeveGL",
      actorRole: "human-approver",
      identityProofStatus: "not-provided",
      state: "approved",
      implementationApproval: true,
      activationApproval: true,
    }),
    /never activation/,
  );
  assert.equal(PROPOSAL_MIGRATION_RECORD.removedAutomaticProposalPromotion, true);
  assert.equal(PROPOSAL_MIGRATION_RECORD.removedDirectMutation, true);
  assert.equal(PROPOSAL_MIGRATION_RECORD.liveMutation, false);
  assert.equal(PROPOSAL_MIGRATION_RECORD.approvalOwner, "Aro Evolution");
  assert.equal(PROPOSAL_MIGRATION_RECORD.approvalAuthority, "external-human");
});

test("Phase 4 MCP broker is default-deny, scoped, bounded, and audited", async () => {
  assert.deepEqual(MCP_DEFAULT_POLICY.preferredTransports, ["stdio", "loopback"]);
  assert.equal(MCP_DEFAULT_POLICY.defaultAllow, false);
  assert.equal(MCP_DEFAULT_POLICY.timeoutMs, 30_000);
  assert.equal(MCP_DEFAULT_POLICY.retries, 0);
  assert.equal(MCP_DEFAULT_POLICY.maxConcurrency, 4);
  assert.equal(MCP_DEFAULT_POLICY.networkRequiresTls, true);
  assert.equal(MCP_DEFAULT_POLICY.allowInboundListener, false);

  const sandboxAdapter = createFakeMcpSandbox();
  const secretResolver = createFakeSecretResolver();
  const broker = createMcpBroker({
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    sandboxAdapter,
    secretResolver,
    allowlist: [{
      serverId: "local-tools",
      toolName: "read",
      transport: "stdio",
      secretRef: "secret-ref:tenant-a.workspace-a.local-tools",
    }],
  });

  await assert.rejects(
    broker.executeTool({
      tenantId: "tenant-b",
      workspaceId: "workspace-b",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-request-cross-scope",
      serverId: "local-tools",
      toolName: "read",
      transport: "stdio",
    }),
    /scope mismatch/,
  );
  await assert.rejects(
    broker.executeTool({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-request-denied",
      serverId: "not-listed",
      toolName: "read",
      transport: "stdio",
    }),
    /default-deny allowlist/,
  );

  const result = await broker.executeTool({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-mcp-001",
    actorRole: "evolution-mcp",
    requestId: "mcp-request-success",
    serverId: "local-tools",
    toolName: "read",
    transport: "stdio",
    argsRef: "audit://args/read-001",
  });
  assert.deepEqual(result, { outcome: "completed" });
  assert.equal(sandboxAdapter.state.terminations, 1);
  assert.equal(sandboxAdapter.state.releases, 1);
  assert.equal(secretResolver.state.releases, 1);
  const catalog = broker.getCatalog({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-mcp-001",
    actorRole: "evolution-mcp",
    requestId: "mcp-catalog-request",
    topK: 10,
  });
  assert.equal(catalog.length, 1);
  assert.equal(catalog.topK, 5);
  assert.equal(catalog.migrationWarning, "legacy-top-k-clamped");
  assert.throws(
    () => broker.getCatalog({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-catalog-request-invalid",
      topK: 11,
    }),
    /bounded between 1 and 10/,
  );
  assert.deepEqual(
    broker.getCatalogResource({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-resource-request",
      serverId: "local-tools",
      toolName: "read",
      resourceRef: "audit://mcp/resource/read-001",
    }),
    {
      serverId: "local-tools",
      toolName: "read",
      transport: "stdio",
      resourceRef: "audit://mcp/resource/read-001",
      activation: false,
      executionRequested: false,
      liveMutation: false,
    },
  );
  await assert.rejects(
    broker.executeTool({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-request-with-raw-args",
      serverId: "local-tools",
      toolName: "read",
      transport: "stdio",
      args: "password=should-not-pass",
    }),
    /unsupported field/,
  );
  assert.throws(
    () => createMcpBroker({
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      allowlist: [],
      policy: { timeoutMs: 30_001 },
    }),
    /bounded production defaults/,
  );
  assert.throws(
    () => createMcpBroker({
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      allowlist: [{
        serverId: "cross-tools",
        toolName: "read",
        transport: "stdio",
        secretRef: "secret-ref:tenant-b.workspace-b.cross-tools",
      }],
    }),
    /broker tenant and workspace scope/,
  );
  assert.throws(
    () => createMcpBroker({
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      allowlist: [{
        serverId: "mixed-tools",
        toolName: "read",
        transport: "stdio",
        secretRef: "secret-ref:tenant-a.workspace-b.workspace-a.x",
      }],
    }),
    /broker tenant and workspace scope/,
  );
  const failingBroker = createMcpBroker({
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    sandboxAdapter: createFakeMcpSandbox({ failure: true }),
    secretResolver: createFakeSecretResolver(),
    allowlist: [{
      serverId: "failing-tools",
      toolName: "read",
      transport: "stdio",
      secretRef: "secret-ref:tenant-a.workspace-a.failing-tools",
    }],
  });
  await assert.rejects(
    failingBroker.executeTool({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-mcp-001",
      actorRole: "evolution-mcp",
      requestId: "mcp-request-secret-error",
      serverId: "failing-tools",
      toolName: "read",
      transport: "stdio",
      argsRef: "audit://args/failing-001",
    }),
    /MCP call unavailable/,
  );
  const failingAudit = JSON.stringify(failingBroker.getAudit());
  assert.doesNotMatch(failingAudit, /super-secret|password|secretRef|credential|deterministic private/);

  assert.throws(
    () => createMcpBroker({
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      allowlist: [{
        serverId: "network-tools",
        toolName: "call",
        transport: "network",
        destination: "api.example.test",
        tls: true,
        inboundListener: true,
      }],
    }),
    /Inbound MCP listeners are prohibited/,
  );
});

test("Phase 4 workspace memory enforces lifecycle, redaction, and isolation", () => {
  const memory = createWorkspaceMemory({
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
  });
  assert.equal(MEMORY_DEFAULT_POLICY.persistence, "none");
  assert.equal(MEMORY_DEFAULT_POLICY.retentionDays, 30);
  assert.equal(MEMORY_DEFAULT_POLICY.sessionEndTransient, true);
  assert.equal(MEMORY_DEFAULT_POLICY.ttlMs, 30 * 24 * 60 * 60 * 1000);

  const record = memory.write({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-001",
    recordId: "audit://memory/001",
    consentRef: "audit://consent/001",
    provenanceRef: "audit://source/001",
    content: "password=super-secret api_key=another-secret The password is super-secret phrase email=jane@example.com phone=555-123-4567 name=Jane Doe address=123 Main Street ssn=123-45-6789 {\"aws_secret_access_key\":\"verified-secret\",\"private_key\":\"verified-key\",\"name\":\"Jane Doe\",\"address\":\"123 Main Street\"}",
  });
  assert.match(record.content, /\[REDACTED\]/);
  assert.doesNotMatch(record.content, /super-secret|another-secret/);
  assert.doesNotMatch(record.content, /jane@example\.com|555-123-4567|123-45-6789|Jane Doe|123 Main Street/);
  assert.doesNotMatch(record.content, /verified-secret|verified-key/);
  const writeAudit = memory.getAudit().find((entry) =>
    entry.event === "memory.write");
  assert.equal(writeAudit.actorId, "evolution-memory-001");
  assert.equal(writeAudit.actorRole, "evolution-memory");
  assert.equal(writeAudit.requestId, "memory-request-001");

  assert.equal(
    memory.retrieve("audit://memory/001", {
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-memory-001",
      actorRole: "evolution-memory",
      requestId: "memory-request-retrieve",
    }).provenanceRef,
    "audit://source/001",
  );
  assert.equal(
    memory.invalidateCache("audit://memory/001", {
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-memory-001",
      actorRole: "evolution-memory",
      requestId: "memory-request-cache",
    }),
    true,
  );
  assert.throws(
    () => memory.retrieve("audit://memory/001", {
      tenantId: "tenant-b",
      workspaceId: "workspace-b",
      actorId: "evolution-memory-001",
      actorRole: "evolution-memory",
      requestId: "memory-request-cross-scope",
    }),
    /scope mismatch/,
  );

  const exported = memory.exportForWorkspace({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-export",
  });
  assert.equal(exported.persistence, "none");
  assert.equal(exported.records.length, 1);
  assert.equal(memory.remove("audit://memory/001", {
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-delete",
  }), true);
  assert.equal(memory.retrieve("audit://memory/001", {
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-after-delete",
  }), null);

  memory.write({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-002",
    recordId: "audit://memory/002",
    consentRef: "audit://consent/002",
    provenanceRef: "audit://source/002",
    content: "session-only",
  });
  assert.throws(
    () => memory.prune(),
    /authenticated scope and actor/,
  );
  assert.throws(
    () => memory.endSession(),
    /authenticated scope and actor/,
  );
  const ended = memory.endSession({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-session-end",
  });
  assert.equal(ended.removedRecords, 1);
  assert.equal(ended.removedCache, 0);
  const withdrawalMemory = createWorkspaceMemory({
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
  });
  withdrawalMemory.write({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-withdraw",
    recordId: "audit://memory/withdraw-001",
    consentRef: "audit://consent/withdraw-001",
    provenanceRef: "audit://source/withdraw-001",
    content: "withdrawable",
  });
  assert.equal(withdrawalMemory.withdraw("audit://memory/withdraw-001", {
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-request-withdraw",
  }), true);
  assert.throws(
    () => createWorkspaceMemory({
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      ttlMs: 31 * 24 * 60 * 60 * 1000,
    }),
    /no greater than 30 days/,
  );
  assert.throws(
    () => memory.write({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-memory-001",
      actorRole: "evolution-memory",
      requestId: "memory-request-live",
      recordId: "audit://memory/live-001",
      consentRef: "audit://consent/live-001",
      provenanceRef: "audit://source/live-001",
      content: "executeTool and liveMutation are prohibited",
    }),
    /prohibited executable or live-operation instructions/,
  );
});

test("Phase 4 foundations documentation describes the non-activated boundaries", async () => {
  const markdown = await readDoc("aro-evolution-phase4-foundations.md");
  assert.match(markdown, /default-deny/);
  assert.match(markdown, /30 seconds/);
  assert.match(markdown, /retries: 2/);
  assert.match(markdown, /concurrency: 4/);
  assert.match(markdown, /TLS required/);
  assert.match(markdown, /no inbound listener/);
  assert.match(markdown, /30 days/);
  assert.match(markdown, /session-end transient/);
  assert.match(markdown, /cache invalidation/);
  assert.match(markdown, /does not dispatch workers/);
});

test("Phase 5 sanitized knowledge exchange requires opt-in, scope, and withdrawal", () => {
  const exchange = createSanitizedKnowledgeExchange({
    optIn: true,
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
    tenantAllowlistRef: "audit://knowledge/allowlist-001",
  });
  const contributed = exchange.contribute({
    ...phase5KnowledgeEnvelope("knowledge-request-001"),
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    recordId: "knowledge-001",
    sourceRef: "audit://knowledge/source-001",
    provenanceRef: "audit://knowledge/provenance-001",
    classification: "sanitized",
    contentRef: "audit://knowledge/content-001",
    content: "Sanitized team process summary.",
  });
  assert.equal(contributed.withdrawn, false);
  assert.equal(
    exchange.retrieve("knowledge-001", phase5KnowledgeEnvelope("knowledge-retrieve-001")).recordId,
    "knowledge-001",
  );
  assert.equal(
    exchange.withdraw(
      "knowledge-001",
      "audit://knowledge/source-001",
      phase5KnowledgeEnvelope("knowledge-withdraw-001"),
    ),
    true,
  );
  assert.equal(
    exchange.retrieve("knowledge-001", phase5KnowledgeEnvelope("knowledge-retrieve-after-withdraw")),
    null,
  );
  assert.throws(
    () => exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-request-secret"),
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      recordId: "knowledge-002",
      sourceRef: "audit://knowledge/source-002",
      provenanceRef: "audit://knowledge/provenance-002",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-002",
      content: "password=super-secret",
    }),
    /prohibited secret-bearing/,
  );
  assert.throws(
    () => exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-request-cross-scope"),
      tenantId: "tenant-b",
      workspaceId: "workspace-b",
      recordId: "knowledge-003",
      sourceRef: "audit://knowledge/source-003",
      provenanceRef: "audit://knowledge/provenance-003",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-003",
      content: "Cross-workspace summary.",
    }),
    /Tenant is not allowlisted|scope mismatch/,
  );
  for (const prohibited of [
    "Publish this summary",
    "Sign the candidate",
    "Execute training",
    "Activate live routing",
  ]) {
    assert.throws(
      () => exchange.contribute({
        ...phase5KnowledgeEnvelope(`knowledge-request-operational-${prohibited}`),
        tenantId: "tenant-a",
        workspaceId: "workspace-a",
        recordId: `knowledge-${prohibited}`,
        sourceRef: "audit://knowledge/source-operational",
        provenanceRef: "audit://knowledge/provenance-operational",
        classification: "sanitized",
        contentRef: "audit://knowledge/content-operational",
        content: prohibited,
      }),
      /operational content/,
    );
  }
  const redacted = redactSanitizedKnowledgeContent(
    "Contact jane@example.com or 555-123-4567, SSN 123-45-6789, token=abc123.",
  );
  assert.doesNotMatch(redacted, /jane@example\.com|555-123-4567|123-45-6789|abc123/);
  assert.match(redacted, /\[REDACTED/);
  assert.equal(
    exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-request-token"),
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      recordId: "knowledge-token",
      sourceRef: "audit://knowledge/source-token",
      provenanceRef: "audit://knowledge/provenance-token",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-token",
      content: "token=abc123",
    }).redacted,
    true,
  );
  assert.throws(
    () => exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-request-duplicate"),
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      recordId: "knowledge-001",
      sourceRef: "audit://knowledge/source-duplicate",
      provenanceRef: "audit://knowledge/provenance-duplicate",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-duplicate",
      content: "Safe duplicate attempt.",
    }),
    /duplicate|immutable lineage/,
  );
  assert.throws(
    () => exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-request-strict"),
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      recordId: "knowledge-strict",
      sourceRef: "audit://knowledge/source-strict",
      provenanceRef: "audit://knowledge/provenance-strict",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-strict",
      content: "Strict summary.",
      training: true,
    }),
    /unsupported field|training|publish/,
  );
});

test("Phase 5 withdrawal derives source and removes sibling records", () => {
  const exchange = createSanitizedKnowledgeExchange({
    optIn: true,
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
    tenantAllowlistRef: "audit://knowledge/allowlist-withdrawal",
  });
  for (const recordId of ["knowledge-a", "knowledge-b"]) {
    exchange.contribute({
      ...phase5KnowledgeEnvelope(`knowledge-request-${recordId}`),
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      recordId,
      sourceRef: "audit://knowledge/source-a",
      provenanceRef: `audit://knowledge/provenance-${recordId}`,
      classification: "sanitized",
      contentRef: `audit://knowledge/content-${recordId}`,
      content: "Safe summary.",
    });
  }
  exchange.contribute({
    ...phase5KnowledgeEnvelope("knowledge-request-cross-source"),
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    recordId: "knowledge-c",
    sourceRef: "audit://knowledge/source-b",
    provenanceRef: "audit://knowledge/provenance-c",
    classification: "sanitized",
    contentRef: "audit://knowledge/content-c",
    content: "Different source summary.",
  });
  assert.equal(exchange.retrieve("knowledge-a", phase5KnowledgeEnvelope("knowledge-cache-a")).recordId, "knowledge-a");
  assert.equal(exchange.retrieve("knowledge-b", phase5KnowledgeEnvelope("knowledge-cache-b")).recordId, "knowledge-b");
  assert.equal(
    exchange.withdraw(
      "knowledge-a",
      "audit://knowledge/source-a",
      phase5KnowledgeEnvelope("knowledge-withdraw-siblings"),
    ),
    true,
  );
  assert.equal(
    exchange.retrieve("knowledge-a", phase5KnowledgeEnvelope("knowledge-retrieve-a")),
    null,
  );
  assert.equal(
    exchange.retrieve("knowledge-b", phase5KnowledgeEnvelope("knowledge-retrieve-b")),
    null,
  );
  assert.equal(
    exchange.retrieve("knowledge-c", phase5KnowledgeEnvelope("knowledge-retrieve-c")).recordId,
    "knowledge-c",
  );
});

test("Phase 5 source abstention withdraws matching knowledge records", () => {
  const exchange = createSanitizedKnowledgeExchange({
    optIn: true,
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
    tenantAllowlistRef: "audit://knowledge/allowlist-abstain",
  });
  exchange.contribute({
    ...phase5KnowledgeEnvelope("knowledge-request-abstain-a"),
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    recordId: "knowledge-a",
    sourceRef: "audit://knowledge/source-a",
    provenanceRef: "audit://knowledge/provenance-a",
    classification: "sanitized",
    contentRef: "audit://knowledge/content-a",
    content: "Safe summary.",
  });
  exchange.contribute({
    ...phase5KnowledgeEnvelope("knowledge-request-abstain-b"),
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    recordId: "knowledge-b",
    sourceRef: "audit://knowledge/source-a",
    provenanceRef: "audit://knowledge/provenance-b",
    classification: "sanitized",
    contentRef: "audit://knowledge/content-b",
    content: "Another safe summary.",
  });
  assert.equal(
    exchange.abstainSource(
      "audit://knowledge/source-a",
      phase5KnowledgeEnvelope("knowledge-abstain-request"),
    ),
    true,
  );
  assert.equal(
    exchange.retrieve("knowledge-a", phase5KnowledgeEnvelope("knowledge-retrieve-abstain-a")),
    null,
  );
  assert.equal(
    exchange.retrieve("knowledge-b", phase5KnowledgeEnvelope("knowledge-retrieve-abstain-b")),
    null,
  );
});

test("Phase 5 foundations documentation states candidate-only exclusions", async () => {
  const markdown = await readDoc("aro-evolution-phase5-foundations.md");
  assert.match(markdown, /Candidate-only; no promotion, execution, or activation/);
  assert.match(markdown, /PII and identifier-bearing/);
  assert.match(markdown, /explicit baseline and held-out pass results/);
  assert.match(markdown, /execute fine-tuning/);
  assert.match(markdown, /promote or sign a candidate/);
  assert.match(markdown, /mutate live routing/);
  assert.match(markdown, /retro-compatibility or legacy fallback paths/);
});

test("Phase 5 fine-tuning candidates remain inactive and isolated", () => {
  const candidate = createFineTuningCandidate({
    ...phase5FineTuningEnvelope("fine-tuning-request-001"),
    candidateId: "candidate-001",
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    datasetManifestRef: "audit://dataset/manifest-001",
    datasetChecksum: "a".repeat(64),
    consentRef: "audit://dataset/consent-001",
    baselineRef: "audit://evaluation/baseline-001",
    heldOutRef: "audit://evaluation/held-out-001",
    artifactRef: "audit://artifact/candidate-001",
    isolated: true,
    callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
    manifestChecksumRef: "audit://dataset/checksum-001",
  });
  assert.equal(candidate.state, "inactive");
  assert.equal(candidate.killSwitch, "armed");
  assert.equal(candidate.promotionAllowed, false);
  assert.equal(candidate.liveRoutingMutationAllowed, false);
  assert.equal(candidate.isolated, true);

  const stopped = enforceFineTuningKillSwitch(candidate);
  assert.equal(stopped.state, "inactive");
  assert.equal(stopped.killSwitch, "activated");
  assert.equal(stopped.promotionAllowed, false);
  assert.equal(stopped.liveRoutingMutationAllowed, false);

  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-002"),
      candidateId: "candidate-002",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-002",
      datasetChecksum: "invalid",
      consentRef: "audit://dataset/consent-002",
      baselineRef: "audit://evaluation/baseline-002",
      heldOutRef: "audit://evaluation/held-out-002",
      isolated: true,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
    }),
    /SHA-256/,
  );
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-failed-held-out"),
      candidateId: "candidate-failed-held-out",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-failed-held-out",
      datasetChecksum: "f".repeat(64),
      consentRef: "audit://dataset/consent-failed-held-out",
      baselineRef: "audit://evaluation/baseline-failed-held-out",
      heldOutRef: "audit://evaluation/held-out-failed-held-out",
      baselinePassed: true,
      heldOutPassed: false,
      isolated: true,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
    }),
    /passing baseline and held-out/,
  );
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-003"),
      candidateId: "candidate-003",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-003",
      datasetChecksum: "b".repeat(64),
      consentRef: "audit://dataset/consent-003",
      baselineRef: "audit://evaluation/baseline-003",
      heldOutRef: "audit://evaluation/held-out-003",
      isolated: false,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
    }),
    /isolated/,
  );
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-004"),
      candidateId: "candidate-004",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-004",
      datasetChecksum: "c".repeat(64),
      consentRef: "audit://dataset/consent-004",
      baselineRef: "audit://evaluation/baseline-004",
      heldOutRef: "audit://evaluation/held-out-004",
      isolated: true,
      callerScope: { tenantId: "tenant-b", workspaceId: "workspace-b" },
      tenantAllowlist: ["tenant-a"],
    }),
    /caller scope mismatch/,
  );
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-005"),
      candidateId: "candidate-005",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-005",
      datasetChecksum: "d".repeat(64),
      consentRef: "audit://dataset/consent-005",
      baselineRef: "audit://evaluation/baseline-005",
      heldOutRef: "audit://evaluation/held-out-005",
      isolated: true,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
      approvedPromotion: false,
      promotion: "prohibited",
    }),
    /unsupported field|promotion|activation/,
  );
  for (const prohibitedIntent of [
    ["training", "training"],
    ["publish", "publish"],
    ["sign", "sign"],
    ["live routing", "liveRouting"],
  ]) {
    const [label, field] = prohibitedIntent;
    assert.throws(
      () => createFineTuningCandidate({
        ...phase5FineTuningEnvelope(`fine-tuning-request-${label}`),
        candidateId: `candidate-${label}`,
        tenantId: "tenant-a",
        workspaceId: "workspace-a",
        datasetManifestRef: "audit://dataset/manifest-operational",
        datasetChecksum: "e".repeat(64),
        consentRef: "audit://dataset/consent-operational",
        baselineRef: "audit://evaluation/baseline-operational",
        heldOutRef: "audit://evaluation/held-out-operational",
        isolated: true,
        callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
        tenantAllowlist: ["tenant-a"],
        [field]: true,
      }),
      /unsupported field|promotion|activation/,
    );
  }
  for (const extraField of ["training", "publish"]) {
    assert.throws(
      () => createFineTuningCandidate({
        ...phase5FineTuningEnvelope(`fine-tuning-request-${extraField}`),
        candidateId: `candidate-${extraField}`,
        tenantId: "tenant-a",
        workspaceId: "workspace-a",
        datasetManifestRef: "audit://dataset/manifest-strict",
        datasetChecksum: "e".repeat(64),
        consentRef: "audit://dataset/consent-strict",
        baselineRef: "audit://evaluation/baseline-strict",
        heldOutRef: "audit://evaluation/held-out-strict",
        isolated: true,
        callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
        tenantAllowlist: ["tenant-a"],
        [extraField]: false,
      }),
      /unsupported field|training|publish/,
    );
  }
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-request-empty-evidence"),
      candidateId: "candidate-empty-evidence",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "",
      datasetChecksum: "e".repeat(64),
      consentRef: "audit://dataset/consent-empty",
      baselineRef: "audit://evaluation/baseline-empty",
      heldOutRef: "audit://evaluation/held-out-empty",
      isolated: true,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
    }),
    /datasetManifestRef|audit reference/,
  );
});

test("P6 workspace memory exposes only unavailable in-process adapter evidence", async () => {
  assert.ok(Object.isFrozen(unavailableMemoryAdapter));
  assert.ok(Object.isFrozen(MEMORY_ADAPTER_CAPABILITIES));
  assert.ok(Object.values(MEMORY_ADAPTER_CAPABILITIES).every((value) => value === false));
  assert.throws(() => unavailableMemoryAdapter.persist(), /unavailable/);
  assert.throws(() => unavailableMemoryAdapter.restore(), /unavailable/);
  assert.throws(() => unavailableMemoryAdapter.sync(), /unavailable/);

  const memory = createWorkspaceMemory({
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    ttlMs: 1,
  });
  memory.write({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-p6-write",
    recordId: "audit://memory/p6-expiry",
    consentRef: "audit://consent/p6-expiry",
    provenanceRef: "audit://source/p6-expiry",
    content: "ephemeral evidence",
  });
  await new Promise((resolve) => setTimeout(resolve, 3));
  const exportEnvelope = memory.exportForWorkspace({
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    requestId: "memory-p6-export",
  });
  assert.equal(exportEnvelope.durable, false);
  assert.equal(exportEnvelope.adapter, "unavailable");
  assert.equal(exportEnvelope.records[0].state, "expired");
  assert.equal(exportEnvelope.records[0].contentExcluded, true);
  assert.ok(!("content" in exportEnvelope.records[0]));
  assert.ok(Object.isFrozen(exportEnvelope.records));
  assert.ok(Object.isFrozen(exportEnvelope.records[0]));
  assert.throws(
    () => memory.write({
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      actorId: "evolution-memory-001",
      actorRole: "evolution-memory",
      requestId: "memory-p6-duplicate",
      recordId: "audit://memory/p6-expiry",
      consentRef: "audit://consent/p6-expiry",
      provenanceRef: "audit://source/p6-expiry",
      content: "replacement",
    }),
    /duplicate|immutable/,
  );
});

test("P6 knowledge contract is same-scope, in-process, and evidences invalidation", () => {
  assert.equal(KNOWLEDGE_EXCHANGE_CAPABILITIES.sameScope, true);
  assert.equal(KNOWLEDGE_EXCHANGE_CAPABILITIES.inProcess, true);
  assert.equal(KNOWLEDGE_EXCHANGE_CAPABILITIES.external, false);
  assert.equal(KNOWLEDGE_EXCHANGE_CAPABILITIES.crossTenant, false);
  assert.ok(Object.isFrozen(KNOWLEDGE_EXCHANGE_CAPABILITIES));
  const exchange = createSanitizedKnowledgeExchange({
    optIn: true,
    scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
    tenantAllowlistRef: "audit://knowledge/allowlist-p6",
  });
  exchange.contribute({
    ...phase5KnowledgeEnvelope("knowledge-p6-contribute"),
    recordId: "knowledge-p6",
    sourceRef: "audit://knowledge/source-p6",
    provenanceRef: "audit://knowledge/provenance-p6",
    classification: "sanitized",
    contentRef: "audit://knowledge/content-p6",
    content: "In-process summary.",
  });
  exchange.retrieve("knowledge-p6", phase5KnowledgeEnvelope("knowledge-p6-retrieve"));
  exchange.withdraw(
    "knowledge-p6",
    "audit://knowledge/source-p6",
    phase5KnowledgeEnvelope("knowledge-p6-withdraw"),
  );
  const evidence = exchange.getAudit().find(({ event }) => event === "knowledge.withdraw");
  assert.equal(evidence.cacheInvalidated, true);
  assert.equal(evidence.indexInvalidated, true);
  assert.equal(exchange.retrieve(
    "knowledge-p6",
    phase5KnowledgeEnvelope("knowledge-p6-after"),
  ), null);
  assert.throws(
    () => createSanitizedKnowledgeExchange({
      optIn: true,
      scope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a", "tenant-b"],
      tenantAllowlistRef: "audit://knowledge/allowlist-cross",
    }),
    /cross-tenant/,
  );
  assert.throws(
    () => exchange.contribute({
      ...phase5KnowledgeEnvelope("knowledge-p6-url"),
      recordId: "knowledge-p6-url",
      sourceRef: "audit://knowledge/source-p6-url",
      provenanceRef: "audit://knowledge/provenance-p6-url",
      classification: "sanitized",
      contentRef: "audit://knowledge/content-p6-url",
      content: "See https://example.invalid.",
    }),
    /external reference/,
  );
});

test("P6 fine-tuning records are immutable and job execution is unavailable", () => {
  assert.ok(Object.isFrozen(disabledFineTuningJobAdapter));
  assert.ok(Object.isFrozen(FINE_TUNING_JOB_ADAPTER_CAPABILITIES));
  assert.ok(Object.values(FINE_TUNING_JOB_ADAPTER_CAPABILITIES).every((value) => value === false));
  assert.throws(() => disabledFineTuningJobAdapter.submit(), /unavailable/);
  assert.throws(() => disabledFineTuningJobAdapter.compute(), /unavailable/);
  assert.throws(() => disabledFineTuningJobAdapter.upload(), /unavailable/);
  const candidate = createFineTuningCandidate({
    ...phase5FineTuningEnvelope("fine-tuning-p6"),
    candidateId: "candidate-p6",
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    datasetManifestRef: "audit://dataset/manifest-p6",
    datasetChecksum: "a".repeat(64),
    manifestChecksumRef: "audit://dataset/checksum-p6",
    consentRef: "audit://dataset/consent-p6",
    baselineRef: "audit://evaluation/baseline-p6",
    heldOutRef: "audit://evaluation/held-out-p6",
    artifactRef: "audit://artifact/candidate-p6",
    isolated: true,
    callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
    tenantAllowlist: ["tenant-a"],
  });
  for (const record of [
    candidate.datasetManifest,
    candidate.governance,
    candidate.evaluation,
    candidate.artifact,
    candidate.nonPromotion,
  ]) {
    assert.ok(Object.isFrozen(record));
  }
  assert.equal(candidate.state, "inactive");
  assert.equal(candidate.nonPromotion.promotionAllowed, false);
  assert.throws(
    () => createFineTuningCandidate({
      ...phase5FineTuningEnvelope("fine-tuning-p6-callback"),
      candidateId: "candidate-callback",
      tenantId: "tenant-a",
      workspaceId: "workspace-a",
      datasetManifestRef: "audit://dataset/manifest-callback",
      datasetChecksum: "b".repeat(64),
      consentRef: "audit://dataset/consent-callback",
      baselineRef: "audit://evaluation/baseline-callback",
      heldOutRef: "audit://evaluation/held-out-callback",
      isolated: true,
      callerScope: { tenantId: "tenant-a", workspaceId: "workspace-a" },
      tenantAllowlist: ["tenant-a"],
      callbackUrl: "https://example.invalid/callback",
    }),
    /unsupported field/,
  );
});
