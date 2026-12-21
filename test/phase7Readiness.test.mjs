import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createEvolutionPhase7Package,
  PHASE7_KILL_SWITCH_PATHS,
  PHASE7_PHASE_IDS,
  validateEvolutionPhase7Package,
} from "../src/phase7Readiness.mjs";
import { createPhase7ReadinessFixtures } from "./fixtures/phase7ReadinessFixtures.mjs";

function record() {
  return createEvolutionPhase7Package({
    fixture: createPhase7ReadinessFixtures(),
  });
}

test("Evolution Phase 7 composes only immutable P0-P6 fixtures", () => {
  const fixture = createPhase7ReadinessFixtures();
  const packageRecord = createEvolutionPhase7Package({ fixture });
  assert.deepEqual(packageRecord.composedFrom, [...PHASE7_PHASE_IDS]);
  assert.deepEqual(packageRecord.fixture.phases.map(({ id }) => id), [...PHASE7_PHASE_IDS]);
  assert.equal(packageRecord.fixture.fixtureOnly, true);
  assert.equal(packageRecord.fixture.source, "fixture-p0-p6-only");
  assert.notEqual(packageRecord.fixture, fixture);
  assert.ok(Object.isFrozen(packageRecord));
  assert.ok(Object.isFrozen(packageRecord.fixture.phases));
  assert.throws(() => createEvolutionPhase7Package(), /only fixture/);
});

test("Evolution Phase 7 rehearsal is blocked and production NO-GO", () => {
  const packageRecord = record();
  assert.equal(packageRecord.phase, 7);
  assert.equal(packageRecord.rehearsalOnly, true);
  assert.equal(packageRecord.packageState, "blocked-no-go-fixture-rehearsal");
  assert.equal(packageRecord.overallProductionDecision, "NO-GO");
  assert.equal(packageRecord.blocked, true);
  assert.equal(packageRecord.candidateReady, false);
  assert.equal(packageRecord.productionReady, false);
  assert.deepEqual(
    packageRecord.rollbackKillSwitchRehearsal.stops,
    [...PHASE7_KILL_SWITCH_PATHS],
  );
  assert.equal(packageRecord.rollbackKillSwitchRehearsal.blocked, true);
  assert.equal(packageRecord.rollbackKillSwitchRehearsal.result, "blocked-no-go");
  assert.deepEqual(validateEvolutionPhase7Package(packageRecord), {
    valid: true,
    reason: null,
  });
});

test("Evolution Phase 7 has zero promotion and zero real effects", () => {
  const packageRecord = record();
  assert.equal(packageRecord.autoPromotionCount, 0);
  for (const phase of packageRecord.fixture.phases) {
    assert.equal(phase.autoPromotionCount, 0);
    assert.equal(phase.blocked, true);
    assert.equal(phase.executionRequested, false);
    assert.equal(phase.liveMutation, false);
    assert.equal(phase.activation, false);
  }
  assert.deepEqual(packageRecord.runtimeEffects, {
    sourceCalls: 0,
    keyAccesses: 0,
    networkCalls: 0,
    signerCalls: 0,
    packagesBuilt: 0,
    extensionCalls: 0,
    executionRequested: false,
    liveMutation: false,
    activation: false,
  });
});

test("Evolution Phase 7 rejects unsafe fixture or record claims", () => {
  const fixture = createPhase7ReadinessFixtures();
  assert.throws(() => createEvolutionPhase7Package({
    fixture: {
      ...fixture,
      autoPromotionCount: 1,
    },
  }), /NO-GO boundary/);
  const packageRecord = record();
  assert.equal(validateEvolutionPhase7Package({
    ...packageRecord,
    activation: true,
  }).valid, false);
  assert.equal(validateEvolutionPhase7Package({
    ...packageRecord,
    runtimeEffects: {
      ...packageRecord.runtimeEffects,
      signerCalls: 1,
    },
  }).valid, false);
  assert.equal(validateEvolutionPhase7Package({
    ...packageRecord,
    rollbackKillSwitchRehearsal: {
      ...packageRecord.rollbackKillSwitchRehearsal,
      liveMutation: true,
    },
  }).valid, false);
});

test("Evolution Phase 7 is documented without runtime wiring", async () => {
  const source = await readFile("src/phase7Readiness.mjs", "utf8");
  const evidence = await readFile("docs/phase-7-evidence.md", "utf8");
  const handoff = await readFile("docs/phase-7-readiness-package.md", "utf8");
  assert.doesNotMatch(source, /^\s*import\s|fetch\s*\(|child_process|node:crypto|vscode/);
  assert.match(evidence, /P0-P6/);
  assert.match(evidence, /NO-GO/);
  assert.match(evidence, /fixture/i);
  assert.match(handoff, /zero auto-promotion/);
  assert.match(handoff, /No real import or call/);
});
