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

// ==========================================
// Test 13: Android activities filtered from Web target tasks
// ==========================================
const webAndroidFindings = [
  {
    findingId: 'F-ACT-01',
    category: 'feature',
    title: 'Activity: com.example.app.SplashActivity',
    statement: 'Android activity component observed.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-ACT-02',
    category: 'feature',
    title: 'User Profile Domain Capability',
    statement: 'User manages their profile details.',
    epistemicStatus: 'observed',
    confidence: 0.95,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-0002'],
    limitations: []
  }
];

const webInput = {
  projectId: 'PRJ-WEB-01',
  projectName: 'Web App',
  projectDescription: 'Modern web app target',
  targetStack: {
    frontend: 'React + Vite',
    backend: 'Node.js Express',
    database: 'PostgreSQL'
  },
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'android_apk',
    sha256: 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  findings: webAndroidFindings,
  evidence: testEvidence.slice(0, 2),
  reviewedFindingIds: ['F-ACT-01', 'F-ACT-02'],
  userCorrections: new Map(),
  generationOptions: { deterministic: true }
};

const webResult = assembleBlueprint(webInput);
const webTasks = webResult.blueprint.tasks;
const hasRawActivityTask = webTasks.some(t =>
  t.title.includes('SplashActivity') || t.title.toLowerCase().includes('android activity')
);
assert.strictEqual(hasRawActivityTask, false, 'Web target roadmap must not emit raw Android Activity implementation tasks');
const hasDomainTask = webTasks.some(t => t.title.includes('User Profile Domain Capability'));
assert.ok(hasDomainTask, 'Web target roadmap must emit domain business capabilities');
console.log('✓ Test 13: Android activities filtered from Web target tasks');

// ==========================================
// Test 14: Dynamic component file extensions aligned with targetStack
// ==========================================
const goInput = {
  ...webInput,
  targetStack: { frontend: 'React', backend: 'Go', database: 'PostgreSQL' }
};
const goResult = assembleBlueprint(goInput);
const goFeature = goResult.blueprint.features.find(f => f.category === 'feature');
assert.ok(goFeature?.agentSpec.componentPath.endsWith('.go'), `Go backend component must end with .go, got: ${goFeature?.agentSpec.componentPath}`);

const kotlinInput = {
  ...webInput,
  targetStack: { frontend: 'Android', backend: 'Kotlin', database: 'Room' }
};
const kotlinResult = assembleBlueprint(kotlinInput);
const kotlinFeature = kotlinResult.blueprint.features.find(f => f.category === 'feature');
assert.ok(kotlinFeature?.agentSpec.componentPath.endsWith('.kt'), `Kotlin component must end with .kt, got: ${kotlinFeature?.agentSpec.componentPath}`);

const flutterInput = {
  ...webInput,
  targetStack: { frontend: 'Flutter', backend: 'Go', database: 'PostgreSQL' }
};
const flutterResult = assembleBlueprint(flutterInput);
const flutterFeature = flutterResult.blueprint.features.find(f => f.category === 'feature');
assert.ok(flutterFeature?.agentSpec.componentPath.endsWith('.dart'), `Flutter component must end with .dart, got: ${flutterFeature?.agentSpec.componentPath}`);

const javaInput = {
  ...webInput,
  targetStack: { frontend: 'React', backend: 'Spring Boot', database: 'PostgreSQL' }
};
const javaResult = assembleBlueprint(javaInput);
const javaFeature = javaResult.blueprint.features.find(f => f.category === 'feature');
assert.ok(javaFeature?.agentSpec.componentPath.endsWith('.java'), `Java/Spring Boot component must end with .java, got: ${javaFeature?.agentSpec.componentPath}`);

console.log('✓ Test 14: Component file extensions correctly aligned with targetStack (.go, .kt, .dart, .java, .tsx)');

// ==========================================
// Test 15: Intent actions & Google internal vendor SDKs exclusion
// ==========================================
const vendorAndIntentFindings = [
  {
    findingId: 'F-INT-01',
    category: 'feature',
    title: 'Intent Action: android.intent.action.MAIN',
    statement: 'Application responds to android.intent.action.MAIN.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-INT-02',
    category: 'api',
    title: 'io.grpc.action.BIND',
    statement: 'IPC action io.grpc.action.BIND exposed.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-SDK-01',
    category: 'feature',
    title: 'com.google.android.libraries.phenotype.Registration',
    statement: 'Internal phenotype library.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Bytecode declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-SDK-02',
    category: 'feature',
    title: 'com.google.android.libraries.performance.primes.PrimesInit',
    statement: 'Internal primes library.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Bytecode declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-SDK-03',
    category: 'feature',
    title: 'com.google.apps.tiktok.sync.SyncManager',
    statement: 'Internal TikTok framework.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Bytecode declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-SDK-04',
    category: 'data_entity',
    title: 'android.net.http.MetaDataHolder',
    statement: 'Internal metadata holder.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Bytecode declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-DOM-01',
    category: 'feature',
    title: 'Two Factor Authentication Token Generator',
    statement: 'Generates TOTP tokens based on shared secrets.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Source analysis',
    evidenceIds: ['EV-0001'],
    limitations: []
  }
];

const vendorInput = {
  ...androidInput,
  projectName: 'Authentication App',
  findings: vendorAndIntentFindings,
  reviewedFindingIds: vendorAndIntentFindings.map(f => f.findingId)
};

const vendorResult = assembleBlueprint(vendorInput);
const vendorTasks = vendorResult.blueprint.tasks;
const vendorTestSpecs = vendorResult.blueprint.testSpecifications;

// Assert no intent action tasks or test specs
for (const task of vendorTasks) {
  assert.ok(!task.title.includes('android.intent.action.MAIN'), `Task ${task.title} must not be an intent action`);
  assert.ok(!task.title.includes('io.grpc.action.BIND'), `Task ${task.title} must not be an intent action`);
  assert.ok(!task.title.toLowerCase().includes('phenotype'), `Task ${task.title} must not contain phenotype SDK`);
  assert.ok(!task.title.toLowerCase().includes('primes'), `Task ${task.title} must not contain primes SDK`);
  assert.ok(!task.title.toLowerCase().includes('tiktok'), `Task ${task.title} must not contain tiktok SDK`);
}
for (const spec of vendorTestSpecs) {
  assert.ok(!spec.name.includes('android.intent.action.MAIN'), `Test spec ${spec.name} must not test intent action`);
  assert.ok(!spec.name.includes('io.grpc.action.BIND'), `Test spec ${spec.name} must not test intent action`);
}
console.log('✓ Test 15: Intent actions and Google internal SDKs excluded from tasks and test specifications');

