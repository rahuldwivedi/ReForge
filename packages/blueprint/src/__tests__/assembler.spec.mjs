import assert from 'node:assert';
import { assembleBlueprint } from '../../dist/index.js';

console.log('Running @reforge/blueprint assembler test suite...');

// Create test findings similar to what the evidence normalizer produces
const testFindings = [
  {
    findingId: 'F-0001',
    category: 'api',
    title: 'IPC Channel: notes:list',
    statement: 'Electron IPC channel "notes:list" observed in main.js (mode: handle, side: main).',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-0002',
    category: 'api',
    title: 'IPC Channel: app:ping',
    statement: 'Electron IPC channel "app:ping" observed in main.js (mode: handle, side: main).',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
    evidenceIds: ['EV-0002'],
    limitations: []
  },
  {
    findingId: 'F-0003',
    category: 'api',
    title: 'ContextBridge API: api',
    statement: 'ContextBridge exposed API "api" in preload.js exposing member functions: ping, listNotes.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed contextBridge.exposeInMainWorld in preload script',
    evidenceIds: ['EV-0003'],
    limitations: []
  },
  {
    findingId: 'F-0004',
    category: 'feature',
    title: 'Entrypoint: electron-main (main.js)',
    statement: 'Identified electron-main process entrypoint mapped to "main.js".',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed direct component declaration',
    evidenceIds: ['EV-0004'],
    limitations: []
  },
  {
    findingId: 'F-0005',
    category: 'feature',
    title: 'Package Manifest: synthetic-electron-app',
    statement: 'Application package declaration: name="synthetic-electron-app", version="1.0.0", main="main.js".',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed declared package.json manifest bytes',
    evidenceIds: ['EV-0005'],
    limitations: []
  },
  {
    findingId: 'F-0006',
    category: 'security',
    title: 'Runtime Reachability & Dynamic Behaviors',
    statement: 'Static analysis proves syntax declarations and IPC registrations but cannot verify dynamic runtime execution, runtime config flags, or private server endpoints.',
    epistemicStatus: 'unknown',
    confidence: 0.0,
    confidenceBasis: 'Epistemic boundary of static AST reconstruction without dynamic sandbox execution',
    evidenceIds: [],
    limitations: [
      'Untrusted binaries are never executed dynamically on the host.',
      'Dynamic reachability requires future verified microVM sandboxing.'
    ]
  }
];

const testEvidence = [
  {
    evidenceId: 'EV-0001',
    sourceArtifactId: 'art-test-001',
    sourceLocator: { filePath: 'main.js', symbol: 'notes:list', startOffset: 26, endOffset: 32 },
    observationType: 'ipc_channel',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
    dataSnippet: 'ipcMain.handle("notes:list", async () => { ... })',
    limitations: []
  },
  {
    evidenceId: 'EV-0002',
    sourceArtifactId: 'art-test-001',
    sourceLocator: { filePath: 'main.js', symbol: 'app:ping', startOffset: 22, endOffset: 24 },
    observationType: 'ipc_channel',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
    dataSnippet: 'ipcMain.handle("app:ping", async (event, message) => { ... })',
    limitations: []
  },
  {
    evidenceId: 'EV-0003',
    sourceArtifactId: 'art-test-001',
    sourceLocator: { filePath: 'preload.js', symbol: 'api', startOffset: 4, endOffset: 6 },
    observationType: 'ast_export',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    dataSnippet: 'contextBridge.exposeInMainWorld("api", { ping: ..., listNotes: ... })',
    limitations: []
  },
  {
    evidenceId: 'EV-0004',
    sourceArtifactId: 'art-test-001',
    sourceLocator: { filePath: 'main.js', symbol: 'main.js', startOffset: 7, endOffset: 19 },
    observationType: 'ast_export',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'd4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5',
    dataSnippet: 'function createWindow() { ... }',
    limitations: []
  },
  {
    evidenceId: 'EV-0005',
    sourceArtifactId: 'art-test-001',
    sourceLocator: { filePath: 'package.json', symbol: 'synthetic-electron-app', startOffset: 1, endOffset: 11 },
    observationType: 'config_manifest',
    tool: 'REA',
    toolVersion: '6.9.0',
    digest: 'e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6',
    dataSnippet: '{"name": "synthetic-electron-app", "version": "1.0.0", "main": "main.js"}',
    limitations: []
  }
];

