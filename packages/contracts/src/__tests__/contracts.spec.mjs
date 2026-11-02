import assert from 'node:assert';
import {
  BlueprintSchema,
  FindingSchema,
  EvidenceRecordSchema,
  RequirementSchema,
  DevelopmentTaskSchema,
  AuthorizationAttestationSchema,
  ModelConsentSchema,
  redactSensitiveData,
  SourceArtifactSchema,
  CapabilitiesResponseSchema
} from '../../dist/index.js';

console.log('Running @reforge/contracts test suite...');

// Test 1: Valid Blueprint Parsing
const validBlueprint = {
  schemaVersion: '1.0.0',
  project: {
    name: 'Synthetic Notes App',
    description: 'Electron notes application',
    targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
    intendedUse: 'authorized study'
  },
  source: {
    kind: 'javascript-electron',
    sha256: '1fd15e58084966fa32695d61cb63754b1267d93ec35d1004e976c2b2193d0738',
    analysisStatus: 'completed',
    reaVersion: '6.9.0'
  },
  findings: [
    {
      findingId: 'F-001',
      category: 'feature',
      title: 'Notes Listing Channel',
      statement: 'Application exposes notes:list IPC handle',
      epistemicStatus: 'observed',
      confidence: 1.0,
      confidenceBasis: 'Observed IPC handler in main.js:27',
      evidenceIds: ['EV-0001'],
      limitations: []
    },
    {
      findingId: 'F-002',
      category: 'workflow',
      title: 'Proposed Cloud Sync',
      statement: 'Add sync service for multi-device backup',
      epistemicStatus: 'proposed',
      confidence: 0.8,
      confidenceBasis: 'Modernization architecture design',
      evidenceIds: [],
      limitations: ['Not present in original desktop app']
    }
  ],
  requirements: [
    {
      requirementId: 'REQ-001',
      title: 'List stored notes',
      statement: 'Client retrieves notes list from backend',
      sourceFindingIds: ['F-001'],
      priority: 'P0',
      acceptanceCriteria: ['Returns array of notes with id, title, content'],
      epistemicStatus: 'observed'
    }
  ],
  phases: [
    {
      id: 'P1',
      name: 'Foundation & Core API',
      description: 'Setup database and initial read endpoints',
      dependsOn: [],
      exitCriteria: ['All P0 tests pass']
    }
  ],
  tasks: [
    {
      taskId: 'T-001',
      phaseId: 'P1',
      title: 'Implement notes list API',
      description: 'REST endpoint GET /notes',
      requirementIds: ['REQ-001'],
      dependsOn: [],
      acceptanceCriteria: ['GET /notes returns 200 with JSON list'],
      status: 'not_started',
      executionOrder: 1
    }
  ],
  gaps: [
    {
      id: 'G-001',
      description: 'Original app lacks authentication',
      severity: 'medium'
    }
  ],
  quality: {
    status: 'pass',
    errors: [],
    warnings: []
  }
};

const parsed = BlueprintSchema.safeParse(validBlueprint);
assert.strictEqual(parsed.success, true, 'Valid blueprint must parse successfully');
console.log('✓ Test 1: Valid blueprint parsing passed');

// Test 2: Observed finding without evidence must fail
const invalidFinding = {
  findingId: 'F-003',
  category: 'feature',
  title: 'Unproven Observed Fact',
  statement: 'Secret backend feature',
  epistemicStatus: 'observed',
  confidence: 0.9,
  confidenceBasis: 'Heuristic guess',
  evidenceIds: [], // Empty!
  limitations: []
};

const findingResult = FindingSchema.safeParse(invalidFinding);
assert.strictEqual(findingResult.success, false, 'Observed finding without evidenceIds must fail');
assert.ok(
  findingResult.error.issues.some((i) => i.message.includes('must link at least one valid evidenceId')),
  'Expected error message for missing evidenceId'
);
console.log('✓ Test 2: Observed finding without evidence rejected passed');

// Test 3: Cyclic task dependencies must fail
const cyclicBlueprint = {
  ...validBlueprint,
  tasks: [
    {
      taskId: 'T-001',
      phaseId: 'P1',
      title: 'Task 1',
      description: '',
      requirementIds: ['REQ-001'],
      dependsOn: ['T-002'], // Depends on T-002
      acceptanceCriteria: ['Criteria 1'],
      status: 'not_started'
    },
    {
      taskId: 'T-002',
      phaseId: 'P1',
      title: 'Task 2',
      description: '',
      requirementIds: ['REQ-001'],
      dependsOn: ['T-001'], // Depends on T-001 -> CYCLE!
      acceptanceCriteria: ['Criteria 2'],
      status: 'not_started'
    }
  ]
};

const cyclicResult = BlueprintSchema.safeParse(cyclicBlueprint);
assert.strictEqual(cyclicResult.success, false, 'Cyclic task dependency must fail');
assert.ok(
  cyclicResult.error.issues.some((i) => i.message.includes('Cyclic task dependency detected')),
  'Expected cyclic task dependency error'
);
console.log('✓ Test 3: Cyclic task dependency rejection passed');

// Test 4: Task referencing unknown requirementId must fail
const brokenReqBlueprint = {
  ...validBlueprint,
  tasks: [
    {
      taskId: 'T-001',
      phaseId: 'P1',
      title: 'Task 1',
      description: '',
      requirementIds: ['REQ-999'], // Non-existent requirement!
      dependsOn: [],
      acceptanceCriteria: ['Criteria 1'],
      status: 'not_started'
    }
  ]
};