// ==========================================
// Test 16: Domain-driven fallback entities & API contracts for Authentication / Security
// ==========================================
const authEntities = vendorResult.blueprint.databaseDesign.map(e => e.name);
assert.ok(authEntities.includes('AccountCredential'), 'Must synthesize clean domain entity AccountCredential');
assert.ok(authEntities.includes('UserSession'), 'Must synthesize clean domain entity UserSession');
assert.ok(authEntities.includes('AuditLog'), 'Must synthesize clean domain entity AuditLog');
assert.ok(authEntities.includes('AppPreferences'), 'Must synthesize clean domain entity AppPreferences');
assert.ok(!authEntities.includes('PackageRecord'), 'Must not synthesize PackageRecord for an authentication app');

const authCredEntity = vendorResult.blueprint.databaseDesign.find(e => e.name === 'AccountCredential');
const attrNames = authCredEntity.attributes.map(a => a.name);
assert.ok(attrNames.includes('issuer'), 'AccountCredential must contain issuer');
assert.ok(attrNames.includes('accountName'), 'AccountCredential must contain accountName');
assert.ok(attrNames.includes('secretKeyEncrypted'), 'AccountCredential must contain secretKeyEncrypted');
assert.ok(attrNames.includes('algorithm'), 'AccountCredential must contain algorithm');
assert.ok(attrNames.includes('digits'), 'AccountCredential must contain digits');
assert.ok(attrNames.includes('period'), 'AccountCredential must contain period');
assert.ok(attrNames.includes('type'), 'AccountCredential must contain type');

const authApiPaths = vendorResult.blueprint.apiContracts.map(c => c.path);
assert.ok(authApiPaths.includes('/api/v1/credentials'), 'Must include /api/v1/credentials endpoint');
assert.ok(authApiPaths.includes('/api/v1/auth/verify'), 'Must include /api/v1/auth/verify endpoint');
assert.ok(!authApiPaths.includes('/api/v1/packages'), 'Must not include /api/v1/packages for auth app');

console.log('✓ Test 16: Domain-driven fallback entities (AccountCredential) and API contracts derived for Authentication app');

// ==========================================
// Test 17: CLI Media Generation Pipeline Synthesis & Architecture
// ==========================================
import { classifyUniversalDomain } from '../../dist/assembler.js';

const mediaCliDomain = classifyUniversalDomain(
  undefined,
  'StoryClip-CLI',
  'Automated video and short clip generation pipeline with moviepy, ffmpeg, tts and whisper subtitles',
  [
    { title: 'CLI Command: generate', description: 'Generate video clips from prompts' },
    { title: 'Pipeline Stage: render_video', description: 'Stitch audio and video frames with ffmpeg' }
  ]
);
assert.strictEqual(mediaCliDomain, 'media_pipeline', 'Must classify StoryClip as media_pipeline domain');

const mediaFindings = [
  {
    findingId: 'F-MEDIA-01',
    category: 'api',
    title: 'CLI Command: generate',
    statement: 'CLI command generate declared in cli.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed declared CLI command',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-MEDIA-02',
    category: 'feature',
    title: 'Pipeline Stage: render_video',
    statement: 'Video rendering pipeline stage using MoviePy and FFmpeg.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed pipeline stage in pipeline.py',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-MEDIA-03',
    category: 'security',
    title: 'Dependency Manifest: moviepy',
    statement: 'Declared moviepy dependency in requirements.txt.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed requirements.txt',
    evidenceIds: ['EV-0001'],
    limitations: []
  }
];

const mediaInput = {
  projectId: 'proj-media-001',
  projectName: 'StoryClip-CLI',
  projectDescription: 'Automated video rendering and audio narration pipeline with FFmpeg and MoviePy',
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'zip_archive',
    sha256: 'a'.repeat(64),
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  targetStack: {
    language: 'Python',
    cli: 'Click / Typer / Rich',
    backend: 'AsyncIO / MoviePy',
    database: 'Local Filesystem Vault'
  },
  findings: mediaFindings,
  evidence: [
    {
      evidenceId: 'EV-0001',
      sourceArtifactId: 'art-001',
      sourceLocator: { filePath: 'cli.py', startOffset: 1 },
      observationType: 'ast_export',
      tool: 'reforge-source-analyzer',
      toolVersion: '1.0.0',
      digest: 'a'.repeat(64),
      dataSnippet: 'def generate(): pass',
      limitations: []
    }
  ],
  reviewedFindingIds: mediaFindings.map(f => f.findingId)
};

const mediaResult = assembleBlueprint(mediaInput);
const mediaEntities = mediaResult.blueprint.databaseDesign.map(e => e.name);

// Verify domain models & schemas (deriveDatabaseDesign)
assert.ok(mediaEntities.includes('VideoProject'), 'Must synthesize clean entity VideoProject');
assert.ok(mediaEntities.includes('MediaScene'), 'Must synthesize clean entity MediaScene');
assert.ok(mediaEntities.includes('AudioTrack'), 'Must synthesize clean entity AudioTrack');
assert.ok(mediaEntities.includes('RenderJob'), 'Must synthesize clean entity RenderJob');

const videoProj = mediaResult.blueprint.databaseDesign.find(e => e.name === 'VideoProject');
const videoAttrs = videoProj.attributes.map(a => a.name);
assert.ok(videoAttrs.includes('id'), 'VideoProject must contain id');
assert.ok(videoAttrs.includes('title'), 'VideoProject must contain title');
assert.ok(videoAttrs.includes('prompt'), 'VideoProject must contain prompt');
assert.ok(videoAttrs.includes('aspectRatio'), 'VideoProject must contain aspectRatio');
assert.ok(videoAttrs.includes('fps'), 'VideoProject must contain fps');
assert.ok(videoAttrs.includes('resolution'), 'VideoProject must contain resolution');
assert.ok(videoAttrs.includes('status'), 'VideoProject must contain status');

