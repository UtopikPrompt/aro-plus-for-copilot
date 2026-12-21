import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const commands = manifest.contributes?.commands ?? [];

assert.equal(manifest.version, "0.1.0");
assert.equal(manifest.main, "./src/extension.js");
assert.equal(manifest.scripts.test, "node --test test/*.test.mjs");
assert.equal(commands.length, 7);
assert.deepEqual(commands.map(({ command }) => command), [
  "aro-evolution.showStatus",
  "aro-evolution.inspectProposals",
  "aro-evolution.runHealthCheck",
  "aro-evolution.validateCommandBoundary",
  "aro-evolution.validateCompatibility",
  "aro-evolution.inspectProposalReadiness",
  "aro-evolution.inspectFailureDisposition",
]);
assert.deepEqual(manifest.activationEvents, [
  "onStartupFinished",
  ...commands.map(({ command }) => `onCommand:${command}`),
]);
assert.ok(!manifest.dependencies || Object.keys(manifest.dependencies).length === 0);

const extension = await readFile("src/extension.js", "utf8");
assert.doesNotMatch(extension, /\bchild_process\b|require\(["'][^"']*Management|fetch\(|https?:\/\/|memento\b/);
assert.match(extension, /registerCommand/);
assert.match(extension, /createCommandBoundary/);
assert.match(extension, /return providerApi/);
assert.doesNotMatch(extension, /registerWebview|memento|workspaceState|globalState/);

const provider = await readFile("src/providerApi.js", "utf8");
assert.match(provider, /PROVIDER_API_VERSION = "1\.0\.0"/);
assert.match(provider, /"NO_DATA"/);
assert.match(provider, /"READY"/);
assert.match(provider, /supportedMajorVersions: PROVIDER_SUPPORTED_MAJOR_VERSIONS/);
assert.match(provider, /persistence: "none"/);

const boundary = await readFile("src/commandBoundary.js", "utf8");
assert.doesNotMatch(boundary, /\bfetch\s*\(|\bchild_process\b|memento|https?:\/\//);
assert.match(boundary, /structural-only/);
assert.match(boundary, /INDEPENDENT_IDENTITY_REQUIRED/);
assert.doesNotMatch(boundary, /\bprivateKey\b|\bsecret\b|\bMFA\b|\bsession\b/);

const ignore = await readFile(".vscodeignore", "utf8");
assert.match(ignore, /^src\/\*\.mjs$/m);
assert.match(ignore, /^test\/\*\*$/m);
assert.match(ignore, /^docs\/\*\*$/m);
assert.match(ignore, /^scripts\/\*\*$/m);
assert.match(ignore, /^node_modules\/\*\*$/m);

console.log("Provider API and validation-only extension shell validation passed.");
