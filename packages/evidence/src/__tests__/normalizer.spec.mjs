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

// Test 7: Polyglot Source Evidence Normalization (Python CLI & Media Pipeline)
const polyglotBundle = {
  records: [
    {
      format: 'rea-application-graph',
      version: '6.9.0',
      analysis_profile: 'source-static-analysis',
      authority: 'reforge-source-analyzer',
      normalized_result: {
        graph: {
          nodes: [
            {
              id: 'manifest_dependency:requirements.txt:1:moviepy',
              kind: 'manifest_dependency',
              observations: [
                {
                  label: 'Dependency: moviepy',
                  properties: { name: 'moviepy', version: '1.0.3', manifest: 'requirements.txt', ecosystem: 'python' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'requirements.txt', start: { line: 1 } } },
                    artifact: { sha256: 'a'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'manifest_dependency:requirements.txt:2:openai',
              kind: 'manifest_dependency',
              observations: [
                {
                  label: 'Dependency: openai',
                  properties: { name: 'openai', version: '>=1.0.0', manifest: 'requirements.txt', ecosystem: 'python' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'requirements.txt', start: { line: 2 } } },
                    artifact: { sha256: 'b'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'cli_command:cli.py:10:generate',
              kind: 'cli_command',
              observations: [
                {
                  label: 'CLI Command: generate',
                  properties: { command: 'generate', framework: 'click', help: 'Generate video from prompt' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'cli.py', start: { line: 10 } } },
                    artifact: { sha256: 'c'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'cli_option:cli.py:15:aspect-ratio',
              kind: 'cli_option',
              observations: [
                {
                  label: 'CLI Option: --aspect-ratio',
                  properties: { flag: '--aspect-ratio', help: 'Video aspect ratio (16:9, 9:16)', framework: 'click' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'cli.py', start: { line: 15 } } },
                    artifact: { sha256: 'd'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'pipeline_stage:pipeline.py:25:render_video_pipeline',
              kind: 'pipeline_stage',
              observations: [
                {
                  label: 'Pipeline Stage: render_video_pipeline',
                  properties: { stage: 'render_video_pipeline', name: 'render_video_pipeline', type: 'media_pipeline_stage' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'pipeline.py', start: { line: 25 } } },
                    artifact: { sha256: 'e'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'external_integration:service.py:40:OpenAI API',
              kind: 'external_integration',
              observations: [
                {
                  label: 'Integration: OpenAI API',
                  properties: { service: 'OpenAI API', sdk: 'openai', description: 'OpenAI LLM & text generation' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'service.py', start: { line: 40 } } },
                    artifact: { sha256: 'f'.repeat(64) }
                  }
                }
              ]
            },
            {
              id: 'config_env_var:config.py:5:OPENAI_API_KEY',
              kind: 'config_env_var',
              observations: [
                {
                  label: 'Config: OPENAI_API_KEY',
                  properties: { varName: 'OPENAI_API_KEY', description: 'Runtime configuration parameter' },
                  evidence: {
                    state: 'observed',
                    location: { value: { source: 'config.py', start: { line: 5 } } },
                    artifact: { sha256: '1'.repeat(64) }
                  }
                }
              ]
            }
          ]
        }
      }
    }
  ]
};

const polyRes = normalizeReaEvidence(polyglotBundle, 'art-polyglot-001');

// Verify CLI Commands ingested as api / workflow findings
const cmdApi = polyRes.findings.find(f => f.category === 'api' && f.title.includes('CLI Command: generate'));
assert.ok(cmdApi, 'Must create api finding for CLI Command: generate');
assert.strictEqual(cmdApi.epistemicStatus, 'observed');
assert.ok(cmdApi.evidenceIds.length > 0, 'CLI command must link evidence');

const cmdWorkflow = polyRes.findings.find(f => f.category === 'workflow' && f.title.includes('Workflow: generate'));
assert.ok(cmdWorkflow, 'Must create workflow finding for CLI Command: generate');

// Verify CLI Option ingested as api finding
const optApi = polyRes.findings.find(f => f.category === 'api' && f.title.includes('CLI Option: --aspect-ratio'));
assert.ok(optApi, 'Must create api finding for CLI Option');
assert.strictEqual(optApi.epistemicStatus, 'observed');

// Verify Pipeline Stage ingested as feature / workflow findings
const stageFeature = polyRes.findings.find(f => f.category === 'feature' && f.title.includes('Pipeline Stage: render_video_pipeline'));
assert.ok(stageFeature, 'Must create feature finding for pipeline stage');

const stageWorkflow = polyRes.findings.find(f => f.category === 'workflow' && f.title.includes('Pipeline Workflow: render_video_pipeline'));
assert.ok(stageWorkflow, 'Must create workflow finding for pipeline stage');

// Verify Manifest Dependencies and External API integrations as security findings
const depSec = polyRes.findings.find(f => f.category === 'security' && f.title.includes('Dependency Manifest: moviepy'));
assert.ok(depSec, 'Must create security finding for dependency manifest');

const apiSec = polyRes.findings.find(f => f.category === 'security' && f.title.includes('External Integration: OpenAI API'));
assert.ok(apiSec, 'Must create security finding for external integration');

// Verify every observed finding links to cryptographic EvidenceRecord digest
const polyCoverage = validateEvidenceCoverage(polyRes.findings, polyRes.evidenceRecords);
assert.strictEqual(polyCoverage.valid, true, 'All observed polyglot findings must have valid evidence references');
assert.strictEqual(polyCoverage.unlinkedFindingIds.length, 0);

for (const ev of polyRes.evidenceRecords) {
  assert.ok(/^[a-f0-9]{64}$/.test(ev.digest), `Evidence ${ev.evidenceId} must have valid 64-char SHA256 digest`);
}
console.log('✓ Test 7: Polyglot source evidence normalization verified (CLI commands, options, pipelines, dependencies, integrations)');

// Test 8: Disjoint IDs across different sourceArtifactIds and idNamespaces (DATA-01)
const runA = normalizeReaEvidence(rawBundle, 'art-A', undefined, 'primary');
const runB = normalizeReaEvidence(rawBundle, 'art-B', undefined, 'primary');
const runACompanion = normalizeReaEvidence(rawBundle, 'art-A', undefined, 'companion');
const idsA = new Set(runA.findings.map(f => f.findingId));
const idsB = new Set(runB.findings.map(f => f.findingId));
const idsAComp = new Set(runACompanion.findings.map(f => f.findingId));
assert.ok([...idsA].every(id => !idsB.has(id)), 'Different artifacts must produce disjoint finding IDs');
assert.ok([...idsA].every(id => !idsAComp.has(id)), 'Companion pass must produce disjoint finding IDs');
const evIdsA = new Set(runA.evidenceRecords.map(e => e.evidenceId));
const evIdsB = new Set(runB.evidenceRecords.map(e => e.evidenceId));
assert.ok([...evIdsA].every(id => !evIdsB.has(id)), 'Different artifacts must produce disjoint evidence IDs');
console.log('✓ Test 8: Artifact- and pass-namespaced IDs prevent cross-artifact collisions');

console.log('ALL @reforge/evidence TESTS PASSED SUCCESSFULLY (8/8).');