const mediaScene = mediaResult.blueprint.databaseDesign.find(e => e.name === 'MediaScene');
const sceneAttrs = mediaScene.attributes.map(a => a.name);
assert.ok(sceneAttrs.includes('id'), 'MediaScene must contain id');
assert.ok(sceneAttrs.includes('projectId'), 'MediaScene must contain projectId');
assert.ok(sceneAttrs.includes('sequenceNumber'), 'MediaScene must contain sequenceNumber');
assert.ok(sceneAttrs.includes('sceneText'), 'MediaScene must contain sceneText');
assert.ok(sceneAttrs.includes('narrationAudioPath'), 'MediaScene must contain narrationAudioPath');
assert.ok(sceneAttrs.includes('imageAssetPath'), 'MediaScene must contain imageAssetPath');
assert.ok(sceneAttrs.includes('durationSeconds'), 'MediaScene must contain durationSeconds');

// Verify CLI Command API contracts (deriveAPIContracts)
const mediaApiPaths = mediaResult.blueprint.apiContracts.map(c => c.path);
assert.ok(mediaApiPaths.includes('/cli/generate'), 'Must include /cli/generate contract');
assert.ok(mediaApiPaths.includes('/cli/render'), 'Must include /cli/render contract');
assert.ok(mediaApiPaths.includes('/cli/preview'), 'Must include /cli/preview contract');
assert.ok(mediaApiPaths.includes('/cli/config'), 'Must include /cli/config contract');

const genCmd = mediaResult.blueprint.apiContracts.find(c => c.path === '/cli/generate');
assert.ok(genCmd.summary.includes('generate'), 'Generate command summary must describe video generation');
const renderCmd = mediaResult.blueprint.apiContracts.find(c => c.path === '/cli/render');
assert.ok(renderCmd.summary.includes('render'), 'Render command summary must describe rendering');

// Verify Target Architecture is Modular CLI & Media Pipeline Engine, not generic Web SaaS
const archNames = mediaResult.blueprint.architecture.map(a => a.name);
assert.ok(archNames.includes('Command Parser & CLI Interface Tier'), 'Must architect Command Parser Tier');
assert.ok(archNames.includes('Asset Generation & Pipeline Engine'), 'Must architect Asset Generation Engine');
assert.ok(archNames.includes('Audio-Video Muxing Worker & Render Engine'), 'Must architect Audio-Video Muxing Worker');
assert.ok(archNames.includes('Local Cache & Artifact Vault'), 'Must architect Local Cache Vault');
assert.ok(!archNames.includes('Frontend Application'), 'Must NOT architect standard Web CRUD frontend');
assert.ok(!archNames.includes('Backend API Service'), 'Must NOT architect standard Web CRUD backend');

console.log('✓ Test 17: CLI Media Generation Pipeline Synthesis, VideoProject/MediaScene entities, and Modular CLI Architecture verified');

// ==========================================
// Test 18: Cohesive Capability-Level Task Grouping & Python File Extensions
// ==========================================
const granularPythonEvidence = [
  // cloudflare_flux_provider.py evidence
  {
    evidenceId: 'EV-FLUX-01',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/cloudflare_flux_provider.py', symbol: 'CLOUDFLARE_ACCOUNT_ID' },
    observationType: 'config_env_var',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '1'.repeat(64),
    dataSnippet: 'os.getenv("CLOUDFLARE_ACCOUNT_ID")',
    limitations: []
  },
  {
    evidenceId: 'EV-FLUX-02',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/cloudflare_flux_provider.py', symbol: 'generate_image' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '2'.repeat(64),
    dataSnippet: 'def generate_image(prompt): pass',
    limitations: []
  },
  {
    evidenceId: 'EV-FLUX-03',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/cloudflare_flux_provider.py', symbol: '_get_headers' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '3'.repeat(64),
    dataSnippet: 'def _get_headers(): pass',
    limitations: []
  },
  // pexels_video_provider.py evidence
  {
    evidenceId: 'EV-PEX-01',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/pexels_video_provider.py', symbol: 'PEXELS_API_KEY' },
    observationType: 'config_env_var',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '4'.repeat(64),
    dataSnippet: 'os.getenv("PEXELS_API_KEY")',
    limitations: []
  },
  {
    evidenceId: 'EV-PEX-02',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/pexels_video_provider.py', symbol: 'search_videos' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '5'.repeat(64),
    dataSnippet: 'def search_videos(query): pass',
    limitations: []
  },
  {
    evidenceId: 'EV-PEX-03',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/providers/pexels_video_provider.py', symbol: 'download_asset' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '6'.repeat(64),
    dataSnippet: 'def download_asset(url): pass',
    limitations: []
  },
  // media_runtime.py evidence
  {
    evidenceId: 'EV-RUN-01',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/utils/media_runtime.py', symbol: 'execute_subprocess' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '7'.repeat(64),
    dataSnippet: 'def execute_subprocess(cmd): pass',
    limitations: []
  },
  {
    evidenceId: 'EV-RUN-02',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'src/utils/media_runtime.py', symbol: 'format_duration' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '8'.repeat(64),
    dataSnippet: 'def format_duration(seconds): pass',
    limitations: []
  },
  // services/voicestudio/ evidence
  {
    evidenceId: 'EV-TTS-01',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'services/voicestudio/xtts_synthesizer.py', symbol: 'load_model' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: '9'.repeat(64),
    dataSnippet: 'def load_model(): pass',
    limitations: []
  },
  {
    evidenceId: 'EV-TTS-02',
    sourceArtifactId: 'art-001',
    sourceLocator: { filePath: 'services/voicestudio/xtts_synthesizer.py', symbol: 'synthesize_speech' },
    observationType: 'ast_export',
    tool: 'reforge-source-analyzer',
    toolVersion: '1.0.0',
    digest: 'a'.repeat(64),
    dataSnippet: 'def synthesize_speech(text): pass',
    limitations: []
  }
];