const brokenReqResult = BlueprintSchema.safeParse(brokenReqBlueprint);
assert.strictEqual(brokenReqResult.success, false, 'Task referencing missing requirement must fail');
assert.ok(
  brokenReqResult.error.issues.some((i) => i.message.includes('unknown requirementId "REQ-999"')),
  'Expected unknown requirementId error'
);
console.log('✓ Test 4: Unknown requirementId rejection passed');

// Test 5: Valid EvidenceRecord parsing
const validEvidence = {
  evidenceId: 'EV-0001',
  sourceArtifactId: 'art-123',
  sourceLocator: {
    filePath: 'main.js',
    symbol: 'ipcMain.handle',
    startOffset: 650,
    endOffset: 750
  },
  observationType: 'ipc_channel',
  tool: 'rea',
  toolVersion: '6.9.0',
  digest: '1fd15e58084966fa32695d61cb63754b1267d93ec35d1004e976c2b2193d0738',
  dataSnippet: 'ipcMain.handle("notes:list", async () => { ... })',
  limitations: ['Static AST extraction']
};

const evidenceResult = EvidenceRecordSchema.safeParse(validEvidence);
assert.strictEqual(evidenceResult.success, true, 'Valid evidence record must parse successfully');
console.log('✓ Test 5: Valid EvidenceRecord parsing passed');

// Test 6: Authorization attestation validation
const invalidAttestation = {
  acknowledgedLawfulUse: false, // Refused!
  rightsHolderDeclaration: true,
  intendedPurpose: 'authorized_modernization',
  ipOwnershipAcknowledged: true
};
const attestationRes = AuthorizationAttestationSchema.safeParse(invalidAttestation);
assert.strictEqual(attestationRes.success, false, 'Attestation with false lawful use must be rejected');

const validAttestation = {
  acknowledgedLawfulUse: true,
  rightsHolderDeclaration: true,
  intendedPurpose: 'authorized_modernization',
  ipOwnershipAcknowledged: true
};
const validAttestRes = AuthorizationAttestationSchema.safeParse(validAttestation);
assert.strictEqual(validAttestRes.success, true, 'Valid attestation must pass');
console.log('✓ Test 6: Authorization attestation validation passed');

// Test 7: External model consent default off & opt-in rules
const defaultConsent = ModelConsentSchema.parse({});
assert.strictEqual(defaultConsent.externalLlmEnabled, false, 'External LLM must be disabled by default');

const invalidOptIn = {
  externalLlmEnabled: true,
  // Missing consentGrantedAt, allowedProviders, redactionRulesAcknowledged
};
const optInRes = ModelConsentSchema.safeParse(invalidOptIn);
assert.strictEqual(optInRes.success, false, 'Enabling external LLM without consent metadata must fail');

const validOptIn = {
  externalLlmEnabled: true,
  consentGrantedAt: new Date(),
  allowedProviders: ['local-ollama'],
  redactionRulesAcknowledged: true
};
const validOptInRes = ModelConsentSchema.safeParse(validOptIn);
assert.strictEqual(validOptInRes.success, true, 'Valid opt-in with acknowledged rules must pass');
console.log('✓ Test 7: External model consent contracts passed');

// Test 8: Redaction of sensitive tokens
const rawText = 'Connected with bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret and AWS AKIAIOSFODNN7EXAMPLE';
const redacted = redactSensitiveData(rawText);
assert.ok(!redacted.includes('AKIAIOSFODNN7EXAMPLE'), 'AWS Key must be redacted');
assert.ok(!redacted.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'Bearer token must be redacted');
assert.ok(redacted.includes('[REDACTED_SECRET]'), 'Must replace with placeholder');
console.log('✓ Test 8: Sensitive data redaction passed');

// Test 9: SourceArtifactSchema validation
const validArtifact = {
  id: 'art-001',
  projectId: 'proj-123',
  ownerId: 'user-456',
  originalFilename: 'app.asar',
  sizeBytes: 1048576,
  sha256: 'a'.repeat(64),
  detectedFormat: 'electron_asar',
  status: 'uploaded',
  storagePath: '/storage/artifacts/aaa',
  attestation: validAttestation
};
const artifactRes = SourceArtifactSchema.safeParse(validArtifact);
assert.strictEqual(artifactRes.success, true, 'Valid SourceArtifact must pass');

const invalidArtifact = {
  ...validArtifact,
  sha256: 'short' // Invalid length
};
assert.strictEqual(SourceArtifactSchema.safeParse(invalidArtifact).success, false, 'Invalid SHA256 must fail');
console.log('✓ Test 9: Source artifact schema validation passed');

// Test 10: CapabilitiesResponseSchema validation
const validCapabilities = {
  engine: 'REA',
  engineVersion: '6.9.0',
  ready: true,
  supportedFormats: [
    {
      format: 'javascript_bundle',
      name: 'JavaScript / Node Bundle',
      extension: '.js',
      supported: true,
      description: 'Static JS parsing and export analysis',
      stageSupport: ['preflight', 'analyze', 'normalize']
    }
  ],
  systemStatus: {
    dockerAvailable: false,
    isolationMode: 'subprocess_restricted',
    maxFileSizeMb: 100,
    externalLlmEnabled: false,
    redisConnected: true
  }
};
assert.strictEqual(CapabilitiesResponseSchema.safeParse(validCapabilities).success, true, 'Valid capabilities must pass');
console.log('✓ Test 10: Capabilities response schema validation passed');

console.log('ALL @reforge/contracts TESTS PASSED SUCCESSFULLY (10/10).');
