import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeReaEvidence, validateEvidenceCoverage } from '../../dist/index.js';

console.log('Running @reforge/evidence normalizer test suite...');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureEvidencePath = path.resolve(__dirname, '../../../../fixtures/synthetic-evidence.json');

// Test 1: Normalize Real REA Output Bundle
assert.ok(fs.existsSync(fixtureEvidencePath), 'synthetic-evidence.json must exist');
const rawBundle = JSON.parse(fs.readFileSync(fixtureEvidencePath, 'utf8'));

const res = normalizeReaEvidence(rawBundle, 'art-test-001');

assert.ok(res.evidenceRecords.length > 0, 'Must produce evidence records');
assert.ok(res.findings.length > 0, 'Must produce findings');
assert.strictEqual(res.summary.totalFindings, res.findings.length);

console.log(`✓ Normalized ${res.evidenceRecords.length} evidence records and ${res.findings.length} findings`);

// Test 2: IPC Channels Detection
const expectedChannels = ['notes:list', 'app:ping'];
for (const ch of expectedChannels) {
  assert.ok(res.summary.ipcChannels.includes(ch), `Summary must include IPC channel ${ch}`);
  const finding = res.findings.find((f) => f.title.includes(ch));
  assert.ok(finding, `Must create finding for channel ${ch}`);
  assert.strictEqual(finding.epistemicStatus, 'observed');
  assert.strictEqual(finding.category, 'api');
  assert.ok(finding.evidenceIds.length > 0, 'Observed finding must link to evidenceId');
}
console.log('✓ Test 2: IPC channel findings detected and linked to evidence');

// Test 3: ContextBridge API Detection
assert.ok(res.summary.contextBridgeApis.includes('api'), 'Summary must include contextBridge api');
const bridgeFinding = res.findings.find((f) => f.title.includes('ContextBridge API: api'));
assert.ok(bridgeFinding, 'Must have finding for ContextBridge API');
assert.strictEqual(bridgeFinding.epistemicStatus, 'observed');
assert.ok(bridgeFinding.statement.includes('listNotes'), 'Must mention member listNotes');
assert.ok(bridgeFinding.statement.includes('ping'), 'Must mention member ping');
console.log('✓ Test 3: ContextBridge API members detected with observed evidence');

// Test 4: Epistemic Rigor & Coverage Validation
const coverage = validateEvidenceCoverage(res.findings, res.evidenceRecords);
assert.strictEqual(coverage.valid, true, 'All observed findings must have valid evidence references');
assert.strictEqual(coverage.unlinkedFindingIds.length, 0);
console.log('✓ Test 4: All observed findings verified to possess valid evidence provenance');

// Test 5: Unknown Findings for Static Limits
const unknownFinding = res.findings.find((f) => f.epistemicStatus === 'unknown');
assert.ok(unknownFinding, 'Must record unknown finding for dynamic reachability');
assert.strictEqual(unknownFinding.confidence, 0.0);
console.log('✓ Test 5: Epistemic boundary unknown findings verified');

// Test 6: Empty or Malformed Bundle Handling
const emptyRes = normalizeReaEvidence({}, 'art-empty');
assert.ok(emptyRes.warnings.length > 0, 'Must record warning for empty bundle');
assert.strictEqual(emptyRes.evidenceRecords.length, 0);
assert.strictEqual(emptyRes.findings.length, 1); // Only the unknown limitation finding
console.log('✓ Test 6: Malformed/empty bundle handled gracefully');

console.log('ALL @reforge/evidence TESTS PASSED SUCCESSFULLY (6/6).');
