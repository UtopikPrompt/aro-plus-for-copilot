"use strict";

const { createHash } = require("node:crypto");

const BOUNDARY_VERSION = "1.0.0";
const DEFAULT_REPLAY_LIMIT = 128;
const MAXIMUM_REQUEST_LIFETIME_MS = 5 * 60 * 1000;
const COMMAND_TARGETS = Object.freeze({
  validateCommandBoundary: "command-boundary",
  validateCompatibility: "compatibility",
  inspectProposalReadiness: "proposal-readiness",
  inspectFailureDisposition: "failure-disposition",
});
const COMMAND_NAMES = Object.freeze(Object.keys(COMMAND_TARGETS));
const ROOT_FIELDS = Object.freeze([
  "boundaryVersion",
  "command",
  "scope",
  "actorId",
  "actorRole",
  "requestId",
  "idempotencyKey",
  "evidence",
  "target",
  "expiresAt",
  "nonce",
  "identity",
]);
const SCOPE_FIELDS = Object.freeze(["tenantId", "workspaceId", "environmentId"]);
const EVIDENCE_FIELDS = Object.freeze(["refs"]);
const TARGET_FIELDS = Object.freeze([
  "kind",
  "tenantId",
  "workspaceId",
  "environmentId",
  "activationRequested",
]);
const IDENTITY_FIELDS = Object.freeze(["mode", "identityVerified"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactFields(record, fields, label) {
  if (!isRecord(record)) return `${label} must be an object`;
  const actual = Object.keys(record).sort();
  const expected = [...fields].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    return `${label} has missing or unknown fields`;
  }
  return null;
}

function nonBlank(value, maximum = 128) {
  return typeof value === "string"
    && value.trim() === value
    && value.length > 0
    && value.length <= maximum;
}

function identifier(value) {
  return nonBlank(value)
    && value.length >= 8
    && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value);
}

function auditRef(value) {
  return nonBlank(value, 300) && /^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [
      key,
      canonicalize(value[key]),
    ]));
  }
  return value;
}

function commandDigest(envelope) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(envelope)))
    .digest("hex");
}

function parseNow(now) {
  const value = now instanceof Date ? now.getTime() : Date.parse(now);
  return Number.isFinite(value) ? value : Date.now();
}

function validationResult(valid, code, reason = null) {
  return Object.freeze({ valid, code, reason });
}

function validateCommandEnvelope(envelope, options = {}) {
  const rootError = exactFields(envelope, ROOT_FIELDS, "Command envelope");
  if (rootError) return validationResult(false, "INVALID_FIELDS", rootError);
  if (envelope.boundaryVersion !== BOUNDARY_VERSION) {
    return validationResult(false, "INCOMPATIBLE_VERSION", "Unsupported command boundary version");
  }
  if (!COMMAND_NAMES.includes(envelope.command)) {
    return validationResult(false, "UNKNOWN_COMMAND", "Unsupported validation-only command");
  }

  const scopeError = exactFields(envelope.scope, SCOPE_FIELDS, "scope");
  if (scopeError) return validationResult(false, "INVALID_SCOPE", scopeError);
  if (!SCOPE_FIELDS.every((field) => identifier(envelope.scope[field]))) {
    return validationResult(false, "INVALID_SCOPE", "Scope identifiers are invalid");
  }
  if (!identifier(envelope.actorId)
      || envelope.actorRole !== "management-validator"
      || !identifier(envelope.requestId)
      || !identifier(envelope.idempotencyKey)) {
    return validationResult(
      false,
      "INVALID_ACTOR_OR_REQUEST",
      "Exact Management actor, role, request, and idempotency identifiers are required",
    );
  }

  const evidenceError = exactFields(envelope.evidence, EVIDENCE_FIELDS, "evidence");
  if (evidenceError) return validationResult(false, "INVALID_EVIDENCE", evidenceError);
  if (!Array.isArray(envelope.evidence.refs)
      || envelope.evidence.refs.length < 1
      || envelope.evidence.refs.length > 8
      || new Set(envelope.evidence.refs).size !== envelope.evidence.refs.length
      || !envelope.evidence.refs.every(auditRef)) {
    return validationResult(false, "INVALID_EVIDENCE", "Evidence refs must be unique bounded audit refs");
  }

  const targetError = exactFields(envelope.target, TARGET_FIELDS, "target");
  if (targetError) return validationResult(false, "INVALID_TARGET", targetError);
  if (envelope.target.kind === "activation" || envelope.target.activationRequested === true) {
    return validationResult(
      false,
      "INDEPENDENT_IDENTITY_REQUIRED",
      "Activation-oriented targets require independent identity verification",
    );
  }
  if (envelope.target.activationRequested !== false
      || envelope.target.kind !== COMMAND_TARGETS[envelope.command]) {
    return validationResult(false, "INVALID_TARGET", "Target is not exact for the requested command");
  }
  if (!SCOPE_FIELDS.every((field) =>
    envelope.target[field] === envelope.scope[field])) {
    return validationResult(false, "INVALID_TARGET", "Target must exactly match command scope");
  }

  if (typeof envelope.expiresAt !== "string") {
    return validationResult(false, "INVALID_EXPIRY", "Expiry is required");
  }
  const expiry = Date.parse(envelope.expiresAt);
  const now = parseNow(options.now ?? Date.now());
  if (!Number.isFinite(expiry)
      || new Date(expiry).toISOString() !== envelope.expiresAt
      || expiry <= now
      || expiry - now > MAXIMUM_REQUEST_LIFETIME_MS) {
    return validationResult(
      false,
      "INVALID_EXPIRY",
      "Expiry must be a future canonical instant within five minutes",
    );
  }
  if (!nonBlank(envelope.nonce, 128)
      || envelope.nonce.length < 16
      || !/^[A-Za-z0-9._:-]+$/.test(envelope.nonce)) {
    return validationResult(false, "INVALID_NONCE", "Nonce must be a bounded replay nonce");
  }

  const identityError = exactFields(envelope.identity, IDENTITY_FIELDS, "identity");
  if (identityError) return validationResult(false, "INVALID_IDENTITY", identityError);
  if (envelope.identity.mode !== "structural-only"
      || envelope.identity.identityVerified !== false) {
    return validationResult(
      false,
      "INDEPENDENT_IDENTITY_REQUIRED",
      "Identity is structural-only and must remain unverified",
    );
  }
  return validationResult(true, "VALIDATED");
}