const granularFindings = [
  {
    findingId: 'F-FLUX-01',
    category: 'security',
    title: 'Config Environment Variable: CLOUDFLARE_ACCOUNT_ID',
    statement: 'Application reads environment variable "CLOUDFLARE_ACCOUNT_ID" in src/providers/cloudflare_flux_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed env var',
    evidenceIds: ['EV-FLUX-01'],
    limitations: []
  },
  {
    findingId: 'F-FLUX-02',
    category: 'feature',
    title: 'Function: generate_image',
    statement: 'Function "generate_image" declared in src/providers/cloudflare_flux_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-FLUX-02'],
    limitations: []
  },
  {
    findingId: 'F-FLUX-03',
    category: 'feature',
    title: 'Function: _get_headers',
    statement: 'Function "_get_headers" declared in src/providers/cloudflare_flux_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-FLUX-03'],
    limitations: []
  },
  {
    findingId: 'F-PEX-01',
    category: 'security',
    title: 'Config Environment Variable: PEXELS_API_KEY',
    statement: 'Application reads environment variable "PEXELS_API_KEY" in src/providers/pexels_video_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed env var',
    evidenceIds: ['EV-PEX-01'],
    limitations: []
  },
  {
    findingId: 'F-PEX-02',
    category: 'feature',
    title: 'Function: search_videos',
    statement: 'Function "search_videos" declared in src/providers/pexels_video_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-PEX-02'],
    limitations: []
  },
  {
    findingId: 'F-PEX-03',
    category: 'feature',
    title: 'Function: download_asset',
    statement: 'Function "download_asset" declared in src/providers/pexels_video_provider.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-PEX-03'],
    limitations: []
  },
  {
    findingId: 'F-RUN-01',
    category: 'feature',
    title: 'Function: execute_subprocess',
    statement: 'Function "execute_subprocess" declared in src/utils/media_runtime.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-RUN-01'],
    limitations: []
  },
  {
    findingId: 'F-RUN-02',
    category: 'feature',
    title: 'Function: format_duration',
    statement: 'Function "format_duration" declared in src/utils/media_runtime.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-RUN-02'],
    limitations: []
  },
  {
    findingId: 'F-TTS-01',
    category: 'feature',
    title: 'Function: load_model',
    statement: 'Function "load_model" declared in services/voicestudio/xtts_synthesizer.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-TTS-01'],
    limitations: []
  },
  {
    findingId: 'F-TTS-02',
    category: 'feature',
    title: 'Function: synthesize_speech',
    statement: 'Function "synthesize_speech" declared in services/voicestudio/xtts_synthesizer.py.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'AST decompilation',
    evidenceIds: ['EV-TTS-02'],
    limitations: []
  }
];

const consolidationInput = {
  projectId: 'PRJ-STORYCLIP-01',
  projectName: 'AI Video Creator',
  projectDescription: 'Automated video and media generation CLI pipeline',
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'zip_archive',
    sha256: 'b'.repeat(64),
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  targetStack: {
    language: 'Python',
    cli: 'Typer / Rich',
    backend: 'Python',
    database: 'Local Filesystem / SQLite'
  },
  findings: granularFindings,
  evidence: granularPythonEvidence,
  reviewedFindingIds: granularFindings.map(f => f.findingId)
};

const consolidationResult = assembleBlueprint(consolidationInput);
const allTasks = consolidationResult.blueprint.tasks;

// 1. Task T-0003 is CLI Configuration & Provider Credentials Management, NOT Web SaaS JWT Auth
const task3 = allTasks.find(t => t.taskId === 'T-0003');
assert.ok(task3, 'Must have T-0003 in Phase 1');
assert.strictEqual(task3.title, 'Implement CLI Configuration & Provider Credentials Management');
assert.ok(task3.description.includes('API keys') && task3.description.includes('video presets'));
assert.ok(!task3.description.toLowerCase().includes('jwt issuance'), 'CLI tool must NOT have Web SaaS JWT auth in T-0003');

// 2. Granular functions consolidated into cohesive capability tasks
const taskTitles = allTasks.map(t => t.title);
assert.ok(
  taskTitles.some(t => t.includes('Cloudflare Flux Provider')),
  'Must contain consolidated Cloudflare Flux Provider task'
);
assert.ok(
  taskTitles.some(t => t.includes('Pexels Media Provider')),
  'Must contain consolidated Pexels Media Provider task'
);
assert.ok(
  taskTitles.some(t => t.includes('Media Runtime Utilities')),
  'Must contain consolidated Media Runtime Utilities task'
);
assert.ok(
  taskTitles.some(t => t.includes('VoiceStudio & XTTS TTS Pipeline')),
  'Must contain consolidated VoiceStudio & XTTS TTS Pipeline task'
);

// 3. Task count is bounded (15-35 tasks) instead of 400+ fragmented tasks
assert.ok(allTasks.length >= 10 && allTasks.length <= 35, `Task count must be bounded (10-35), got ${allTasks.length}`);

// 4. Component file extensions match targetStack.backend (Python -> .py)
const features = consolidationResult.blueprint.features;
const componentPaths = features.map(f => f.agentSpec?.componentPath).filter(Boolean);
for (const cp of componentPaths) {
  assert.ok(cp.endsWith('.py'), `Python component path must end with .py, got ${cp}`);
  assert.ok(!cp.endsWith('.ts'), `Python component path must NOT end with .ts, got ${cp}`);
}

console.log('✓ Test 18: Cohesive Capability-Level Task Grouping, CLI Configuration Task, & Python File Extensions verified');

// ==========================================
// Test 19: WhatsApp Reverse-Engineered APK Findings Synthesis into Messaging Domain
// ==========================================
import { validateBlueprint } from '../../dist/validator.js';

