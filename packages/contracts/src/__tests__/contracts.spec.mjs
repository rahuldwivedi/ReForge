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
  CapabilitiesResponseSchema,
  FeatureSchema,
  ScreenSpecSchema,
  UserWorkflowSchema,
  ArchitectureComponentSchema,
  DatabaseEntitySchema,
  APIContractSchema,
  BusinessRuleSchema,
  TestSpecificationSchema,
  DecisionSchema,
  BlockerSchema,
  UnknownSchema,
  PhaseSchema,
  GapSchema,
  GenerationMetadataSchema
} from '../../dist/index.js';

console.log('Running @reforge/contracts test suite...');

// Test 1: Valid Blueprint Parsing
const validBlueprint = {
  schemaVersion: '1.0.0',
  blueprintId: 'BP-0001',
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
  evidence: [
    {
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
    }
  ],
  features: [
    {
      featureId: 'FEAT-0001',
      title: 'Notes Listing',
      description: 'User can view a list of stored notes',
      category: 'ui',
      priority: 'P0',
      sourceFindingIds: ['F-001'],
      epistemicStatus: 'observed',
      acceptanceCriteria: ['Notes list renders', 'Each note shows title and content'],
      relatedRequirementIds: ['REQ-001']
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
  screenSpecs: [
    {
      screenId: 'SCR-0001',
      name: 'Notes List Screen',
      description: 'Displays all notes in a scrollable list',
      route: '/notes',
      componentName: 'NotesListScreen',
      epistemicStatus: 'proposed',
      sourceFindingIds: ['F-001'],
      uiElements: [
        { elementId: 'EL-001', type: 'list', label: 'Notes List', validation: ['Non-empty list renders'] }
      ],
      navigation: [
        { from: '/notes', to: '/notes/:id', trigger: 'click note item' }
      ],
      states: [
        { stateId: 'ST-001', name: 'Loading', description: 'Fetching notes from API' },
        { stateId: 'ST-002', name: 'Loaded', description: 'Notes displayed' }
      ]
    }
  ],
  userWorkflows: [
    {
      workflowId: 'WF-0001',
      name: 'View Notes',
      description: 'User opens app and views list of notes',
      actor: 'user',
      steps: [
        { stepId: 'STEP-001', description: 'User opens application', screenId: 'SCR-0001', expectedOutcome: 'Notes list screen displayed' },
        { stepId: 'STEP-002', description: 'User sees list of notes', screenId: 'SCR-0001', expectedOutcome: 'All notes visible' }
      ],
      preconditions: ['User is authenticated'],
      postconditions: ['Notes displayed'],
      epistemicStatus: 'proposed',
      sourceFindingIds: ['F-001']
    }
  ],
  architecture: [
    {
      componentId: 'ARCH-0001',
      name: 'Notes API Service',
      type: 'backend',
      responsibility: 'Provides REST endpoints for notes CRUD operations',
      technology: 'NestJS',
      interfaces: [
        { name: 'GET /notes', protocol: 'HTTP', contract: 'API-0001' }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ],
  databaseDesign: [
    {
      entityId: 'ENT-0001',
      name: 'Note',
      description: 'Represents a user note',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
        { name: 'title', type: 'string', required: true, description: 'Note title' },
        { name: 'content', type: 'string', required: true, description: 'Note content' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ],
  apiContracts: [
    {
      contractId: 'API-0001',
      method: 'GET',
      path: '/notes',
      summary: 'Retrieve all notes',
      request: {
        params: [],
        query: [],
        body: undefined
      },
      responses: [
        { status: 200, description: 'Success', schema: 'Note[]' },
        { status: 401, description: 'Unauthorized' }
      ],
      authentication: 'bearer',
      authorization: ['user'],
      rateLimit: { requests: 100, window: '1m' },
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ],
  businessRules: [
    {
      ruleId: 'BR-0001',
      name: 'Note Ownership',
      description: 'Users can only access their own notes',
      domain: 'notes',
      logic: 'Filter notes by userId on all queries',
      triggers: ['GET /notes', 'GET /notes/:id', 'PUT /notes/:id', 'DELETE /notes/:id'],
      exceptions: ['Admin users can access all notes'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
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
  testSpecifications: [
    {
      testId: 'TS-0001',
      name: 'Notes List API Returns 200',
      type: 'integration',
      target: 'GET /notes',
      requirementIds: ['REQ-001'],
      taskIds: ['T-001'],
      description: 'Verify the notes list endpoint returns a 200 status with valid JSON',
      steps: ['Send GET /notes with valid auth', 'Assert status 200', 'Assert response is array'],
      expectedResult: '200 OK with array of notes',
      priority: 'P0'
    }
  ],
  decisions: [
    {
      decisionId: 'DEC-0001',
      title: 'Use MongoDB for persistence',
      context: 'Need a flexible document store for notes',
      decision: 'Selected MongoDB with Mongoose ODM',
      alternatives: [
        { option: 'PostgreSQL', rationale: 'Relational but requires schema migrations' }
      ],
      implications: ['Team needs MongoDB familiarity'],
      status: 'accepted',
      relatedIds: ['ENT-0001']
    }
  ],
  blockers: [
    {
      blockerId: 'BLK-0001',
      title: 'Missing authentication design',
      description: 'Auth strategy not yet finalized',
      severity: 'high',
      affectedTaskIds: ['T-001'],
      affectedRequirementIds: ['REQ-001'],
      status: 'open',
      resolution: undefined,
      resolvedAt: undefined
    }
  ],
  unknowns: [
    {
      unknownId: 'UNK-0001',
      topic: 'Real-time sync',
      question: 'Should notes support real-time collaboration?',
      impact: 'medium',
      suggestedInvestigation: 'Review competitor features and user demand',
      relatedFindingIds: [],
      relatedRequirementIds: []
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
  },
  generation: {
    generatedAt: new Date().toISOString(),
    generatorVersion: '1.0.0',
    inputFingerprint: 'a'.repeat(64),
    reaVersion: '6.9.0',
    evidenceVersion: '1.0.0',
    findingVersion: '1.0.0',
    schemaVersion: '1.0.0',
    aiProvider: null,
    aiModel: null,
    deterministic: true,
    durationMs: 150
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

// Test 9b: New DetectedFormat values are valid
const newFormats = [
  'android_apk',
  'java_jar',
  'windows_pe',
  'debian_package',
  'macos_dmg',
  'macos_app_bundle'
];
for (const fmt of newFormats) {
  const artifactWithNewFormat = {
    ...validArtifact,
    detectedFormat: fmt
  };
  const res = SourceArtifactSchema.safeParse(artifactWithNewFormat);
  assert.strictEqual(res.success, true, `New format "${fmt}" must be accepted`);
}
console.log('✓ Test 9b: New DetectedFormat values accepted');

// Test 9c: SourceArtifactSchema Phase 11 zero-retention purged state validation
const purgedArtifact = {
  id: 'art-002',
  projectId: 'proj-123',
  ownerId: 'user-456',
  originalFilename: 'app-release.apk',
  sizeBytes: 52428800,
  sha256: 'b'.repeat(64),
  detectedFormat: 'android_apk',
  status: 'validated',
  storageState: 'purged',
  purgedAt: new Date().toISOString(),
  retentionPolicy: 'zero_retention',
  attestation: validAttestation
  // storagePath omitted (purged)
};
const purgedRes = SourceArtifactSchema.safeParse(purgedArtifact);
assert.strictEqual(purgedRes.success, true, 'Purged SourceArtifact without storagePath must pass');
if (purgedRes.success) {
  assert.strictEqual(purgedRes.data.storageState, 'purged');
  assert.strictEqual(purgedRes.data.storagePath, undefined);
  assert.ok(purgedRes.data.purgedAt instanceof Date);
  assert.strictEqual(purgedRes.data.retentionPolicy, 'zero_retention');
}

const invalidStorageStateArtifact = {
  ...purgedArtifact,
  storageState: 'non_existent_state'
};
assert.strictEqual(SourceArtifactSchema.safeParse(invalidStorageStateArtifact).success, false, 'Invalid storageState must fail');
console.log('✓ Test 9c: Zero-retention purged artifact schema validation passed');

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

// Test 11: FeatureSchema validation
const validFeature = {
  featureId: 'FEAT-0001',
  title: 'User Login',
  description: 'User can authenticate with email and password',
  category: 'security',
  priority: 'P0',
  sourceFindingIds: ['F-001'],
  epistemicStatus: 'observed',
  acceptanceCriteria: ['Login form validates', 'JWT token issued on success'],
  relatedRequirementIds: ['REQ-001']
};
assert.strictEqual(FeatureSchema.safeParse(validFeature).success, true, 'Valid Feature must pass');

const invalidFeature = {
  ...validFeature,
  featureId: 'INVALID'
};
assert.strictEqual(FeatureSchema.safeParse(invalidFeature).success, false, 'Invalid featureId must fail');
console.log('✓ Test 11: Feature schema validation passed');

// Test 12: ScreenSpecSchema validation
const validScreen = {
  screenId: 'SCR-0001',
  name: 'Login Screen',
  description: 'User authentication screen',
  route: '/login',
  componentName: 'LoginScreen',
  epistemicStatus: 'proposed',
  sourceFindingIds: ['F-001'],
  uiElements: [
    { elementId: 'EL-001', type: 'input', label: 'Email', validation: ['required', 'email'] },
    { elementId: 'EL-002', type: 'input', label: 'Password', validation: ['required', 'min:8'] },
    { elementId: 'EL-003', type: 'button', label: 'Login', validation: ['submits form'] }
  ],
  navigation: [
    { from: '/login', to: '/dashboard', trigger: 'successful login' }
  ],
  states: [
    { stateId: 'ST-001', name: 'Idle', description: 'Waiting for input' },
    { stateId: 'ST-002', name: 'Loading', description: 'Authenticating' },
    { stateId: 'ST-003', name: 'Error', description: 'Invalid credentials' }
  ]
};
assert.strictEqual(ScreenSpecSchema.safeParse(validScreen).success, true, 'Valid ScreenSpec must pass');
console.log('✓ Test 12: ScreenSpec schema validation passed');

// Test 13: UserWorkflowSchema validation
const validWorkflow = {
  workflowId: 'WF-0001',
  name: 'User Login Flow',
  description: 'User authenticates and reaches dashboard',
  actor: 'user',
  steps: [
    { stepId: 'STEP-001', description: 'User enters credentials', screenId: 'SCR-0001', expectedOutcome: 'Form submitted' },
    { stepId: 'STEP-002', description: 'System validates credentials', apiCall: 'POST /auth/login', expectedOutcome: 'JWT returned' },
    { stepId: 'STEP-003', description: 'User redirected to dashboard', screenId: 'SCR-0002', expectedOutcome: 'Dashboard visible' }
  ],
  preconditions: ['User has account'],
  postconditions: ['User authenticated', 'Session established'],
  epistemicStatus: 'proposed',
  sourceFindingIds: ['F-001']
};
assert.strictEqual(UserWorkflowSchema.safeParse(validWorkflow).success, true, 'Valid UserWorkflow must pass');
console.log('✓ Test 13: UserWorkflow schema validation passed');

// Test 14: ArchitectureComponentSchema validation
const validArch = {
  componentId: 'ARCH-0001',
  name: 'Auth Service',
  type: 'backend',
  responsibility: 'Handles authentication and token issuance',
  technology: 'NestJS',
  interfaces: [
    { name: 'POST /auth/login', protocol: 'HTTP', contract: 'API-0001' },
    { name: 'POST /auth/refresh', protocol: 'HTTP', contract: 'API-0002' }
  ],
  dependsOn: [],
  epistemicStatus: 'proposed',
  sourceFindingIds: []
};
assert.strictEqual(ArchitectureComponentSchema.safeParse(validArch).success, true, 'Valid ArchitectureComponent must pass');
console.log('✓ Test 14: ArchitectureComponent schema validation passed');

// Test 15: DatabaseEntitySchema validation
const validEntity = {
  entityId: 'ENT-0001',
  name: 'User',
  description: 'Application user',
  attributes: [
    { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
    { name: 'email', type: 'string', required: true, description: 'User email' },
    { name: 'passwordHash', type: 'string', required: true, description: 'Hashed password' }
  ],
  relationships: [
    { type: 'one-to-many', targetEntityId: 'ENT-0002', description: 'User has many notes' }
  ],
  indexes: ['email'],
  epistemicStatus: 'proposed',
  sourceFindingIds: []
};
assert.strictEqual(DatabaseEntitySchema.safeParse(validEntity).success, true, 'Valid DatabaseEntity must pass');
console.log('✓ Test 15: DatabaseEntity schema validation passed');

// Test 16: APIContractSchema validation
const validApiContract = {
  contractId: 'API-0001',
  method: 'POST',
  path: '/auth/login',
  summary: 'User login',
  request: {
    params: [],
    query: [],
    body: { schema: 'LoginRequest', example: '{"email":"user@example.com","password":"secret"}' }
  },
  responses: [
    { status: 200, description: 'Success', schema: 'AuthResponse' },
    { status: 401, description: 'Invalid credentials' }
  ],
  authentication: 'none',
  authorization: [],
  rateLimit: { requests: 10, window: '1m' },
  epistemicStatus: 'proposed',
  sourceFindingIds: []
};
assert.strictEqual(APIContractSchema.safeParse(validApiContract).success, true, 'Valid APIContract must pass');
console.log('✓ Test 16: APIContract schema validation passed');

// Test 17: BusinessRuleSchema validation
const validBizRule = {
  ruleId: 'BR-0001',
  name: 'Password Complexity',
  description: 'Passwords must meet minimum complexity requirements',
  domain: 'auth',
  logic: 'Length >= 8, contains uppercase, lowercase, number, special char',
  triggers: ['POST /auth/register', 'POST /auth/reset-password'],
  exceptions: ['SSO login bypasses local password policy'],
  epistemicStatus: 'proposed',
  sourceFindingIds: []
};
assert.strictEqual(BusinessRuleSchema.safeParse(validBizRule).success, true, 'Valid BusinessRule must pass');
console.log('✓ Test 17: BusinessRule schema validation passed');

// Test 18: TestSpecificationSchema validation
const validTestSpec = {
  testId: 'TS-0001',
  name: 'Login Returns JWT',
  type: 'integration',
  target: 'POST /auth/login',
  requirementIds: ['REQ-001'],
  taskIds: ['T-001'],
  description: 'Verify successful login returns a valid JWT',
  steps: ['POST valid credentials', 'Assert 200', 'Assert JWT in response', 'Decode and validate JWT claims'],
  expectedResult: '200 with valid JWT containing userId and roles',
  testData: { setup: 'Create test user', teardown: 'Delete test user' },
  priority: 'P0'
};
assert.strictEqual(TestSpecificationSchema.safeParse(validTestSpec).success, true, 'Valid TestSpecification must pass');
console.log('✓ Test 18: TestSpecification schema validation passed');

// Test 19: DecisionSchema validation
const validDecision = {
  decisionId: 'DEC-0001',
  title: 'Use JWT for auth',
  context: 'Need stateless authentication for scalable backend',
  decision: 'Adopt JWT with short expiry and refresh tokens',
  alternatives: [
    { option: 'Session cookies', rationale: 'Simpler but requires sticky sessions' }
  ],
  implications: ['Token refresh logic needed', 'Revocation requires denylist or short expiry'],
  status: 'accepted',
  relatedIds: ['ARCH-0001', 'API-0001']
};
assert.strictEqual(DecisionSchema.safeParse(validDecision).success, true, 'Valid Decision must pass');
console.log('✓ Test 19: Decision schema validation passed');

// Test 20: BlockerSchema validation
const validBlocker = {
  blockerId: 'BLK-0001',
  title: 'Third-party API rate limits',
  description: 'External payment provider has strict rate limits',
  severity: 'high',
  affectedTaskIds: ['T-005'],
  affectedRequirementIds: ['REQ-010'],
  status: 'open',
  resolution: undefined,
  resolvedAt: undefined
};
assert.strictEqual(BlockerSchema.safeParse(validBlocker).success, true, 'Valid Blocker must pass');
console.log('✓ Test 20: Blocker schema validation passed');

// Test 21: UnknownSchema validation
const validUnknown = {
  unknownId: 'UNK-0001',
  topic: 'Offline support',
  question: 'Should the app work offline with local-first sync?',
  impact: 'high',
  suggestedInvestigation: 'Research PWA patterns and IndexedDB limits',
  relatedFindingIds: [],
  relatedRequirementIds: []
};
assert.strictEqual(UnknownSchema.safeParse(validUnknown).success, true, 'Valid Unknown must pass');
console.log('✓ Test 21: Unknown schema validation passed');

// Test 22: PhaseSchema validation
const validPhase = {
  id: 'P1',
  name: 'Foundation',
  description: 'Core infrastructure and auth',
  dependsOn: [],
  exitCriteria: ['Auth working', 'Database connected', 'CI passing']
};
assert.strictEqual(PhaseSchema.safeParse(validPhase).success, true, 'Valid Phase must pass');

const invalidPhase = {
  ...validPhase,
  id: 'INVALID'
};
assert.strictEqual(PhaseSchema.safeParse(invalidPhase).success, false, 'Invalid phase id must fail');
console.log('✓ Test 22: Phase schema validation passed');

// Test 23: GapSchema validation
const validGap = {
  id: 'G-001',
  description: 'Original app lacks authentication',
  severity: 'medium'
};
assert.strictEqual(GapSchema.safeParse(validGap).success, true, 'Valid Gap must pass');

const invalidGap = {
  ...validGap,
  id: 'INVALID'
};
assert.strictEqual(GapSchema.safeParse(invalidGap).success, false, 'Invalid gap id must fail');
console.log('✓ Test 23: Gap schema validation passed');

// Test 24: GenerationMetadataSchema validation
const validGenMeta = {
  generatedAt: new Date().toISOString(),
  generatorVersion: '1.0.0',
  inputFingerprint: 'a'.repeat(64),
  reaVersion: '6.9.0',
  evidenceVersion: '1.0.0',
  findingVersion: '1.0.0',
  schemaVersion: '1.0.0',
  aiProvider: null,
  aiModel: null,
  deterministic: true,
  durationMs: 150
};
assert.strictEqual(GenerationMetadataSchema.safeParse(validGenMeta).success, true, 'Valid GenerationMetadata must pass');
console.log('✓ Test 24: GenerationMetadata schema validation passed');

// Test 25: Observed finding with missing evidence reference must fail blueprint validation
const bpMissingEvidence = {
  ...validBlueprint,
  findings: [
    {
      findingId: 'F-003',
      category: 'feature',
      title: 'Ghost Feature',
      statement: 'Feature with no evidence',
      epistemicStatus: 'observed',
      confidence: 0.9,
      confidenceBasis: 'Wishful thinking',
      evidenceIds: ['EV-9999'], // Non-existent evidence!
      limitations: []
    }
  ]
};
const missingEvResult = BlueprintSchema.safeParse(bpMissingEvidence);
assert.strictEqual(missingEvResult.success, false, 'Blueprint with observed finding referencing missing evidence must fail');
assert.ok(
  missingEvResult.error.issues.some((i) => i.message.includes('unknown evidenceId')),
  'Expected unknown evidenceId error'
);
console.log('✓ Test 25: Blueprint rejects observed finding with missing evidence reference');

console.log('ALL @reforge/contracts TESTS PASSED SUCCESSFULLY (25/25).');