// Test 1: Basic assembly with all findings reviewed
const input1 = {
  projectId: 'proj-test-001',
  projectName: 'Notes App Modernization',
  projectDescription: 'Modernize the synthetic Electron notes app',
  targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'javascript-electron',
    sha256: '1fd15e58084966fa32695d61cb63754b1267d93ec35d1004e976c2b2193d0738',
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  findings: testFindings,
  evidence: testEvidence,
  reviewedFindingIds: ['F-0001', 'F-0002', 'F-0003', 'F-0004', 'F-0005'], // Exclude unknown
  userCorrections: new Map(),
  generationOptions: { deterministic: true, generatorVersion: '1.0.0' }
};

const result1 = assembleBlueprint(input1);
assert.strictEqual(result1.blueprint.schemaVersion, '1.0.0');
assert.ok(result1.blueprint.blueprintId.startsWith('BP-'));
assert.strictEqual(result1.blueprint.project.name, 'Notes App Modernization');
assert.ok(result1.blueprint.findings.length >= 5);
assert.ok(result1.blueprint.evidence.length === 5);
assert.ok(result1.blueprint.features.length >= 5);
assert.ok(result1.blueprint.requirements.length >= 5);
assert.ok(result1.blueprint.screenSpecs.length > 0);
assert.ok(result1.blueprint.userWorkflows.length >= 0);
assert.ok(result1.blueprint.architecture.length >= 3);
assert.ok(result1.blueprint.databaseDesign.length >= 1);
assert.ok(result1.blueprint.apiContracts.length > 0);
assert.ok(result1.blueprint.businessRules.length >= 0);
assert.ok(result1.blueprint.phases.length === 6);
assert.ok(result1.blueprint.tasks.length > 0);
assert.ok(result1.blueprint.testSpecifications.length > 0);
assert.ok(result1.blueprint.decisions.length === 3);
assert.ok(result1.blueprint.blockers.length >= 0);
assert.ok(result1.blueprint.unknowns.length >= 3);
assert.ok(result1.blueprint.gaps.length >= 3);
assert.ok(result1.blueprint.quality.status === 'pass' || result1.blueprint.quality.status === 'pass_with_warnings');
assert.ok(result1.blueprint.generation !== undefined);
assert.ok(result1.fingerprint.length === 64);
console.log('✓ Test 1: Basic blueprint assembly passed');
console.log(`  - Features: ${result1.blueprint.features.length}`);
console.log(`  - Requirements: ${result1.blueprint.requirements.length}`);
console.log(`  - Tasks: ${result1.blueprint.tasks.length}`);
console.log(`  - Phases: ${result1.blueprint.phases.length}`);
console.log(`  - Quality: ${result1.blueprint.quality.status}`);

// Test 2: Assembly with no reviewed findings (should warn)
const input2 = {
  ...input1,
  reviewedFindingIds: [] // No findings reviewed
};
const result2 = assembleBlueprint(input2);
assert.ok(result2.warnings.some(w => w.includes('No reviewed findings accepted')));
assert.strictEqual(result2.blueprint.quality.status, 'pass_with_warnings');
console.log('✓ Test 2: Assembly with no reviewed findings produces warning');

// Test 3: Deterministic output for identical inputs
const result3 = assembleBlueprint(input1);
assert.strictEqual(result1.fingerprint, result3.fingerprint, 'Fingerprint must be deterministic');
assert.strictEqual(result1.blueprint.blueprintId, result3.blueprint.blueprintId, 'Blueprint ID should be deterministic');
console.log('✓ Test 3: Deterministic output for identical inputs');

// Test 4: Rejected findings excluded
const input4 = {
  ...input1,
  reviewedFindingIds: ['F-0001', 'F-0002'] // Only accept first two
};
const result4 = assembleBlueprint(input4);
assert.ok(result4.warnings.some(w => w.includes('findings not reviewed')));
assert.strictEqual(result4.blueprint.findings.length, 2);
console.log('✓ Test 4: Rejected/unreviewed findings excluded from blueprint');

// Test 5: Evidence references preserved
const blueprint = result1.blueprint;
for (const finding of blueprint.findings) {
  if (finding.epistemicStatus === 'observed') {
    for (const evId of finding.evidenceIds) {
      const evidence = blueprint.evidence.find(e => e.evidenceId === evId);
      assert.ok(evidence, `Evidence ${evId} referenced by finding ${finding.findingId} must exist in blueprint`);
    }
  }
}
console.log('✓ Test 5: All observed findings have valid evidence references in blueprint');

