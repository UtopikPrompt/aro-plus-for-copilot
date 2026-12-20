import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  COMMAND_NAMES,
  createCommandBoundary,
  validateCommandEnvelope,
} = require("../src/commandBoundary.js");

const now = "2026-12-20T19:32:00.000Z";

function envelope(command = "validateCommandBoundary", overrides = {}) {
  const kinds = {
    validateCommandBoundary: "command-boundary",
    validateCompatibility: "compatibility",
    inspectProposalReadiness: "proposal-readiness",
    inspectFailureDisposition: "failure-disposition",
  };
  const base = {
    boundaryVersion: "1.0.0",
    command,
    scope: {
      tenantId: "tenant-p2",
      workspaceId: "workspace-p2",
      environmentId: "development",
    },
    actorId: "management-validator-001",
    actorRole: "management-validator",
    requestId: "request-p2-001",
    idempotencyKey: "idempotency-p2-001",
    evidence: { refs: ["audit://evidence/p2/001"] },
    target: {
      kind: kinds[command],
      tenantId: "tenant-p2",
      workspaceId: "workspace-p2",
      environmentId: "development",
      activationRequested: false,
    },
    expiresAt: "2026-12-20T19:34:00.000Z",
    nonce: "nonce-p2-000000001",
    identity: {
      mode: "structural-only",
      identityVerified: false,
    },
  };
  return { ...base, ...overrides };
}

test("all four P2 commands are validation-only and default-disabled", () => {
  assert.deepEqual(COMMAND_NAMES, [
    "validateCommandBoundary",
    "validateCompatibility",
    "inspectProposalReadiness",
    "inspectFailureDisposition",
  ]);
  const boundary = createCommandBoundary({ now: () => now });
  for (const command of COMMAND_NAMES) {
    const result = boundary.validate(command, envelope(command));
    assert.equal(result.code, "BOUNDARY_DISABLED");
    assert.equal(result.mutation, false);
    assert.equal(result.activationAllowed, false);
    assert.equal(result.baselinePreserved, true);
    assert.equal(result.identityVerified, false);
  }
});

test("structural envelope accepts exact scope, actor, evidence, target, expiry, and nonce", () => {
  for (const command of COMMAND_NAMES) {
    const result = validateCommandEnvelope(envelope(command), { now });
    assert.equal(result.valid, true, command);
  }
});

test("unknown fields and all exact-boundary failures are rejected", () => {
  const cases = [
    [{ extra: true }, "INVALID_FIELDS"],
    [{ scope: { ...envelope().scope, extra: true } }, "INVALID_SCOPE"],
    [{ actorRole: "evolution-producer" }, "INVALID_ACTOR_OR_REQUEST"],
    [{ evidence: { refs: ["not-audit"] } }, "INVALID_EVIDENCE"],
    [{ target: { ...envelope().target, workspaceId: "workspace-other" } }, "INVALID_TARGET"],
    [{ expiresAt: "2026-12-20T19:31:00.000Z" }, "INVALID_EXPIRY"],
    [{ nonce: "short" }, "INVALID_NONCE"],
    [{ identity: { mode: "structural-only", identityVerified: true } }, "INDEPENDENT_IDENTITY_REQUIRED"],
    [{ boundaryVersion: "2.0.0" }, "INCOMPATIBLE_VERSION"],
  ];
  for (const [override, code] of cases) {
    const result = validateCommandEnvelope(envelope("validateCommandBoundary", override), { now });
    assert.equal(result.code, code);
    assert.equal(result.valid, false);
  }
});

test("activation-oriented target is rejected without independent identity resolution", () => {
  const result = validateCommandEnvelope(envelope("validateCommandBoundary", {
    target: { ...envelope().target, kind: "activation", activationRequested: true },
  }), { now });
  assert.equal(result.code, "INDEPENDENT_IDENTITY_REQUIRED");
});

test("enabled validation boundary returns immutable read-only guarantees", () => {
  const boundary = createCommandBoundary({ enabled: true, now: () => now });
  const result = boundary.validate("validateCommandBoundary", envelope());
  assert.equal(result.code, "VALIDATED");
  assert.equal(result.mutation, false);
  assert.equal(result.activationAllowed, false);
  assert.equal(result.baselinePreserved, true);
  assert.ok(Object.isFrozen(result));
});

test("identical digest replays but conflicts and nonce reuse are rejected", () => {
  const boundary = createCommandBoundary({ enabled: true, now: () => now });
  const first = envelope();
  assert.equal(boundary.validate(first.command, first).code, "VALIDATED");
  assert.equal(boundary.validate(first.command, structuredClone(first)).replayed, true);

  const conflict = envelope("validateCommandBoundary", {
    evidence: { refs: ["audit://evidence/p2/conflict"] },
  });
  assert.equal(boundary.validate(conflict.command, conflict).code, "REQUEST_CONFLICT");

  const idem = envelope("validateCommandBoundary", {
    requestId: "request-p2-002",
  });
  assert.equal(boundary.validate(idem.command, idem).code, "IDEMPOTENCY_CONFLICT");

  const reusedNonce = envelope("validateCommandBoundary", {
    requestId: "request-p2-003",
    idempotencyKey: "idempotency-p2-003",
  });
  assert.equal(boundary.validate(reusedNonce.command, reusedNonce).code, "NONCE_REUSED");
});

test("replay state is bounded and process-memory only", () => {
  const boundary = createCommandBoundary({ enabled: true, replayLimit: 2, now: () => now });
  for (let index = 1; index <= 3; index += 1) {
    const request = envelope("validateCommandBoundary", {
      requestId: `request-p2-${index.toString().padStart(3, "0")}-bounded`,
      idempotencyKey: `idempotency-p2-${index.toString().padStart(3, "0")}`,
      nonce: `nonce-p2-${index.toString().padStart(9, "0")}`,
    });
    assert.equal(boundary.validate(request.command, request).valid, true);
  }
  assert.equal(boundary.replayedCount(), 2);
});