function responseFor(valid, command, requestId, code, reason = null, replayed = false) {
  return Object.freeze({
    valid,
    accepted: valid,
    code,
    reason,
    command: command ?? null,
    requestId: requestId ?? null,
    replayed,
    mutation: false,
    activationAllowed: false,
    baselinePreserved: true,
    identityVerified: false,
  });
}

function createCommandBoundary(options = {}) {
  const enabled = options.enabled === true;
  const replayLimit = Number.isInteger(options.replayLimit)
    && options.replayLimit >= 1
    && options.replayLimit <= DEFAULT_REPLAY_LIMIT
    ? options.replayLimit
    : DEFAULT_REPLAY_LIMIT;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const replay = new Map();
  const byRequest = new Map();
  const byIdempotency = new Map();
  const byNonce = new Map();

  function evictOldest() {
    while (replay.size >= replayLimit) {
      const oldestDigest = replay.keys().next().value;
      const oldest = replay.get(oldestDigest);
      replay.delete(oldestDigest);
      if (byRequest.get(oldest.requestId) === oldestDigest) byRequest.delete(oldest.requestId);
      if (byIdempotency.get(oldest.idempotencyKey) === oldestDigest) {
        byIdempotency.delete(oldest.idempotencyKey);
      }
      if (byNonce.get(oldest.nonce) === oldestDigest) byNonce.delete(oldest.nonce);
    }
  }

  function validate(command, envelope) {
    if (!enabled) {
      return responseFor(false, command, envelope?.requestId, "BOUNDARY_DISABLED",
        "The P2 command boundary is default-disabled");
    }
    const validation = validateCommandEnvelope(envelope, { now: now() });
    if (!validation.valid) {
      return responseFor(false, command, envelope?.requestId, validation.code, validation.reason);
    }
    if (envelope.command !== command) {
      return responseFor(false, command, envelope.requestId, "COMMAND_MISMATCH",
        "Envelope command must exactly match the registered command");
    }

    const digest = commandDigest(envelope);
    const previous = byRequest.get(envelope.requestId);
    if (previous && replay.has(previous)) {
      if (previous === digest) return responseFor(
        true, command, envelope.requestId, "VALIDATED", null, true,
      );
      return responseFor(false, command, envelope.requestId, "REQUEST_CONFLICT",
        "Request identity was already used with different content");
    }
    if (byIdempotency.has(envelope.idempotencyKey)) {
      return responseFor(false, command, envelope.requestId, "IDEMPOTENCY_CONFLICT",
        "Idempotency key was already used for another command envelope");
    }
    if (byNonce.has(envelope.nonce)) {
      return responseFor(false, command, envelope.requestId, "NONCE_REUSED",
        "Nonce reuse is prohibited within the replay boundary");
    }

    evictOldest();
    replay.set(digest, Object.freeze({
      requestId: envelope.requestId,
      idempotencyKey: envelope.idempotencyKey,
      nonce: envelope.nonce,
    }));
    byRequest.set(envelope.requestId, digest);
    byIdempotency.set(envelope.idempotencyKey, digest);
    byNonce.set(envelope.nonce, digest);
    return responseFor(true, command, envelope.requestId, "VALIDATED");
  }

  return Object.freeze({
    enabled,
    replayLimit,
    replayedCount: () => replay.size,
    validate,
    inspect: (command) => Object.freeze({
      boundaryVersion: BOUNDARY_VERSION,
      command: command ?? null,
      enabled,
      mode: "validation-only",
      identityMode: "structural-only",
      identityVerified: false,
      mutation: false,
      activationAllowed: false,
      baselinePreserved: true,
    }),
  });
}

module.exports = {
  BOUNDARY_VERSION,
  COMMAND_NAMES,
  COMMAND_TARGETS,
  DEFAULT_REPLAY_LIMIT,
  MAXIMUM_REQUEST_LIFETIME_MS,
  commandDigest,
  createCommandBoundary,
  validateCommandEnvelope,
};
