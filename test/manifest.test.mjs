import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);
const manifest = JSON.parse(await readFile("package.json", "utf8"));
const vscodeIgnore = await readFile(".vscodeignore", "utf8");

test("package manifest exposes a CommonJS 0.1.0 extension shell", () => {
  assert.equal(manifest.name, "aro-evolution-for-copilot");
  assert.equal(manifest.version, "0.1.0");
  assert.equal(manifest.repository.url, "https://github.com/UtopikPrompt/aro-evolution-for-copilot.git");
  assert.equal(manifest.main, "./src/extension.js");
  assert.equal(manifest.type, undefined);
  assert.equal(manifest.scripts.test, "node --test test/*.test.mjs");
});

test("manifest contributes exactly three P1 and four P2 read-only commands", () => {
  assert.deepEqual(manifest.contributes.commands.map(({ command }) => command), [
    "aro-evolution.showStatus",
    "aro-evolution.inspectProposals",
    "aro-evolution.runHealthCheck",
    "aro-evolution.validateCommandBoundary",
    "aro-evolution.validateCompatibility",
    "aro-evolution.inspectProposalReadiness",
    "aro-evolution.inspectFailureDisposition",
  ]);
  assert.ok(manifest.contributes.commands.every(({ title }) => /Show|Inspect|Run|Validate/.test(title)));
  assert.deepEqual(
    manifest.activationEvents,
    [
      "onStartupFinished",
      ...manifest.contributes.commands.map(({ command }) => `onCommand:${command}`),
    ],
  );
  assert.ok(manifest.activationEvents.includes("onStartupFinished"));
  assert.equal(manifest.extensionDependencies, undefined);
});

test("vscodeignore excludes P0, tests, docs, scripts, and dependencies", () => {
  for (const pattern of [
    "src/*.mjs", "test/**", "docs/**", "scripts/**", "node_modules/**", "**/*.vsix",
  ]) {
    assert.ok(vscodeIgnore.split(/\r?\n/).includes(pattern), `Missing ${pattern}`);
  }
});

test("lint validates the read-only P1 shell", async () => {
  const { stdout } = await execFileAsync(process.execPath, ["scripts/validate.mjs"]);
  assert.match(stdout, /validation passed/);
});

test("P1 shell source excludes operational integration capabilities", async () => {
  const source = await Promise.all([
    "src/extension.js",
    "src/shellState.js",
    "src/shellAudit.js",
    "src/commandBoundary.js",
    "src/providerApi.js",
  ].map((file) => readFile(file, "utf8")));
  const combined = source.join("\n");
  for (const forbidden of [
    /child_process/, /\bfetch\s*\(/, /\bmemento\b/, /https?:\/\//,
    /@aro-management|AroManagement/, /registerWebview/, /\bsetInterval\b/,
    /\bworkspaceState\b/, /\bglobalState\b/,
  ]) {
    assert.doesNotMatch(combined, forbidden);
  }
  assert.doesNotMatch(combined, /\brequire\(["'].*Management/);
});