const whatsappFindings = [
  {
    findingId: 'F-WA-ACT-01',
    category: 'screen',
    title: 'Activity: com.whatsapp.Conversation',
    statement: 'Application declares Android activity: com.whatsapp.Conversation.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-02',
    category: 'screen',
    title: 'Activity: com.whatsapp.chat.ChatActivity',
    statement: 'Application declares Android activity: com.whatsapp.chat.ChatActivity.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-03',
    category: 'screen',
    title: 'Activity: com.whatsapp.voipcalling.VoipActivityV2',
    statement: 'Application declares Android activity: com.whatsapp.voipcalling.VoipActivityV2.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-04',
    category: 'screen',
    title: 'Activity: com.whatsapp.mediaview.MediaViewActivity',
    statement: 'Application declares Android activity: com.whatsapp.mediaview.MediaViewActivity.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-05',
    category: 'screen',
    title: 'Activity: com.whatsapp.registration.RegisterName',
    statement: 'Application declares Android activity: com.whatsapp.registration.RegisterName.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-06',
    category: 'screen',
    title: 'Activity: com.whatsapp.status.playback.StatusPlaybackActivity',
    statement: 'Application declares Android activity: com.whatsapp.status.playback.StatusPlaybackActivity.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-ACT-07',
    category: 'screen',
    title: 'Activity: com.whatsapp.contact.picker.ContactPicker',
    statement: 'Application declares Android activity: com.whatsapp.contact.picker.ContactPicker.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-SRV-01',
    category: 'feature',
    title: 'Service: com.whatsapp.messaging.MessageService',
    statement: 'Application declares Android service: com.whatsapp.messaging.MessageService.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-REC-01',
    category: 'feature',
    title: 'Receiver: com.whatsapp.alarm.AlarmReceiver',
    statement: 'Application declares Android broadcast receiver: com.whatsapp.alarm.AlarmReceiver.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-SEC-01',
    category: 'security',
    title: 'Activity: com.whatsapp.privacy.PrivacySettings',
    statement: 'Application declares Android activity: com.whatsapp.privacy.PrivacySettings.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Manifest declaration',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-WA-AUDIO-01',
    category: 'feature',
    title: 'Voice Note Audio Recording Subsystem',
    statement: 'Application records voice notes and audio message attachments.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed AudioRecord API usage',
    evidenceIds: ['EV-0001'],
    limitations: []
  }
];

