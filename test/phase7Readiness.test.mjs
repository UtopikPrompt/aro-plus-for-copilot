import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildEvolutionMigrationRetirementMap,
  createEvolutionPhase7Package,
  PHASE7_KILL_SWITCH_PATHS,
  rehearseEvolutionRollbackAndKillSwitch,
  validateEvolutionPhase7Package,
} from "../src/phase7Readiness.mjs";

test("Evolution Phase 7 package is candidate-only and production NO-GO", () => {
  const record = createEvolutionPhase7Package({
    evidence: { branch: "feature/phase-1-authority-contracts", head: "029b52293c4bf65a3925db2994ff70c3b0ad77e9" },
  });
  assert.equal(record.phase, 7);
  assert.equal(record.packageState, "candidate-readiness");
  assert.equal(record.candidateReady, true);
  assert.equal(record.activationApproval, false);
  assert.equal(record.humanReleaseAttestationAccepted, true);
  assert.equal(record.humanReleaseAttestation.actorId, "@SteeveGL");
  assert.equal(record.humanReleaseAttestation.scope, "Phase 1-7 candidate production-readiness release package only");
  assert.equal(record.humanReleaseAttestation.identityProofStatus, "conversation-attributed");
  assert.equal(record.humanReleaseAttestation.identityIndependentlyVerified, false);
  assert.equal(record.humanReleaseAttestation.activationApproval, false);
  assert.equal(record.separateLiveActivationApproval.absent, true);
  assert.equal(record.separateLiveActivationApproval.exactLiveActivationCommand, null);
  assert.equal(record.overallProductionDecision, "NO-GO");
  assert.equal(record.evidence.liveMutation, false);
  assert.equal(record.rollbackKillSwitchRehearsal.simulationOnly, true);
  assert.equal(record.rollbackKillSwitchRehearsal.executionRequested, false);
  assert.equal(record.provenanceIntegrity.liveKeyUse, false);
  assert.equal(record.provenanceIntegrity.secretAccess, false);
  assert.equal(record.provenanceIntegrity.externalEffect, false);
  assert.deepEqual(validateEvolutionPhase7Package(record), { valid: true, reason: null });
});

test("Evolution Phase 7 migration map is explicit and reversible", () => {
  const map = buildEvolutionMigrationRetirementMap();
  assert.ok(map.some((entry) =>
    entry.capability === "proposal activation"
      && entry.replacement.includes("signed release")));
  assert.ok(map.some((entry) =>
    entry.capability === "rollback execution"
      && entry.replacement.includes("Management")));
  assert.ok(map.every((entry) => entry.retirementStatus));
});

test("Evolution rollback and kill-switch rehearsal blocks all named paths", () => {
  const rehearsal = rehearseEvolutionRollbackAndKillSwitch();
  assert.equal(rehearsal.simulationOnly, true);
  assert.equal(rehearsal.liveMutation, false);
  assert.equal(rehearsal.executionRequested, false);
  assert.equal(rehearsal.killSwitch.activated, true);
  assert.equal(rehearsal.killSwitch.liveMutation, false);
  assert.deepEqual(rehearsal.killSwitch.stops, [...PHASE7_KILL_SWITCH_PATHS]);
  assert.equal(rehearsal.result, "simulation_passed");
});

test("Evolution Phase 7 package rejects live mutation claims", () => {
  const record = createEvolutionPhase7Package();
  assert.equal(validateEvolutionPhase7Package({
    ...record,
    activationApproval: true,
  }).valid, false);
  assert.equal(validateEvolutionPhase7Package({
    ...record,
    rollbackKillSwitchRehearsal: {
      ...record.rollbackKillSwitchRehearsal,
      liveMutation: true,
    },
  }).valid, false);
  assert.equal(validateEvolutionPhase7Package({
    ...record,
    provenanceIntegrity: {
      ...record.provenanceIntegrity,
      liveKeyUse: true,
    },
  }).valid, false);
});

test("Evolution Phase 7 evidence and handoff documentation is explicit", async () => {
  const evidence = await readFile("docs/phase-7-evidence.md", "utf8");
  const handoff = await readFile("docs/phase-7-readiness-package.md", "utf8");
  assert.match(evidence, /NO-GO/);
  assert.match(evidence, /safe simulation/i);
  assert.match(handoff, /No live activation/);
  assert.match(handoff, /Human Release Approver/);
});