// Test 6: Task dependencies are acyclic
const taskMap = new Map();
for (const task of blueprint.tasks) {
  taskMap.set(task.taskId, task.dependsOn);
}

const visited = new Set();
const recursionStack = new Set();
function hasCycle(taskId) {
  visited.add(taskId);
  recursionStack.add(taskId);
  const deps = taskMap.get(taskId) || [];
  for (const dep of deps) {
    if (!visited.has(dep)) {
      if (hasCycle(dep)) return true;
    } else if (recursionStack.has(dep)) {
      return true;
    }
  }
  recursionStack.delete(taskId);
  return false;
}

for (const taskId of taskMap.keys()) {
  if (!visited.has(taskId)) {
    assert.strictEqual(hasCycle(taskId), false, `Cycle detected involving task ${taskId}`);
  }
}
console.log('✓ Test 6: Task dependencies are acyclic');

// Test 7: Task requirement references resolve
const reqIds = new Set(blueprint.requirements.map(r => r.requirementId));
for (const task of blueprint.tasks) {
  for (const reqId of task.requirementIds) {
    assert.ok(reqIds.has(reqId), `Task ${task.taskId} references unknown requirement ${reqId}`);
  }
}
console.log('✓ Test 7: All task requirement references resolve');

// Test 8: Task phase references resolve
const phaseIds = new Set(blueprint.phases.map(p => p.id));
for (const task of blueprint.tasks) {
  assert.ok(phaseIds.has(task.phaseId), `Task ${task.taskId} references unknown phase ${task.phaseId}`);
}
console.log('✓ Test 8: All task phase references resolve');

// Test 9: Blueprint passes schema validation
import { BlueprintSchema } from '@reforge/contracts';
const validation = BlueprintSchema.safeParse(blueprint);
if (!validation.success) {
  console.log('Validation errors:', JSON.stringify(validation.error.issues, null, 2));
}
assert.strictEqual(validation.success, true, 'Generated blueprint must pass schema validation');
console.log('✓ Test 9: Generated blueprint passes schema validation');

// Test 10: Generation metadata includes fingerprint
assert.ok(result1.blueprint.generation.inputFingerprint === result1.fingerprint);
assert.ok(result1.blueprint.generation.deterministic === true);
assert.ok(result1.blueprint.generation.reaVersion === '6.9.0');
console.log('✓ Test 10: Generation metadata complete and accurate');

// Test 11: Android OS components filtered from database schema derivation
const androidFindings = [
  {
    findingId: 'F-AND-01',
    category: 'feature',
    title: 'Service: com.uptodown.core.service.SplitApksEventsService',
    statement: 'Android background service observed.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-AND-02',
    category: 'feature',
    title: 'Activity: com.uptodown.activities.MainActivity',
    statement: 'Android activity component observed.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0002'],
    limitations: []
  }
];

const androidInput = {
  projectId: 'PRJ-AND-01',
  projectName: 'Mobile App',
  projectDescription: 'Native mobile test app',
  targetStack: {
    frontend: 'Android',
    backend: 'Android',
    database: 'Room SQLite'
  },
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'android_apk',
    sha256: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  findings: androidFindings,
  evidence: testEvidence.slice(0, 2),
  reviewedFindingIds: ['F-AND-01', 'F-AND-02'],
  userCorrections: new Map(),
  generationOptions: { deterministic: true }
};

const androidResult = assembleBlueprint(androidInput);

const entityNames = androidResult.blueprint.databaseDesign.map(e => e.name);
assert.ok(entityNames.includes('AppPreferences'), 'Should contain AppPreferences');
assert.ok(entityNames.includes('PackageRecord'), 'Should synthesize clean domain entity PackageRecord');
assert.ok(entityNames.includes('AuditLog'), 'Should synthesize clean domain entity AuditLog');
assert.ok(entityNames.includes('DownloadTask'), 'Should synthesize clean domain entity DownloadTask');
assert.ok(entityNames.includes('LocalCacheItem'), 'Should fall back to LocalCacheItem when only OS components are present');
for (const name of entityNames) {
  assert.ok(!name.includes('SplitApks'), `Entity name ${name} must not contain OS component SplitApks`);
  assert.ok(!name.includes('Service'), `Entity name ${name} must not contain OS component Service`);
  assert.ok(!name.toLowerCase().includes('classl'), `Entity name ${name} must not contain bytecode ClassL`);
  assert.ok(!name.toLowerCase().includes('dex'), `Entity name ${name} must not contain bytecode dex`);
}