const whatsappInput = {
  projectId: 'PRJ-WHATSAPP-01',
  projectName: 'WhatsApp Messenger',
  projectDescription: 'Simple, reliable, private messaging and calling for Android',
  intendedUse: 'authorized_modernization',
  sourceArtifact: {
    kind: 'android_apk',
    sha256: 'c'.repeat(64),
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  targetStack: {
    frontend: 'Android (Jetpack Compose)',
    backend: 'Kotlin Native',
    database: 'Room SQLite'
  },
  findings: whatsappFindings,
  evidence: testEvidence.slice(0, 2),
  reviewedFindingIds: whatsappFindings.map(f => f.findingId)
};

const waResult = assembleBlueprint(whatsappInput);
const waBp = waResult.blueprint;
const waUniversalDomain = classifyUniversalDomain(undefined, whatsappInput.projectName, whatsappInput.projectDescription, waBp.features);

// 1. Domain must be messaging with ZERO cross-domain contamination
assert.strictEqual(waUniversalDomain, 'messaging', 'WhatsApp must be classified as messaging domain');
const dbNames = waBp.databaseDesign.map(e => e.name);
assert.ok(!dbNames.some(n => /(VideoProject|MediaScene|AudioTrack|RenderJob|Ffmpeg)/i.test(n)), 'Must contain ZERO video generation entities');
assert.ok(dbNames.includes('Conversation'), 'Must contain domain Conversation entity');
assert.ok(dbNames.includes('MessagePayload'), 'Must contain domain MessagePayload entity');
assert.ok(dbNames.includes('MediaAttachment'), 'Must contain domain MediaAttachment entity');
assert.ok(dbNames.includes('DevicePreKey'), 'Must contain domain DevicePreKey entity');
assert.ok(dbNames.includes('CallRecord'), 'Must contain domain CallRecord entity');
assert.ok(dbNames.includes('EphemeralStatus'), 'Must contain domain EphemeralStatus entity');

// 2. Zero CLI routes & rich real-time messaging API contracts
const waApiPaths = waBp.apiContracts.map(a => a.path);
assert.ok(!waApiPaths.some(p => p.startsWith('/cli/')), 'Must contain ZERO /cli/ routes');
assert.ok(waApiPaths.some(p => p.includes('/conversations')), 'Must contain REST /conversations endpoints');
assert.ok(waApiPaths.some(p => p.includes('/media/upload')), 'Must contain media upload endpoint');
assert.ok(waApiPaths.some(p => p.includes('/keys/prekey-bundle')), 'Must contain E2EE pre-key endpoint');
assert.ok(waApiPaths.some(p => p.includes('/calls/signal')), 'Must contain VoIP signaling endpoint');

// 3. Real-Time Messaging Architecture Tiers
const waArchNames = waBp.architecture.map(c => c.name);
assert.ok(!waArchNames.includes('Command Parser & CLI Interface Tier'), 'Must NOT contain CLI interface tier');
assert.ok(!waArchNames.includes('Audio-Video Muxing Worker & Render Engine'), 'Must NOT contain Audio-Video muxing worker');
assert.ok(waArchNames.includes('Real-Time Transport & Gateway Tier'), 'Must contain Real-Time Transport tier');
assert.ok(waArchNames.includes('End-to-End Cryptography Engine'), 'Must contain E2EE Cryptography Engine');
assert.ok(waArchNames.includes('VoIP Signaling & Media Engine'), 'Must contain VoIP Signaling Engine');

// 4. Cohesive Screen Specifications with Concrete UI Elements
assert.strictEqual(waBp.screenSpecs.length, 7, 'Must synthesize 7 cohesive messaging screens');
for (const scr of waBp.screenSpecs) {
  assert.ok(scr.uiElements.length > 0, `Screen ${scr.name} must contain concrete UI elements`);
  assert.ok(scr.navigation.length > 0, `Screen ${scr.name} must contain navigation links`);
}

// 4. Tasks count bounded to 15-35 tasks
assert.ok(waBp.tasks.length >= 15 && waBp.tasks.length <= 35, `Task count must be bounded (15-35), got ${waBp.tasks.length}`);
assert.ok(!waBp.tasks.some(t => /^Implement Android (activity|service|receiver)/i.test(t.title)), 'Must NOT emit raw component implementation tasks');

// 5. Component paths use .kt under app/src/main/java/com/app/
for (const feat of waBp.features) {
  if (feat.agentSpec?.componentPath) {
    assert.ok(feat.agentSpec.componentPath.endsWith('.kt'), `Android component must end with .kt: ${feat.agentSpec.componentPath}`);
    assert.ok(feat.agentSpec.componentPath.includes('app/src/main/java/com/app/'), `Android path must use standard app directory: ${feat.agentSpec.componentPath}`);
  }
}

// 6. Clean requirement statements
for (const req of waBp.requirements) {
  assert.ok(!/The system shall support allows the/i.test(req.statement), `Requirement statement must have clean grammar: ${req.statement}`);
}

// 7. ValidateBlueprint semantic integrity check passes cleanly
const waValidation = validateBlueprint(waBp);
assert.strictEqual(waValidation.passed, true, `Validation must pass with zero errors, got: ${JSON.stringify(waValidation.errors)}`);

console.log('✓ Test 19: WhatsApp reverse-engineered APK findings synthesis into messaging domain verified');

// ==========================================
// Test 20: Windows PE Voice Changer Desktop Utility Synthesis
// ==========================================
const peFindings = [
  {
    findingId: 'F-0001',
    category: 'architecture',
    title: 'PE Section: .text',
    statement: 'Executable code section containing application logic',
    epistemicStatus: 'observed',
    confidence: 0.95,
    confidenceBasis: 'Observed PE section header',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-0002',
    category: 'api',
    title: 'Import: KERNEL32.dll!CreateFileW',
    statement: 'Imports Windows kernel file I/O primitive',
    epistemicStatus: 'observed',
    confidence: 0.95,
    confidenceBasis: 'Observed import table',
    evidenceIds: ['EV-0001'],
    limitations: []
  },
  {
    findingId: 'F-0003',
    category: 'feature',
    title: 'Application Identity: Voice Changer (Real-time Audio Processing Tool)',
    statement: 'Identified as real-time audio transformation and preset management utility',
    epistemicStatus: 'observed',
    confidence: 0.92,
    confidenceBasis: 'Observed PE version info',
    evidenceIds: ['EV-0001'],
    limitations: []
  }
];

const peEvidence = [
  {
    evidenceId: 'EV-0001',
    observationType: 'pe_inspection',
    digest: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
    sourceLocator: { filePath: 'VoiceChanger.exe' }
  }
];

const peResult = assembleBlueprint({
  projectId: 'proj-pe-001',
  projectName: 'Voice Changer',
  projectDescription: 'Real-time microphone voice transformation and effect tool',
  findings: peFindings,
  evidence: peEvidence,
  reviewedFindingIds: ['F-0001', 'F-0002', 'F-0003'],
  sourceArtifact: {
    kind: 'windows_pe',
    sha256: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff'
  },
  targetStack: {
    frontend: 'PySide6',
    backend: 'Python',
    database: 'SQLite',
    language: 'Python'
  }
});

const peBlueprint = peResult.blueprint;

// 1. Universal domain classified as desktop_utility (NOT game_2d)
assert.strictEqual(peBlueprint.project.domain, 'desktop_utility', 'Windows PE audio tool must classify as desktop_utility');

// 2. Database contains zero 2D game models (no PlayerProfile, no MatchStats, no kills/deaths)
assert.ok(!peBlueprint.databaseDesign.some(e => /^(PlayerProfile|MatchStats|GameSettings)$/i.test(e.name)), 'Must NOT hallucinate 2D game models');
assert.ok(!peBlueprint.databaseDesign.some(e => e.attributes.some(a => /^(kills|deaths)$/i.test(a.name))), 'Must NOT contain kills/deaths attributes');
assert.ok(peBlueprint.databaseDesign.some(e => e.name === 'UserPreferences'), 'Must contain UserPreferences entity');
assert.ok(peBlueprint.databaseDesign.some(e => e.name === 'PresetProfile'), 'Must contain PresetProfile entity');
assert.ok(peBlueprint.databaseDesign.some(e => e.name === 'SessionState'), 'Must contain SessionState entity');

// 3. Screen specs contain control surface, preset editor, and hardware settings (no virtual joysticks)
assert.strictEqual(peBlueprint.screenSpecs.length, 3, 'Must synthesize 3 desktop utility screens');
assert.ok(!peBlueprint.screenSpecs.some(s => s.name.toLowerCase().includes('gameplay hud')), 'Must NOT contain gameplay HUD');
assert.ok(!peBlueprint.screenSpecs.some(s => s.name.toLowerCase().includes('virtual joystick')), 'Must NOT contain virtual joystick');
for (const scr of peBlueprint.screenSpecs) {
  assert.ok(scr.uiElements.length >= 3, `Screen ${scr.name} must contain concrete UI elements`);
}

// 4. Architecture contains PySide6 / Python / SQLite components (zero Android SoundPool or Room SQLite)
for (const comp of peBlueprint.architecture) {
  assert.ok(!comp.technology.includes('SoundPool'), `Must NOT leak Android SoundPool: ${comp.technology}`);
  assert.ok(!comp.technology.includes('Room SQLite'), `Must NOT leak Android Room SQLite: ${comp.technology}`);
}

// 5. Tasks are bounded between 10 and 35
assert.strictEqual(peBlueprint.tasks.length, 12, 'Must synthesize 12 cohesive desktop utility implementation tasks');

// 6. Validation passes with zero errors
const peValidation = validateBlueprint(peBlueprint);
assert.strictEqual(peValidation.passed, true, `Validation must pass with zero errors, got: ${JSON.stringify(peValidation.errors)}`);

console.log('✓ Test 20: Windows PE Voice Changer desktop utility synthesis & stack decoupling verified');

// ==========================================
// Test 21: Grounded C++ Class Hierarchies & String Endpoints in Architecture & API Contracts
// ==========================================
const nativeRizinFindings = [
  {
    findingId: 'F-RZ-01',
    category: 'feature',
    title: 'Demangled Class: AudioDSP',
    statement: 'Demangled native C++ class "AudioDSP" observed with 2 methods: InitAudioEngine, ProcessBuffer.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed demangled C++ symbol hierarchy via rz-bin',
    evidenceIds: ['EV-RZ-01'],
    limitations: []
  },
  {
    findingId: 'F-RZ-02',
    category: 'feature',
    title: 'Demangled Class: PresetManager',
    statement: 'Demangled native C++ class "PresetManager" observed with 2 methods: LoadPreset, SavePreset.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed demangled C++ symbol hierarchy via rz-bin',
    evidenceIds: ['EV-RZ-02'],
    limitations: []
  },
  {
    findingId: 'F-RZ-03',
    category: 'api',
    title: 'Endpoint Literal: /api/v1/auth/login',
    statement: 'Observed string literal "/api/v1/auth/login" in binary section.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed string literal in binary data section',
    evidenceIds: ['EV-RZ-03'],
    limitations: []
  },
  {
    findingId: 'F-RZ-04',
    category: 'api',
    title: 'Endpoint Literal: /v1/dsp/pipeline/config',
    statement: 'Observed string literal "/v1/dsp/pipeline/config" in binary section.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed string literal in binary data section',
    evidenceIds: ['EV-RZ-04'],
    limitations: []
  },
  {
    findingId: 'F-RZ-05',
    category: 'feature',
    title: 'Library Binding: audio (mmdevapi.dll, dsound.dll)',
    statement: 'Inferred audio subsystem integration via imported library bindings: mmdevapi.dll, dsound.dll.',
    epistemicStatus: 'inferred',
    confidence: 0.90,
    confidenceBasis: 'Inferred subsystem capabilities from linked native dynamic libraries',
    evidenceIds: ['EV-RZ-05'],
    limitations: []
  }
];

const nativeRizinEvidence = [
  {
    evidenceId: 'EV-RZ-01',
    sourceArtifactId: 'art-rz-001',
    sourceLocator: { filePath: 'app.exe', symbol: 'AudioDSP' },
    observationType: 'ast_export',
    tool: 'reforge-rizin-engine',
    toolVersion: '0.7.2',
    digest: '1'.repeat(64),
    dataSnippet: 'AudioDSP',
    limitations: []
  },
  {
    evidenceId: 'EV-RZ-02',
    sourceArtifactId: 'art-rz-001',
    sourceLocator: { filePath: 'app.exe', symbol: 'PresetManager' },
    observationType: 'ast_export',
    tool: 'reforge-rizin-engine',
    toolVersion: '0.7.2',
    digest: '2'.repeat(64),
    dataSnippet: 'PresetManager',
    limitations: []
  },
  {
    evidenceId: 'EV-RZ-03',
    sourceArtifactId: 'art-rz-001',
    sourceLocator: { filePath: 'app.exe', symbol: '/api/v1/auth/login' },
    observationType: 'string_literal',
    tool: 'reforge-rizin-engine',
    toolVersion: '0.7.2',
    digest: '3'.repeat(64),
    dataSnippet: '/api/v1/auth/login',
    limitations: []
  },
  {
    evidenceId: 'EV-RZ-04',
    sourceArtifactId: 'art-rz-001',
    sourceLocator: { filePath: 'app.exe', symbol: '/v1/dsp/pipeline/config' },
    observationType: 'string_literal',
    tool: 'reforge-rizin-engine',
    toolVersion: '0.7.2',
    digest: '4'.repeat(64),
    dataSnippet: '/v1/dsp/pipeline/config',
    limitations: []
  },
  {
    evidenceId: 'EV-RZ-05',
    sourceArtifactId: 'art-rz-001',
    sourceLocator: { filePath: 'app.exe', symbol: 'audio_binding' },
    observationType: 'config_manifest',
    tool: 'reforge-rizin-engine',
    toolVersion: '0.7.2',
    digest: '5'.repeat(64),
    dataSnippet: 'mmdevapi.dll, dsound.dll',
    limitations: []
  }
];

const nativeResult = assembleBlueprint({
  projectId: 'proj-rz-001',
  projectName: 'AudioDSP Studio',
  projectDescription: 'Low-latency real-time voice processing utility',
  intendedUse: 'Native C++ real-time voice changer DSP',
  findings: nativeRizinFindings,
  evidence: nativeRizinEvidence,
  reviewedFindingIds: nativeRizinFindings.map(f => f.findingId),
  userCorrections: new Map(),
  sourceArtifact: {
    kind: 'windows_pe',
    sha256: '99887766554433221100aabbccddeeff99887766554433221100aabbccddeeff'
  },
  targetStack: {
    frontend: 'PySide6',
    backend: 'Python',
    database: 'SQLite',
    language: 'Python'
  }
});

const nativeBp = nativeResult.blueprint;

// 1. Architecture maps authentic C++ classes into Domain Model components with observed status
const nativeArchNames = nativeBp.architecture.map(a => a.name);
assert.ok(nativeArchNames.includes('AudioDSP Domain Model'), 'Must architect AudioDSP Domain Model');
assert.ok(nativeArchNames.includes('PresetManager Domain Model'), 'Must architect PresetManager Domain Model');

const audioDspComp = nativeBp.architecture.find(a => a.name === 'AudioDSP Domain Model');
assert.strictEqual(audioDspComp.epistemicStatus, 'observed', 'AudioDSP component must have observed epistemic status');
assert.ok(audioDspComp.interfaces.some(i => i.name.includes('InitAudioEngine')), 'Must declare InitAudioEngine interface');
assert.ok(audioDspComp.interfaces.some(i => i.name.includes('ProcessBuffer')), 'Must declare ProcessBuffer interface');

// 2. Generic fallback components eliminated
assert.ok(!nativeArchNames.includes('Core Processing & Dispatch Engine'), 'Must eliminate generic Core Processing & Dispatch Engine');
assert.ok(!nativeArchNames.includes('Hardware Audio I/O Subsystem'), 'Must eliminate generic Hardware Audio I/O Subsystem');

// 3. API Contracts map authentic string endpoints directly with observed status
const nativeApiPaths = nativeBp.apiContracts.map(c => c.path);
assert.ok(nativeApiPaths.includes('/api/v1/auth/login'), 'Must include observed /api/v1/auth/login contract');
assert.ok(nativeApiPaths.includes('/v1/dsp/pipeline/config'), 'Must include observed /v1/dsp/pipeline/config contract');

const loginContract = nativeBp.apiContracts.find(c => c.path === '/api/v1/auth/login');
assert.strictEqual(loginContract.epistemicStatus, 'observed', 'Authentic endpoint contract must be observed');

// 4. Generic fallback endpoints eliminated
assert.ok(!nativeApiPaths.includes('/api/v1/stream/start'), 'Must eliminate generic /api/v1/stream/start endpoint');

// 5. Blueprint passes full validation
const nativeValidation = validateBlueprint(nativeBp);
assert.strictEqual(nativeValidation.passed, true, `Validation must pass with zero errors, got: ${JSON.stringify(nativeValidation.errors)}`);

console.log('✓ Test 21: Grounded C++ Class Hierarchies & String Endpoints in Architecture & API Contracts verified');

// ==========================================
// Test 22: Hybrid Electron + React + Native Audio Desktop Architecture Synthesis (Subphase 12.5)
// ==========================================
const hybridFindings = [
  {
    findingId: 'F-IPC-01',
    category: 'api',
    title: 'IPC Channel: startAvl',
    statement: 'Electron IPC channel "startAvl" observed in build/electron/preload.js (mode: invoke, side: renderer).',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
    evidenceIds: ['EV-IPC-01'],
    limitations: []
  },
  {
    findingId: 'F-IPC-02',
    category: 'api',
    title: 'IPC Channel: stopAvl',
    statement: 'Electron IPC channel "stopAvl" observed in build/electron/preload.js (mode: invoke, side: renderer).',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
    evidenceIds: ['EV-IPC-02'],
    limitations: []
  },
  {
    findingId: 'F-IPC-03',
    category: 'api',
    title: 'IPC Channel: batch-analyze-paths',
    statement: 'Electron IPC channel "batch-analyze-paths" observed in build/electron/preload.js (mode: invoke, side: renderer).',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
    evidenceIds: ['EV-IPC-03'],
    limitations: []
  },
  {
    findingId: 'F-COMP-01',
    category: 'feature',
    title: 'Demangled Class: AlteredRTMorphClient',
    statement: 'Demangled native C++ class "AlteredRTMorphClient" observed with 3 methods: InitInferenceEngine, StreamVoiceChunk, SetGgmlVulkanDevice.',
    epistemicStatus: 'observed',
    confidence: 1.0,
    confidenceBasis: 'Observed demangled C++ symbol hierarchy via rz-bin',
    evidenceIds: ['EV-COMP-01'],
    limitations: []
  }
];

const hybridEvidence = [
  {
    evidenceId: 'EV-IPC-01',
    observationType: 'ipc_channel',
    digest: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
    sourceLocator: { filePath: 'build/electron/preload.js' }
  },
  {
    evidenceId: 'EV-IPC-02',
    observationType: 'ipc_channel',
    digest: 'd4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35',
    sourceLocator: { filePath: 'build/electron/preload.js' }
  },
  {
    evidenceId: 'EV-IPC-03',
    observationType: 'ipc_channel',
    digest: '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce',
    sourceLocator: { filePath: 'build/electron/preload.js' }
  },
  {
    evidenceId: 'EV-COMP-01',
    observationType: 'native_export',
    digest: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    sourceLocator: { filePath: 'AlteredRTMorphClient.exe' }
  }
];

const hybridResult = assembleBlueprint({
  projectId: 'proj-hybrid-001',
  projectName: 'Altered RealTime Pro',
  projectDescription: 'Real-time AI voice conversion desktop suite',
  findings: hybridFindings,
  evidence: hybridEvidence,
  reviewedFindingIds: ['F-IPC-01', 'F-IPC-02', 'F-IPC-03', 'F-COMP-01'],
  sourceArtifact: {
    kind: 'electron_asar',
    sha256: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d'
  },
  targetStack: {
    frontend: 'React + Electron',
    backend: 'Node.js IPC',
    database: 'SQLite',
    language: 'TypeScript'
  }
});

const hybridBp = hybridResult.blueprint;

// 1. Domain classified as desktop_utility
assert.strictEqual(hybridBp.project.domain, 'desktop_utility');

// 2. Presentation tier reflects Electron & React UI
console.log('Hybrid blueprint features:', hybridBp.features.map(f => f.title));
console.log('Hybrid blueprint architecture:', hybridBp.architecture.map(c => ({ name: c.name, type: c.type, tech: c.technology })));
const presTier = hybridBp.architecture.find(c => c.type === 'frontend');
assert.ok(presTier, 'Must have a frontend architecture component');
assert.strictEqual(presTier.name, 'Electron Desktop & React UI Presentation Tier');
assert.strictEqual(presTier.epistemicStatus, 'observed');

// 3. Native companion C++ class modeled directly
const dspModel = hybridBp.architecture.find(c => c.name.includes('AlteredRTMorphClient'));
assert.ok(dspModel, 'Must synthesize AlteredRTMorphClient Domain Model');
assert.strictEqual(dspModel.epistemicStatus, 'observed');

// 4. API Contracts include observed IPC channels
const hybridApiPaths = hybridBp.apiContracts.map(c => c.path);
assert.ok(hybridApiPaths.includes('/api/v1/ipc/startAvl'), 'Must include /api/v1/ipc/startAvl');
assert.ok(hybridApiPaths.includes('/api/v1/ipc/stopAvl'), 'Must include /api/v1/ipc/stopAvl');
assert.ok(hybridApiPaths.includes('/api/v1/ipc/batch-analyze-paths'), 'Must include /api/v1/ipc/batch-analyze-paths');

const startAvlContract = hybridBp.apiContracts.find(c => c.path === '/api/v1/ipc/startAvl');
assert.strictEqual(startAvlContract.epistemicStatus, 'observed');

// 5. Full blueprint validation passes with zero errors
const hybridValidation = validateBlueprint(hybridBp);
assert.strictEqual(hybridValidation.passed, true, `Validation must pass with zero errors, got: ${JSON.stringify(hybridValidation.errors)}`);

console.log('✓ Test 22: Hybrid Electron + React + Native Audio Desktop Architecture Synthesis verified');

console.log('ALL @reforge/blueprint TESTS PASSED SUCCESSFULLY (22/22).');