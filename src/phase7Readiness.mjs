export const PHASE7_CONTRACT_VERSION = "1.0.0";

export const PHASE7_PHASE_IDS = Object.freeze([
  "P0",
  "P1",
  "P2",
  "P3",
  "P4",
  "P5",
  "P6",
]);

export const PHASE7_KILL_SWITCH_PATHS = Object.freeze([
  "proposal_activation",
  "canary_expansion",
  "fine_tuning_promotion",
  "mcp_activation",
  "cross_workspace_retrieval",
  "automatic_revalidation",
  "scheduled_revalidation",
  "rollback",
]);

const FIXTURE_PHASE_NAMES = Object.freeze([
  "governance-contracts",
  "extension-shell",
  "command-boundary",
  "candidate-disposition",
  "mcp-memory-foundations",
  "knowledge-fine-tuning-foundations",
  "release-foundations",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, clone(child)]));
  }
  return value;
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function hasExactFields(value, fields) {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === fields.length
    && fields.every((field) => Object.hasOwn(value, field));
}

function validateP0P6Fixture(fixture) {
  if (!hasExactFields(fixture, [
    "contractVersion",
    "fixtureOnly",
    "source",
    "phases",
    "executionRequested",
    "liveMutation",
    "activation",
    "autoPromotionCount",
    "blocked",
  ])) {
    return { valid: false, reason: "P0-P6 fixture shape is invalid." };
  }
  if (fixture.contractVersion !== PHASE7_CONTRACT_VERSION
      || fixture.fixtureOnly !== true
      || fixture.source !== "fixture-p0-p6-only"
      || fixture.executionRequested !== false
      || fixture.liveMutation !== false
      || fixture.activation !== false
      || fixture.autoPromotionCount !== 0
      || fixture.blocked !== true) {
    return { valid: false, reason: "P0-P6 fixture does not preserve the NO-GO boundary." };
  }
  if (!Array.isArray(fixture.phases) || fixture.phases.length !== PHASE7_PHASE_IDS.length) {
    return { valid: false, reason: "P0-P6 fixture must contain exactly P0 through P6." };
  }
  for (const [index, phase] of fixture.phases.entries()) {
    if (!hasExactFields(phase, [
      "id",
      "name",
      "fixtureEvidence",
      "blocked",
      "executionRequested",
      "liveMutation",
      "activation",
      "autoPromotionCount",
    ])
    || phase.id !== PHASE7_PHASE_IDS[index]
    || phase.name !== FIXTURE_PHASE_NAMES[index]
    || phase.fixtureEvidence !== `fixture-${PHASE7_PHASE_IDS[index].toLowerCase()}-evidence`
    || phase.blocked !== true
    || phase.executionRequested !== false
    || phase.liveMutation !== false
    || phase.activation !== false
    || phase.autoPromotionCount !== 0) {
      return { valid: false, reason: `P0-P6 fixture entry ${index} is invalid or unsafe.` };
    }
  }
  return { valid: true, reason: null };
}

export function createEvolutionPhase7Package(input = {}) {
  const fields = hasExactFields(input, ["fixture"]);
  if (!fields) throw new TypeError("Phase 7 create input must contain only fixture");
  const fixtureValidation = validateP0P6Fixture(input.fixture);
  if (!fixtureValidation.valid) throw new TypeError(fixtureValidation.reason);

  const packageBody = {
    contractVersion: PHASE7_CONTRACT_VERSION,
    phase: 7,
    rehearsalOnly: true,
    packageState: "blocked-no-go-fixture-rehearsal",
    overallProductionDecision: "NO-GO",
    blocked: true,
    candidateReady: false,
    productionReady: false,
    autoPromotionCount: 0,
    composedFrom: [...PHASE7_PHASE_IDS],
    fixture: clone(input.fixture),
    executionRequested: false,
    liveMutation: false,
    activation: false,
    rollbackKillSwitchRehearsal: {
      simulationOnly: true,
      blocked: true,
      stops: [...PHASE7_KILL_SWITCH_PATHS],
      executionRequested: false,
      liveMutation: false,
      activation: false,
      autoPromotionCount: 0,
      result: "blocked-no-go",
    },
    runtimeEffects: {
      sourceCalls: 0,
      keyAccesses: 0,
      networkCalls: 0,
      signerCalls: 0,
      packagesBuilt: 0,
      extensionCalls: 0,
      executionRequested: false,
      liveMutation: false,
      activation: false,
    },
  };
  const validation = validateEvolutionPhase7Package(packageBody);
  if (!validation.valid) throw new TypeError(validation.reason);
  return freezeDeep(packageBody);
}

export function validateEvolutionPhase7Package(record) {
  if (!hasExactFields(record, [
    "contractVersion",
    "phase",
    "rehearsalOnly",
    "packageState",
    "overallProductionDecision",
    "blocked",
    "candidateReady",
    "productionReady",
    "autoPromotionCount",
    "composedFrom",
    "fixture",
    "executionRequested",
    "liveMutation",
    "activation",
    "rollbackKillSwitchRehearsal",
    "runtimeEffects",
  ])) {
    return { valid: false, reason: "Evolution Phase 7 record shape is invalid." };
  }
  const fixtureValidation = validateP0P6Fixture(record.fixture);
  if (!fixtureValidation.valid) return fixtureValidation;
  const rehearsal = record.rollbackKillSwitchRehearsal;
  const effects = record.runtimeEffects;
  if (record.contractVersion !== PHASE7_CONTRACT_VERSION
      || record.phase !== 7
      || record.rehearsalOnly !== true
      || record.packageState !== "blocked-no-go-fixture-rehearsal"
      || record.overallProductionDecision !== "NO-GO"
      || record.blocked !== true
      || record.candidateReady !== false
      || record.productionReady !== false
      || record.autoPromotionCount !== 0
      || record.executionRequested !== false
      || record.liveMutation !== false
      || record.activation !== false
      || !Array.isArray(record.composedFrom)
      || record.composedFrom.length !== PHASE7_PHASE_IDS.length
      || !record.composedFrom.every((id, index) => id === PHASE7_PHASE_IDS[index])
      || !hasExactFields(rehearsal, [
        "simulationOnly",
        "blocked",
        "stops",
        "executionRequested",
        "liveMutation",
        "activation",
        "autoPromotionCount",
        "result",
      ])
      || rehearsal.simulationOnly !== true
      || rehearsal.blocked !== true
      || !Array.isArray(rehearsal.stops)
      || rehearsal.stops.length !== PHASE7_KILL_SWITCH_PATHS.length
      || !rehearsal.stops.every((path, index) => path === PHASE7_KILL_SWITCH_PATHS[index])
      || rehearsal.executionRequested !== false
      || rehearsal.liveMutation !== false
      || rehearsal.activation !== false
      || rehearsal.autoPromotionCount !== 0
      || rehearsal.result !== "blocked-no-go"
      || !hasExactFields(effects, [
        "sourceCalls",
        "keyAccesses",
        "networkCalls",
        "signerCalls",
        "packagesBuilt",
        "extensionCalls",
        "executionRequested",
        "liveMutation",
        "activation",
      ])
      || [
        effects.sourceCalls,
        effects.keyAccesses,
        effects.networkCalls,
        effects.signerCalls,
        effects.packagesBuilt,
        effects.extensionCalls,
      ].some((count) => count !== 0)
      || effects.executionRequested !== false
      || effects.liveMutation !== false
      || effects.activation !== false) {
    return { valid: false, reason: "Evolution Phase 7 record is not a controlled NO-GO rehearsal." };
  }
  return { valid: true, reason: null };
}