const apiPaths = androidResult.blueprint.apiContracts.map(c => c.path);
assert.ok(apiPaths.includes('/api/v1/packages'), 'Should have /api/v1/packages route');
assert.ok(apiPaths.includes('/api/v1/tasks'), 'Should have /api/v1/tasks route');
assert.ok(apiPaths.includes('/api/v1/preferences'), 'Should have /api/v1/preferences route');
for (const p of apiPaths) {
  assert.ok(!p.includes('class'), `Path ${p} must not contain bytecode symbols`);
  assert.ok(!p.includes('dex'), `Path ${p} must not contain bytecode symbols`);
}
console.log('✓ Test 11: Android OS components filtered from database schema and clean REST contracts derived');

// ==========================================
// Test 12: Raw OS permissions consolidation & task cleanup
// ==========================================
const permFindings = [
  {
    findingId: 'F-PERM-01',
    category: 'security',
    title: 'Permission: android.permission.REQUEST_DELETE_PACKAGES',
    statement: 'Application requests permission to delete packages.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-PERM-02',
    category: 'security',
    title: 'Permission: android.permission.QUERY_ALL_PACKAGES',
    statement: 'Application requests permission to query installed packages.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0002'],
    limitations: []
  },
  {
    findingId: 'F-FEAT-01',
    category: 'feature',
    title: 'Package Manager Core Activity',
    statement: 'User manages and views application packages.',
    epistemicStatus: 'observed',
    confidence: 0.95,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-0001'],
    limitations: []
  }
];

const permInput = {
  projectId: 'PRJ-PERM-01',
  projectName: 'Package Manager',
  projectDescription: 'Package manager application',
  targetStack: {
    frontend: 'React',
    backend: 'Node.js',
    database: 'PostgreSQL'
  },
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'android_apk',
    sha256: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  findings: permFindings,
  evidence: testEvidence.slice(0, 2),
  reviewedFindingIds: ['F-PERM-01', 'F-PERM-02', 'F-FEAT-01'],
  userCorrections: new Map(),
  generationOptions: { deterministic: true }
};

const permResult = assembleBlueprint(permInput);

// Verify that individual raw permissions are NOT separate features
const rawPermFeatures = permResult.blueprint.features.filter(f =>
  f.title.includes('android.permission.') || f.title.startsWith('Permission:')
);
assert.strictEqual(rawPermFeatures.length, 0, 'Must not emit individual 1:1 features for raw OS permissions');

// Verify consolidated capability feature exists
const consolidatedFeature = permResult.blueprint.features.find(f =>
  f.title === 'Runtime Permissions & Device Security Integration'
);
assert.ok(consolidatedFeature, 'Must emit consolidated "Runtime Permissions & Device Security Integration" feature');
assert.strictEqual(consolidatedFeature.category, 'security');
assert.strictEqual(consolidatedFeature.priority, 'P1');
assert.deepStrictEqual(consolidatedFeature.sourceFindingIds, ['F-PERM-01', 'F-PERM-02']);
assert.strictEqual(consolidatedFeature.agentSpec.componentPath, 'src/security/PermissionManager.ts');

// Verify that task breakdown does NOT contain raw permission tasks
const rawPermTasks = permResult.blueprint.tasks.filter(t =>
  t.title.includes('android.permission.') || t.title.startsWith('Implement Permission:')
);
assert.strictEqual(rawPermTasks.length, 0, 'Task breakdown must contain zero raw permission tasks');

// Verify that the consolidated task is present
const consolidatedTask = permResult.blueprint.tasks.find(t =>
  t.title.includes('Runtime Permissions & Device Security Integration')
);
assert.ok(consolidatedTask, 'Task breakdown must contain consolidated capability task');
assert.strictEqual(consolidatedTask.phaseId, 'P3');

console.log('✓ Test 12: Raw permissions consolidated into unified security capability and zero raw permission tasks in breakdown');

console.log('ALL @reforge/blueprint TESTS PASSED SUCCESSFULLY (12/12).');