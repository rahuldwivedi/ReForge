import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const fixtureDir = resolve(rootDir, 'fixtures/synthetic-electron-app');
const evidenceOutputFile = resolve(rootDir, 'fixtures/synthetic-evidence.json');

console.log('Running real REA analysis against synthetic fixture...');
console.log(`Target: ${fixtureDir}`);

if (existsSync(evidenceOutputFile)) {
  rmSync(evidenceOutputFile);
}

const nodePath = process.execPath;
const reaBin = '/home/rails/.nvm/versions/node/v22.22.2/bin/rea';

const res = spawnSync(nodePath, [
  reaBin,
  'analyze-javascript-application',
  fixtureDir,
  '--detail', 'summary',
  '--evidence_output', evidenceOutputFile,
  '--format', 'json'
], {
  env: {
    ...process.env,
    PATH: `${dirname(nodePath)}:${process.env.PATH}`
  },
  encoding: 'utf-8',
  maxBuffer: 20 * 1024 * 1024
});

if (res.status !== 0) {
  console.error('REA execution failed with status:', res.status);
  console.error(res.stderr);
  process.exit(1);
}

console.log('REA process exited with code 0.');

if (!existsSync(evidenceOutputFile)) {
  console.error(`Expected evidence output file not found: ${evidenceOutputFile}`);
  process.exit(1);
}

const rawBundle = JSON.parse(readFileSync(evidenceOutputFile, 'utf-8'));
const records = rawBundle.records || [];
if (records.length === 0) {
  console.error('No records in evidence bundle!');
  process.exit(1);
}

const record = records[0];
const graph = record.normalized_result?.graph;
if (!graph) {
  console.error('No normalized_result graph in evidence record!');
  process.exit(1);
}

const nodes = graph.nodes || [];
const ipcChannels = nodes
  .filter((n) => n.kind === 'ipc-channel')
  .map((n) => n.observations?.[0]?.label);

const contextBridge = nodes
  .filter((n) => n.kind === 'context-bridge-api')
  .map((n) => ({
    label: n.observations?.[0]?.label,
    members: n.observations?.[0]?.properties?.members
  }));

console.log('Detected IPC Channels:', ipcChannels);
console.log('Detected ContextBridge APIs:', contextBridge);

const expectedChannels = ['notes:list', 'app:ping'];
for (const ch of expectedChannels) {
  if (!ipcChannels.includes(ch)) {
    console.error(`Verification failure: Missing expected channel ${ch}`);
    process.exit(1);
  }
}

if (contextBridge.length === 0 || !contextBridge[0].members.includes('ping') || !contextBridge[0].members.includes('listNotes')) {
  console.error('Verification failure: ContextBridge API members missing');
  process.exit(1);
}

console.log('T-001 Verification SUCCESS: Real REA investigation recovered all expected facts from fixture.');
