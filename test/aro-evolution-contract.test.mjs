import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  createProposalRecord,
  transitionProposalRecord,
  validateProposalRecord,
  PROPOSAL_TRANSITIONS,
} from "../src/proposalRecords.mjs";

const docs = new URL("../docs/", import.meta.url);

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

test("Phase 1 authority contract preserves Management and Evolution domains", async () => {
  const markdown = await readDoc("aro-evolution-authority-contract.md");
  assert.match(markdown, /\*\*Contract status:\*\* Phase 1 contract-only/);
  assert.match(markdown, /Routing and dispatch \| Aro Management/);
  assert.match(markdown, /Evolution dispatching workers or changing routing directly/);
  assert.match(markdown, /Activation and rollback \| Aro Management/);
  assert.match(markdown, /Evolution activating or rolling back live behavior/);
  assert.match(markdown, /Credentials, fine-tuning artifacts, and memory content are excluded/);
  assert.match(markdown, /Management may not create or approve a proposal/);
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
});

test("core contract examples use valid states and tenant boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");
  const examples = jsonExamples(markdown);
  assert.equal(examples.length, 4);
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

  assert.equal(examples[2].state, "signed");
  assert.equal(examples[2].previousSnapshotId, "snapshot-000");
  assertCorrelatedEnvelope(examples[2].activationRequest);
  assert.equal(examples[2].activationRequest.requestId, "activation-001");
  assert.equal(examples[2].activationRequest.state, "pending");

  assert.equal(examples[3].judgeId, "quality-journal");
  assert.equal(examples[3].state, "accepted");
});

test("proposal and approval transitions enforce authority boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");

  assert.match(markdown, /draft --> validated/);
  assert.match(markdown, /pending --> approved/);
  assert.match(markdown, /approved --> expired/);
  assert.match(markdown, /proposal creation belongs exclusively to Evolution/);
  assert.match(markdown, /Management may not create or approve a proposal/);
  assert.match(markdown, /Management may not apply[\s\S]*it/);
  assert.match(markdown, /Evolution may prepare a proposal but may never grant or record approval/);
  assert.match(markdown, /only approval record Management may retain is evidence of an externally[\s\S]*authorized human decision/);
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
    actorId: "evolution-agent-001",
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
    reason: "contract validation passed",
    evidenceRef: "audit://validation/proposal-001",
  });
  assert.equal(validated.state, "validated");
  assert.ok(validated.evidenceRefs.includes("audit://validation/proposal-001"));
  assert.ok(PROPOSAL_TRANSITIONS.validated.includes("pendingApproval"));
  assert.throws(
    () => transitionProposalRecord(proposal, "applied"),
    /Invalid proposal transition/,
  );
  assert.throws(
    () => createProposalRecord({
      tenantId: "tenant.example",
      workspaceId: "workspace.alpha",
      actorId: "evolution-agent-002",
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
