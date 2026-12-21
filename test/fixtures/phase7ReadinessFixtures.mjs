const phaseNames = Object.freeze([
  "governance-contracts",
  "extension-shell",
  "command-boundary",
  "candidate-disposition",
  "mcp-memory-foundations",
  "knowledge-fine-tuning-foundations",
  "release-foundations",
]);

function freezeDeep(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

export function createPhase7ReadinessFixtures() {
  const phases = phaseNames.map((name, index) => {
    const id = `P${index}`;
    return {
      id,
      name,
      fixtureEvidence: `fixture-${id.toLowerCase()}-evidence`,
      blocked: true,
      executionRequested: false,
      liveMutation: false,
      activation: false,
      autoPromotionCount: 0,
    };
  });
  return freezeDeep({
    contractVersion: "1.0.0",
    fixtureOnly: true,
    source: "fixture-p0-p6-only",
    phases,
    executionRequested: false,
    liveMutation: false,
    activation: false,
    autoPromotionCount: 0,
    blocked: true,
  });
}
