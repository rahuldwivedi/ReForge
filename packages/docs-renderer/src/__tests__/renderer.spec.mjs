import assert from 'node:assert';
import { renderAllDocuments } from '../../dist/index.js';
import { BlueprintSchema } from '@reforge/contracts';

console.log('Running @reforge/docs-renderer test suite...');

// Create a minimal valid blueprint for testing
const testBlueprint = {
  schemaVersion: '1.0.0',
  blueprintId: 'BP-0001',
  project: {
    name: 'Test App',
    description: 'A test application',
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
      findingId: 'F-0001',
      category: 'feature',
      title: 'Notes Listing',
      statement: 'Application exposes notes listing functionality',
      epistemicStatus: 'observed',
      confidence: 1.0,
      confidenceBasis: 'Observed in source',
      evidenceIds: ['EV-0001'],
      limitations: []
    },
    {
      findingId: 'F-0002',
      category: 'api',
      title: 'IPC Channel: notes:list',
      statement: 'IPC channel for notes listing',
      epistemicStatus: 'observed',
      confidence: 1.0,
      confidenceBasis: 'Observed in source',
      evidenceIds: ['EV-0002'],
      limitations: []
    }
  ],
  evidence: [
    {
      evidenceId: 'EV-0001',
      sourceArtifactId: 'art-001',
      sourceLocator: { filePath: 'main.js', symbol: 'notes:list', startOffset: 10, endOffset: 20 },
      observationType: 'ipc_channel',
      tool: 'REA',
      toolVersion: '6.9.0',
      digest: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
      dataSnippet: 'ipcMain.handle("notes:list", ...)',
      limitations: []
    },
    {
      evidenceId: 'EV-0002',
      sourceArtifactId: 'art-001',
      sourceLocator: { filePath: 'main.js', symbol: 'notes:list', startOffset: 10, endOffset: 20 },
      observationType: 'ipc_channel',
      tool: 'REA',
      toolVersion: '6.9.0',
      digest: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
      dataSnippet: 'ipcMain.handle("notes:list", ...)',
      limitations: []
    }
  ],
  features: [
    {
      featureId: 'FEAT-0001',
      title: 'Notes Listing',
      description: 'User can view list of notes',
      category: 'ui',
      priority: 'P0',
      sourceFindingIds: ['F-0001'],
      epistemicStatus: 'observed',
      acceptanceCriteria: ['List renders', 'Shows note titles'],
      relatedRequirementIds: ['REQ-0001']
    }
  ],
  requirements: [
    {
      requirementId: 'REQ-0001',
      title: 'List Notes',
      statement: 'System shall display a list of notes',
      sourceFindingIds: ['F-0001'],
      priority: 'P0',
      acceptanceCriteria: ['Returns array of notes', 'Includes title and content'],
      epistemicStatus: 'observed'
    }
  ],
  screenSpecs: [
    {
      screenId: 'SCR-0001',
      name: 'Notes List Screen',
      description: 'Displays all notes',
      route: '/notes',
      componentName: 'NotesListScreen',
      epistemicStatus: 'proposed',
      sourceFindingIds: ['F-0001'],
      uiElements: [
        { elementId: 'EL-001', type: 'list', label: 'Notes List', validation: ['Renders'] }
      ],
      navigation: [
        { from: '/notes', to: '/notes/:id', trigger: 'click note' }
      ],
      states: [
        { stateId: 'ST-001', name: 'Loading', description: 'Loading notes' },
        { stateId: 'ST-002', name: 'Loaded', description: 'Notes displayed' }
      ]
    }
  ],
  userWorkflows: [
    {
      workflowId: 'WF-0001',
      name: 'View Notes',
      description: 'User views list of notes',
      actor: 'user',
      steps: [
        { stepId: 'STEP-001', description: 'Open notes screen', screenId: 'SCR-0001', expectedOutcome: 'List displayed' }
      ],
      preconditions: ['Authenticated'],
      postconditions: ['Notes visible'],
      epistemicStatus: 'proposed',
      sourceFindingIds: ['F-0001']
    }
  ],
  architecture: [
    {
      componentId: 'ARCH-0001',
      name: 'Frontend',
      type: 'frontend',
      responsibility: 'User interface',
      technology: 'React',
      interfaces: [{ name: 'API Client', protocol: 'HTTP', contract: 'API-0001' }],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    },
    {
      componentId: 'ARCH-0002',
      name: 'Backend',
      type: 'backend',
      responsibility: 'API and business logic',
      technology: 'NestJS',
      interfaces: [{ name: 'REST API', protocol: 'HTTP', contract: 'API-0001' }],
      dependsOn: ['ARCH-0001'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ],
  databaseDesign: [
    {
      entityId: 'ENT-0001',
      name: 'Note',
      description: 'A note entity',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique ID' },
        { name: 'title', type: 'string', required: true, description: 'Note title' }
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
      summary: 'List notes',
      request: { params: [], query: [], body: undefined },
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
      description: 'Users only see their own notes',
      domain: 'notes',
      logic: 'Filter by userId',
      triggers: ['GET /notes'],
      exceptions: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ],
  phases: [
    {
      id: 'P1',
      name: 'Foundation',
      description: 'Setup project',
      dependsOn: [],
      exitCriteria: ['Project builds']
    },
    {
      id: 'P2',
      name: 'Core Features',
      description: 'Implement features',
      dependsOn: ['P1'],
      exitCriteria: ['Features work']
    }
  ],
  tasks: [
    {
      taskId: 'T-0001',
      phaseId: 'P1',
      title: 'Initialize project',
      description: 'Set up repo and CI',
      requirementIds: [],
      dependsOn: [],
      acceptanceCriteria: ['Builds pass'],
      status: 'not_started',
      executionOrder: 1
    },
    {
      taskId: 'T-0002',
      phaseId: 'P2',
      title: 'Implement notes list',
      description: 'Build notes API and UI',
      requirementIds: ['REQ-0001'],
      dependsOn: ['T-0001'],
      acceptanceCriteria: ['API returns notes', 'UI displays list'],
      status: 'not_started',
      executionOrder: 2
    }
  ],
  testSpecifications: [
    {
      testId: 'TS-0001',
      name: 'Notes API Test',
      type: 'integration',
      target: 'GET /notes',
      requirementIds: ['REQ-0001'],
      taskIds: ['T-0002'],
      description: 'Test notes endpoint',
      steps: ['Call GET /notes', 'Assert 200', 'Assert array'],
      expectedResult: '200 with notes array',
      priority: 'P0'
    }
  ],
  decisions: [
    {
      decisionId: 'DEC-0001',
      title: 'Use React',
      context: 'Need frontend framework',
      decision: 'React with TypeScript',
      alternatives: [{ option: 'Vue', rationale: 'Alternative' }],
      implications: ['Team needs React skills'],
      status: 'proposed',
      relatedIds: ['ARCH-0001']
    }
  ],
  blockers: [
    {
      blockerId: 'BLK-0001',
      title: 'Missing auth design',
      description: 'Auth not finalized',
      severity: 'high',
      affectedTaskIds: ['T-0002'],
      affectedRequirementIds: ['REQ-0001'],
      status: 'open',
      resolution: undefined,
      resolvedAt: undefined
    }
  ],
  unknowns: [
    {
      unknownId: 'UNK-0001',
      topic: 'Real-time sync',
      question: 'Should notes sync in real-time?',
      impact: 'medium',
      suggestedInvestigation: 'Research WebSocket options',
      relatedFindingIds: [],
      relatedRequirementIds: []
    }
  ],
  gaps: [
    {
      id: 'G-0001',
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
    durationMs: 100
  }
};

// Validate blueprint
const validation = BlueprintSchema.safeParse(testBlueprint);
assert.strictEqual(validation.success, true, 'Test blueprint must be valid');

// Render all documents
const docs = renderAllDocuments(testBlueprint);

// Test 1: Check all expected documents are generated
const expectedPaths = [
  'README.md',
  '00-START-HERE/HOW-TO-USE.md',
  '00-START-HERE/FIRST-PROMPT.md',
  '01-ANALYSIS/APP-ANALYSIS.md',
  '01-ANALYSIS/FEATURE-INVENTORY.md',
  '01-ANALYSIS/SCREEN-INVENTORY.md',
  '01-ANALYSIS/USER-FLOWS.md',
  '01-ANALYSIS/EVIDENCE-REGISTER.md',
  '01-ANALYSIS/UNKNOWNS-AND-ASSUMPTIONS.md',
  '02-REQUIREMENTS/PRD.md',
  '02-REQUIREMENTS/FUNCTIONAL-REQUIREMENTS.md',
  '02-REQUIREMENTS/NON-FUNCTIONAL-REQUIREMENTS.md',
  '02-REQUIREMENTS/ROLES-AND-PERMISSIONS.md',
  '03-UI-UX/SCREEN-SPECIFICATIONS.md',
  '03-UI-UX/NAVIGATION.md',
  '03-UI-UX/DESIGN-SYSTEM.md',
  '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md',
  '04-ARCHITECTURE/DATABASE-SCHEMA.md',
  '04-ARCHITECTURE/API-CONTRACTS.md',
  '04-ARCHITECTURE/INTEGRATIONS.md',
  '04-ARCHITECTURE/SECURITY-ARCHITECTURE.md',
  '06-ROADMAP/ROADMAP.md',
  '06-ROADMAP/PHASES.md',
  '06-ROADMAP/TASK-BREAKDOWN.md',
  '06-ROADMAP/DEPENDENCIES.md',
  '07-PROGRESS/PROGRESS_TRACKER.md',
  '07-PROGRESS/DECISIONS.md',
  '07-PROGRESS/BLOCKERS.md',
  '08-TESTING/ACCEPTANCE-CRITERIA.md',
  '08-TESTING/TEST-PLAN.md',
  '09-AGENT-HANDOFF/AGENTS.md',
  '09-AGENT-HANDOFF/CLAUDE.md',
  '09-AGENT-HANDOFF/PHASE-PROMPTS.md',
  '09-AGENT-HANDOFF/IMPLEMENTATION-RULES.md'
];

for (const expectedPath of expectedPaths) {
  const doc = docs.find(d => d.path === expectedPath);
  assert.ok(doc, `Document ${expectedPath} should be generated`);
  assert.ok(doc.content.length > 0, `Document ${expectedPath} should not be empty`);
}
console.log('✓ Test 1: All expected documents generated (' + expectedPaths.length + ' documents)');

// Test 2: Check README contains key elements
const readmeDoc = docs.find(d => d.path === 'README.md');
assert.ok(readmeDoc, 'README.md should exist');
const readme = readmeDoc.content;
assert.ok(readme.includes('Test App'), 'README should contain project name');
assert.ok(readme.includes('Development Blueprint'), 'README should contain blueprint title');
assert.ok(readme.includes('Phased Roadmap'), 'README should contain roadmap');
console.log('✓ Test 2: README contains key elements');

// Test 3: Check FIRST-PROMPT contains agent instructions
const firstPromptDoc = docs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(firstPromptDoc, 'FIRST-PROMPT.md should exist');
const firstPrompt = firstPromptDoc.content;
assert.ok(firstPrompt.includes('First Prompt for AI Coding Agent'), 'First prompt should contain header');
assert.ok(firstPrompt.includes('Phase 1 Tasks'), 'First prompt should list phase 1 tasks');
assert.ok(firstPrompt.includes('Read `README.md`, `09-AGENT-HANDOFF/AGENTS.md`'), 'First prompt must contain exact verifiable paths');
assert.ok(firstPrompt.includes('`08-TESTING/TEST-PLAN.md`'), 'First prompt must reference TEST-PLAN.md');
assert.ok(!firstPrompt.includes('00-START-HERE/README.md'), 'First prompt must not contain broken 00-START-HERE/README.md path');
console.log('✓ Test 3: FIRST-PROMPT contains agent instructions and valid verifiable document paths');

// Test 4: Check evidence register
const evidenceRegDoc = docs.find(d => d.path === '01-ANALYSIS/EVIDENCE-REGISTER.md');
assert.ok(evidenceRegDoc, 'Evidence register should exist');
const evidenceReg = evidenceRegDoc.content;
assert.ok(evidenceReg.includes('EV-0001'), 'Evidence register should contain evidence IDs');
assert.ok(evidenceReg.includes('ipc_channel'), 'Evidence register should contain observation type');
console.log('✓ Test 4: Evidence register contains evidence records');

// Test 5: Check requirements document
const funcReqDoc = docs.find(d => d.path === '02-REQUIREMENTS/FUNCTIONAL-REQUIREMENTS.md');
assert.ok(funcReqDoc, 'Functional requirements should exist');
const funcReq = funcReqDoc.content;
assert.ok(funcReq.includes('REQ-0001'), 'Functional requirements should contain requirement IDs');
assert.ok(funcReq.includes('Acceptance Criteria'), 'Should contain acceptance criteria');
console.log('✓ Test 5: Functional requirements document complete');

// Test 6: Check screen specifications
const screenSpecDoc = docs.find(d => d.path === '03-UI-UX/SCREEN-SPECIFICATIONS.md');
assert.ok(screenSpecDoc, 'Screen specs should exist');
const screenSpec = screenSpecDoc.content;
assert.ok(screenSpec.includes('SCR-0001'), 'Screen specs should contain screen IDs');
assert.ok(screenSpec.includes('UI Elements'), 'Should contain UI elements');
console.log('✓ Test 6: Screen specifications complete');

// Test 7: Check architecture document
const archDoc = docs.find(d => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
assert.ok(archDoc, 'Architecture should exist');
const arch = archDoc.content;
assert.ok(arch.includes('ARCH-0001'), 'Architecture should contain component IDs');
assert.ok(arch.includes('frontend'), 'Should contain frontend component');
assert.ok(arch.includes('backend'), 'Should contain backend component');
console.log('✓ Test 7: Architecture document complete');

// Test 8: Check database schema
const dbSchemaDoc = docs.find(d => d.path === '04-ARCHITECTURE/DATABASE-SCHEMA.md');
assert.ok(dbSchemaDoc, 'Database schema should exist');
const dbSchema = dbSchemaDoc.content;
assert.ok(dbSchema.includes('ENT-0001'), 'Database schema should contain entity IDs');
assert.ok(dbSchema.includes('Attributes'), 'Should contain attributes table');
console.log('✓ Test 8: Database schema complete');

// Test 9: Check API contracts
const apiContractsDoc = docs.find(d => d.path === '04-ARCHITECTURE/API-CONTRACTS.md');
assert.ok(apiContractsDoc, 'API contracts should exist');
const apiContracts = apiContractsDoc.content;
assert.ok(apiContracts.includes('API-0001'), 'API contracts should contain contract IDs');
assert.ok(apiContracts.includes('GET /notes'), 'Should contain endpoint');
console.log('✓ Test 9: API contracts complete');

// Test 10: Check roadmap
const roadmapDoc = docs.find(d => d.path === '06-ROADMAP/ROADMAP.md');
assert.ok(roadmapDoc, 'Roadmap should exist');
const roadmap = roadmapDoc.content;
assert.ok(roadmap.includes('P1'), 'Roadmap should contain phases');
assert.ok(roadmap.includes('T-0001'), 'Roadmap should contain tasks');
console.log('✓ Test 10: Roadmap complete');

// Test 11: Check progress tracker
const progressDoc = docs.find(d => d.path === '07-PROGRESS/PROGRESS_TRACKER.md');
assert.ok(progressDoc, 'Progress tracker should exist');
const progress = progressDoc.content;
assert.ok(progress.includes('Progress Tracker'), 'Progress tracker should have header');
assert.ok(progress.includes('T-0001'), 'Should list tasks');
console.log('✓ Test 11: Progress tracker complete');

// Test 12: Check agent handoff
const agentsDoc = docs.find(d => d.path === '09-AGENT-HANDOFF/AGENTS.md');
assert.ok(agentsDoc, 'AGENTS.md should exist');
const agents = agentsDoc.content;
assert.ok(agents.includes('Instructions for All Coding Agents'), 'AGENTS.md should have instructions');
assert.ok(agents.includes('Workflow'), 'Should contain workflow');
console.log('✓ Test 12: Agent handoff complete');

// Test 13: Verify markdown is well-formed (no broken tables, etc.)
for (const doc of docs) {
  // Check for basic markdown validity
  const lines = doc.content.split('\n');
  let inCodeBlock = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) inCodeBlock = !inCodeBlock;
    if (!inCodeBlock && line.includes('|') && line.trim().startsWith('|')) {
      // Table row - should have matching pipes
      const pipeCount = (line.match(/\|/g) || []).length;
      assert.ok(pipeCount >= 2, `Table row in ${doc.path} should have at least 2 pipes`);
    }
  }
}
console.log('✓ Test 13: All documents have valid markdown structure');

// Test 14: Deterministic output
const docs2 = renderAllDocuments(testBlueprint);
for (const doc of docs) {
  const doc2 = docs2.find(d => d.path === doc.path);
  assert.ok(doc2, `Document ${doc.path} should exist in second render`);
  assert.strictEqual(doc.content, doc2.content, `Document ${doc.path} should be deterministic`);
}
console.log('✓ Test 14: Output is deterministic');

// Test 15: Check for epistemic status labeling
const analysisDoc = docs.find(d => d.path === '01-ANALYSIS/APP-ANALYSIS.md');
assert.ok(analysisDoc, 'Analysis document should exist');
const analysis = analysisDoc.content;
assert.ok(analysis.includes('[observed]'), 'Analysis should show epistemic status');
console.log('✓ Test 15: Epistemic status labeling present');

// Test 16: RESOLVED-GAPS-AND-RECOMMENDATIONS.md validation
const gapsDoc = docs.find(d => d.path === '01-ANALYSIS/RESOLVED-GAPS-AND-RECOMMENDATIONS.md');
assert.ok(gapsDoc, 'RESOLVED-GAPS-AND-RECOMMENDATIONS document should exist in 01-ANALYSIS/');
assert.ok(gapsDoc.content.includes('Resolved Gaps & Architecture Risk Advisory'), 'Gaps doc should have proper title');
assert.ok(gapsDoc.content.includes('proposed'), 'Gaps doc recommendations must be strictly proposed');
const rootGapsDoc = docs.find(d => d.path === 'RESOLVED-GAPS-AND-RECOMMENDATIONS.md');
assert.strictEqual(rootGapsDoc, undefined, 'Duplicate root RESOLVED-GAPS-AND-RECOMMENDATIONS.md must be removed');
console.log('✓ Test 16: Resolved Gaps & Risk Advisory document generated with epistemic boundaries and canonical path');

// Test 17: SYSTEM-ARCHITECTURE.md Mermaid diagrams validation
const t17ArchDoc = docs.find(d => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
assert.ok(t17ArchDoc, 'System architecture doc must exist');
assert.ok(t17ArchDoc.content.includes('flowchart TD'), 'Architecture doc must contain Mermaid flowchart');
assert.ok(t17ArchDoc.content.includes('sequenceDiagram'), 'Architecture doc must contain Mermaid sequence diagram');
assert.ok(t17ArchDoc.content.includes('Legacy-to-Modern Architecture Translation Rationale'), 'Architecture doc must contain translation rationale');
console.log('✓ Test 17: System Architecture contains full Mermaid topology and sequence flow');

// Test 18: DATABASE-SCHEMA.md Mermaid ER & DDL validation
const t18DbDoc = docs.find(d => d.path === '04-ARCHITECTURE/DATABASE-SCHEMA.md');
assert.ok(t18DbDoc, 'Database schema doc must exist');
assert.ok(t18DbDoc.content.includes('erDiagram'), 'Database doc must contain Mermaid erDiagram');
assert.ok(t18DbDoc.content.includes('CREATE TABLE'), 'Database doc must contain PostgreSQL DDL');
assert.ok(t18DbDoc.content.includes('Schema'), 'Database doc must contain Mongoose/Document schema');

// Verify PostgreSQL DDL deduplication: exactly one id UUID PRIMARY KEY, exactly one created_at, zero duplicate column declarations
const createTableMatch = t18DbDoc.content.match(/CREATE TABLE IF NOT EXISTS note \(([\s\S]*?)\);/);
assert.ok(createTableMatch, 'Must find CREATE TABLE statement for note');
const tableBody = createTableMatch[1];
const idPrimaryMatches = tableBody.match(/id UUID PRIMARY KEY/g) || [];
assert.strictEqual(idPrimaryMatches.length, 1, 'PostgreSQL DDL must contain exactly one id UUID PRIMARY KEY');
assert.ok(!tableBody.includes('id VARCHAR'), 'PostgreSQL DDL must not contain duplicate id VARCHAR column');
const createdAtMatches = tableBody.match(/created_at TIMESTAMPTZ/g) || [];
assert.strictEqual(createdAtMatches.length, 1, 'PostgreSQL DDL must contain exactly one created_at column');
const updatedAtMatches = tableBody.match(/updated_at TIMESTAMPTZ/g) || [];
assert.strictEqual(updatedAtMatches.length, 1, 'PostgreSQL DDL must contain exactly one updated_at column');

// Verify zero duplicate column declarations in any CREATE TABLE block
const allCreateTableBlocks = t18DbDoc.content.matchAll(/CREATE TABLE IF NOT EXISTS \w+ \(([\s\S]*?)\);/g);
for (const match of allCreateTableBlocks) {
  const lines = match[1].split('\n').map(l => l.trim()).filter(Boolean);
  const colNames = lines.map(l => l.split(/\s+/)[0].toLowerCase());
  const colSet = new Set();
  for (const col of colNames) {
    assert.ok(!colSet.has(col), `PostgreSQL DDL column "${col}" must not be duplicated`);
    colSet.add(col);
  }
}

console.log('✓ Test 18: Database Schema contains Mermaid ER diagram, clean deduplicated PostgreSQL DDL, and Mongoose schemas');

// Test 19: FIRST-PROMPT.md scaffolding & pinned dependencies validation
const promptInstructionsDoc = docs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(promptInstructionsDoc, 'First prompt doc must exist');
assert.ok(promptInstructionsDoc.content.includes('Pinned Dependencies & Tooling Versions'), 'First prompt must include pinned dependencies');
assert.ok(promptInstructionsDoc.content.includes('Target Repository Directory Structure'), 'First prompt must include directory structure');
console.log('✓ Test 19: First Prompt contains scaffolding instructions, pinned dependencies, and directory tree');

// Test 20: Dual-Perspective Document Rendering (FEATURE-INVENTORY.md & PRD.md)
const dualBp = {
  ...testBlueprint,
  features: [
    {
      featureId: 'FEAT-0001',
      title: 'CAP-0001: Notes Management Matrix',
      description: 'End-to-end management of user notes with real-time editing.',
      category: 'feature',
      priority: 'P0',
      sourceFindingIds: ['F-0001'],
      epistemicStatus: 'proposed',
      acceptanceCriteria: ['Given user is logged in, When note created, Then note is persisted'],
      relatedRequirementIds: ['REQ-0001'],
      humanOverview: 'Allows users to seamlessly create, edit, and organize notes with instant search.',
      agentSpec: {
        componentPath: 'client/src/features/notes/NotesEditor.tsx',
        stateModel: 'INoteEditorState',
        testCriteria: [
          'Given user inputs title, When save clicked, Then note saved to database',
          'Given network failure, When saving note, Then local offline draft is preserved'
        ]
      }
    }
  ],
  tasks: [
    {
      taskId: 'T-0001',
      phaseId: 'P1',
      title: 'Initialize project structure',
      description: 'Set up monorepo and dependencies',
      requirementIds: ['REQ-0001'],
      dependsOn: [],
      acceptanceCriteria: ['Build passes'],
      status: 'not_started',
      executionOrder: 1
    },
    {
      taskId: 'T-0002',
      phaseId: 'P1',
      title: 'Implement Permission ACCESS_ADSERVICES_AD_ID',
      description: 'Mock ad services permission',
      requirementIds: ['REQ-0001'],
      dependsOn: [],
      acceptanceCriteria: ['Dummy test'],
      status: 'not_started',
      executionOrder: 2
    }
  ]
};

const dualDocs = renderAllDocuments(dualBp);
const featInv = dualDocs.find(d => d.path === '01-ANALYSIS/FEATURE-INVENTORY.md');
assert.ok(featInv, 'FEATURE-INVENTORY.md must exist');
assert.ok(featInv.content.includes('> **Human Overview:** Allows users to seamlessly create'), 'Must include styled Human Overview');
assert.ok(featInv.content.includes('### Agent Specification & Contract'), 'Must include Agent Specification & Contract header');
assert.ok(featInv.content.includes('`client/src/features/notes/NotesEditor.tsx`'), 'Must include target component path');
assert.ok(featInv.content.includes('`INoteEditorState`'), 'Must include state model interface');

const prdDoc = dualDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
assert.ok(prdDoc, 'PRD.md must exist');
assert.ok(prdDoc.content.includes('> **Human Overview:**'), 'PRD must include Human Overview');
assert.ok(prdDoc.content.includes('### Agent Specification & Contract'), 'PRD must include Agent Specification & Contract');

const dualFirstPromptDoc = dualDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(!dualFirstPromptDoc.content.includes('Implement Permission ACCESS_ADSERVICES_AD_ID'), 'First prompt must filter out ACCESS_ADSERVICES boilerplate task');

console.log('✓ Test 20: Dual-Perspective Document Rendering & Boilerplate Task Exclusion passed');

// Test 21: README.md Executive Architecture (no task dump + documentation index)
assert.ok(!readme.includes('☐ T-0001'), 'README must not dump granular task checkboxes');
assert.ok(!readme.includes('✅ T-0001'), 'README must not dump granular task checkboxes');
assert.ok(readme.includes('Blueprint Documentation Index'), 'README must contain documentation index table');
assert.ok(readme.includes('Core Business Capabilities'), 'README must contain core business capabilities');
assert.ok(readme.includes('Target Modern Architecture'), 'README must contain target architecture overview');
console.log('✓ Test 21: README.md Executive Architecture & Task Dump Purge passed');

// Test 22: PRD.md User Personas & Domain User Journeys
assert.ok(prdDoc.content.includes('Target User Personas'), 'PRD must contain target user personas');
assert.ok(prdDoc.content.includes('User Journeys'), 'PRD must contain user journeys');
assert.ok(!prdDoc.content.includes('android.intent.action.BOOT_COMPLETED'), 'PRD must not leak raw Android intent actions as journeys');
console.log('✓ Test 22: PRD.md User Personas & Domain User Journeys passed');

// Test 23: Dynamic Stack Pinned Dependencies, Directory Structure & Architecture Components
const flutterGoBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'Flutter',
      backend: 'Go',
      database: 'PostgreSQL'
    }
  }
};

const flutterGoDocs = renderAllDocuments(flutterGoBp);
const flutterGoPrompt = flutterGoDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(flutterGoPrompt, 'FIRST-PROMPT.md must exist for Flutter+Go');
assert.ok(flutterGoPrompt.content.includes('Flutter'), 'Must include Flutter');
assert.ok(flutterGoPrompt.content.includes('^3.27.0'), 'Must include Flutter ^3.27.0');
assert.ok(flutterGoPrompt.content.includes('Dart'), 'Must include Dart');
assert.ok(flutterGoPrompt.content.includes('^3.6.0'), 'Must include Dart ^3.6.0');
assert.ok(flutterGoPrompt.content.includes('Go'), 'Must include Go');
assert.ok(flutterGoPrompt.content.includes('^1.23.0'), 'Must include Go ^1.23.0');
assert.ok(flutterGoPrompt.content.includes('PostgreSQL'), 'Must include PostgreSQL');
assert.ok(flutterGoPrompt.content.includes('^16.0'), 'Must include PostgreSQL ^16.0');
assert.ok(flutterGoPrompt.content.includes('main.dart'), 'Directory structure must include Flutter main.dart');
assert.ok(flutterGoPrompt.content.includes('main.go'), 'Directory structure must include Go main.go');

const flutterGoArch = flutterGoDocs.find(d => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
assert.ok(flutterGoArch, 'SYSTEM-ARCHITECTURE.md must exist');
assert.ok(flutterGoArch.content.includes('Flutter'), 'Components table must reflect targetStack frontend Flutter');
assert.ok(flutterGoArch.content.includes('Go'), 'Components table must reflect targetStack backend Go');
assert.ok(flutterGoArch.content.includes('PostgreSQL'), 'Components table must reflect targetStack database PostgreSQL');

// Spring Boot + React + MongoDB check
const springReactBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'React',
      backend: 'Spring Boot',
      database: 'MongoDB'
    }
  }
};
const springReactDocs = renderAllDocuments(springReactBp);
const springReactPrompt = springReactDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(springReactPrompt.content.includes('React'), 'Must include React');
assert.ok(springReactPrompt.content.includes('^19.0.0'), 'Must include React ^19.0.0');
assert.ok(springReactPrompt.content.includes('Vite'), 'Must include Vite');
assert.ok(springReactPrompt.content.includes('^6.2.0'), 'Must include Vite ^6.2.0');
assert.ok(springReactPrompt.content.includes('Spring Boot'), 'Must include Spring Boot');
assert.ok(springReactPrompt.content.includes('^3.4.0'), 'Must include Spring Boot ^3.4.0');
assert.ok(springReactPrompt.content.includes('Java'), 'Must include Java');
assert.ok(springReactPrompt.content.includes('21'), 'Must include Java 21');
assert.ok(springReactPrompt.content.includes('MongoDB'), 'Must include MongoDB');
assert.ok(springReactPrompt.content.includes('^7.0'), 'Must include MongoDB ^7.0');

// Kotlin / Android check
const androidBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'Kotlin / Android',
      backend: 'Android',
      database: 'Room SQLite'
    }
  }
};
const androidDocs = renderAllDocuments(androidBp);
const androidPrompt = androidDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(androidPrompt.content.includes('Kotlin'), 'Must include Kotlin');
assert.ok(androidPrompt.content.includes('^2.1.0'), 'Must include Kotlin ^2.1.0');
assert.ok(androidPrompt.content.includes('Jetpack Compose'), 'Must include Jetpack Compose');
assert.ok(androidPrompt.content.includes('^1.7.0'), 'Must include Jetpack Compose ^1.7.0');

console.log('✓ Test 23: Dynamic Stack Pinned Dependencies, Directory Structure & Architecture Components passed');

// Test 24: Binary Identity Collision Alert Banner
const mismatchBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    name: 'Messaging App'
  },
  generationOptions: {
    identityCheck: {
      declaredProjectName: 'Messaging App',
      detectedPackageId: 'com.aptoide.android.aptoidegames',
      detectedBinaryName: 'Aptoide App Store',
      isMismatch: true
    }
  }
};
const mismatchDocs = renderAllDocuments(mismatchBp);
const mismatchReadme = mismatchDocs.find(d => d.path === 'README.md');
const mismatchPrd = mismatchDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
const mismatchPrompt = mismatchDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(mismatchReadme.content.includes('Empirical Binary Identity Notice'), 'README must contain identity collision banner');
assert.ok(mismatchReadme.content.includes('com.aptoide.android.aptoidegames'), 'README must include detected package ID');
assert.ok(mismatchPrd.content.includes('Empirical Binary Identity Notice'), 'PRD must contain identity collision banner');
assert.ok(mismatchPrompt.content.includes('Empirical Binary Identity Notice'), 'FIRST-PROMPT must contain identity collision banner');
console.log('✓ Test 24: Binary Identity Collision Alert Banner properly injected into README, PRD, and FIRST-PROMPT');

// Test 25: False-Positive Identity Mismatch Suppression for Authenticator / Authentication App
const authAppBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    name: 'Authentication App'
  },
  evidence: [
    {
      evidenceId: 'EV-AUTH-01',
      sourceArtifactId: 'art-001',
      sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'android.permission.CAMERA' },
      observationType: 'manifest_permission',
      tool: 'REA',
      toolVersion: '6.9.0',
      digest: 'c1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
      dataSnippet: '<uses-permission android:name="android.permission.CAMERA"/>',
      limitations: []
    }
  ],
  generationOptions: {
    identityCheck: {
      declaredProjectName: 'Authentication App',
      detectedPackageId: 'com.google.android.apps.authenticator2',
      detectedBinaryName: 'Authenticator',
      isMismatch: false
    }
  }
};
const authDocs = renderAllDocuments(authAppBp);
const authReadme = authDocs.find(d => d.path === 'README.md');
const authPrd = authDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
assert.ok(!authReadme.content.includes('Empirical Binary Identity Notice'), 'Authentication App must not trigger false-positive identity notice');
assert.ok(!authPrd.content.includes('Empirical Binary Identity Notice'), 'PRD must not contain false-positive notice');
assert.ok(!authReadme.content.includes('android.permission'), 'Must never treat permission symbol as authentic package');
console.log('✓ Test 25: False-positive identity banner suppressed for authentic domain overlap and blacklisted permissions');

// Test 26: Stack-Native AGENTS.md & CLAUDE.md Coding Standards & Commands
const androidAgentsDoc = androidDocs.find(d => d.path === '09-AGENT-HANDOFF/AGENTS.md');
const androidClaudeDoc = androidDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(androidAgentsDoc.content.includes('Kotlin') || androidAgentsDoc.content.includes('Detekt'), 'Android AGENTS.md must include Kotlin/Detekt standards');
assert.ok(androidAgentsDoc.content.includes('Room SQLite') || androidAgentsDoc.content.includes('DataStore'), 'Android AGENTS.md must include Room/DataStore');
assert.ok(androidClaudeDoc.content.includes('./gradlew assembleDebug'), 'Android CLAUDE.md must include ./gradlew assembleDebug');
assert.ok(androidClaudeDoc.content.includes('./gradlew test'), 'Android CLAUDE.md must include ./gradlew test');
assert.ok(!androidClaudeDoc.content.includes('pnpm dev'), 'Android CLAUDE.md must not include pnpm dev');

const webAgentsDoc = mismatchDocs.find(d => d.path === '09-AGENT-HANDOFF/AGENTS.md');
const webClaudeDoc = mismatchDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(webAgentsDoc.content.includes('TypeScript strict mode'), 'Web AGENTS.md must include TypeScript strict mode');
assert.ok(webClaudeDoc.content.includes('pnpm install') && webClaudeDoc.content.includes('pnpm dev'), 'Web CLAUDE.md must include pnpm install/dev');

// Go stack test
const goBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'React',
      backend: 'Go / Golang',
      database: 'PostgreSQL'
    }
  }
};
const goDocs = renderAllDocuments(goBp);
const goAgentsDoc = goDocs.find(d => d.path === '09-AGENT-HANDOFF/AGENTS.md');
const goClaudeDoc = goDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(goAgentsDoc.content.includes('golangci-lint') || goAgentsDoc.content.includes('gofmt'), 'Go AGENTS.md must include Go standards');
assert.ok(goClaudeDoc.content.includes('go run ./cmd/server'), 'Go CLAUDE.md must include go run command');
assert.ok(goClaudeDoc.content.includes('go test ./...'), 'Go CLAUDE.md must include go test command');
console.log('✓ Test 26: Stack-native AGENTS.md and CLAUDE.md coding standards and commands verified for Android, Web, and Go');

// Test 27: Cross-Stack & Unspecified Inferred Stack Verification
// 27a. Explicit stack: Flutter + Spring Boot
const flutterSpringBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'Flutter / Dart',
      backend: 'Spring Boot (Java)',
      database: 'PostgreSQL'
    }
  }
};
const fsDocs = renderAllDocuments(flutterSpringBp);
const fsAgentsDoc = fsDocs.find(d => d.path === '09-AGENT-HANDOFF/AGENTS.md');
const fsClaudeDoc = fsDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(fsClaudeDoc.content.includes('flutter run'), 'Flutter+Spring CLAUDE.md must include flutter run');
assert.ok(fsClaudeDoc.content.includes('./gradlew bootRun'), 'Flutter+Spring CLAUDE.md must include ./gradlew bootRun');
assert.ok(fsAgentsDoc.content.includes('Flutter') || fsAgentsDoc.content.includes('Spring Boot'), 'Flutter+Spring AGENTS.md must reflect stack');

// 27b. Explicit stack: Python FastAPI + React
const pythonReactBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: {
      frontend: 'React / TypeScript',
      backend: 'Python (FastAPI)',
      database: 'PostgreSQL'
    }
  }
};
const prDocs = renderAllDocuments(pythonReactBp);
const prClaudeDoc = prDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(prClaudeDoc.content.includes('pnpm dev'), 'Python+React CLAUDE.md must include pnpm dev for React frontend');
assert.ok(prClaudeDoc.content.includes('pytest') || prClaudeDoc.content.includes('poetry install'), 'Python+React CLAUDE.md must include Python backend tooling');

// 27c. Unspecified stack inferred from source artifact format (Windows PE -> C# / .NET)
const winPeBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: undefined
  },
  source: {
    kind: 'windows_pe',
    sha256: 'e1e2e3e4e5e6e1e2e3e4e5e6e1e2e3e4e5e6e1e2e3e4e5e6e1e2e3e4e5e6e1e2'
  }
};
const winPeDocs = renderAllDocuments(winPeBp);
const winPeClaudeDoc = winPeDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(winPeClaudeDoc.content.includes('dotnet build'), 'Windows PE inferred stack must include dotnet build');
assert.ok(winPeClaudeDoc.content.includes('dotnet test'), 'Windows PE inferred stack must include dotnet test');
assert.ok(!winPeClaudeDoc.content.includes('pnpm dev'), 'Windows PE inferred stack must not fall back to pnpm dev');

// 27d. Unspecified stack inferred from APK -> Android / Kotlin
const apkInferredBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    targetStack: undefined
  },
  source: {
    kind: 'android_apk',
    sha256: 'f1f2f3f4f5f6f1f2f3f4f5f6f1f2f3f4f5f6f1f2f3f4f5f6f1f2f3f4f5f6f1f2'
  }
};
const apkInferredDocs = renderAllDocuments(apkInferredBp);
const apkInferredClaudeDoc = apkInferredDocs.find(d => d.path === '09-AGENT-HANDOFF/CLAUDE.md');
assert.ok(apkInferredClaudeDoc.content.includes('./gradlew assembleDebug'), 'APK inferred stack must include ./gradlew assembleDebug');
assert.ok(!apkInferredClaudeDoc.content.includes('pnpm dev'), 'APK inferred stack must not fall back to pnpm dev');
console.log('✓ Test 27: Cross-stack (Flutter+Spring, Python+React) and artifact-inferred stacks (.NET for PE, Kotlin for APK) verified');

// ==========================================
// Test 28: Python Stack FIRST-PROMPT.md Scaffolding & Directory Structure
// ==========================================
const pythonCliBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    name: 'AI Video Creator',
    domain: 'cli_tool',
    targetStack: {
      language: 'Python',
      frontend: 'Typer / Rich',
      backend: 'Python',
      database: 'SQLite / Local Cache'
    }
  },
  generationOptions: {
    identityCheck: {
      declaredProjectName: 'AI Video Creator',
      detectedPackageId: 'storyclip-cli',
      detectedBinaryName: 'storyclip-cli',
      isMismatch: false
    }
  }
};

const pythonCliDocs = renderAllDocuments(pythonCliBp);
const pyFirstPrompt = pythonCliDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(pyFirstPrompt, 'FIRST-PROMPT.md must exist for Python CLI');

// 1. Python-native scaffolding commands
assert.ok(pyFirstPrompt.content.includes('poetry install') || pyFirstPrompt.content.includes('pip install -r requirements.txt'), 'Must include poetry or pip install commands');
assert.ok(pyFirstPrompt.content.includes('pytest'), 'Must include pytest execution command');
assert.ok(!pyFirstPrompt.content.includes('pnpm dev'), 'Python FIRST-PROMPT must NOT generate pnpm dev');
assert.ok(!pyFirstPrompt.content.includes('server/src/main.ts'), 'Python FIRST-PROMPT must NOT generate TypeScript main.ts');

// 2. Python repository directory structure
assert.ok(pyFirstPrompt.content.includes('app/'), 'Directory structure must include app/');
assert.ok(pyFirstPrompt.content.includes('cli/'), 'Directory structure must include cli/');
assert.ok(pyFirstPrompt.content.includes('services/'), 'Directory structure must include services/');
assert.ok(pyFirstPrompt.content.includes('models/'), 'Directory structure must include models/');
assert.ok(pyFirstPrompt.content.includes('tests/'), 'Directory structure must include tests/');
assert.ok(pyFirstPrompt.content.includes('pyproject.toml'), 'Directory structure must include pyproject.toml');

// 3. Zero false-positive collision banner
const pyReadme = pythonCliDocs.find(d => d.path === 'README.md');
const pyPrd = pythonCliDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
assert.ok(!pyFirstPrompt.content.includes('Empirical Binary Identity Notice'), 'FIRST-PROMPT must NOT have identity mismatch banner');
assert.ok(!pyReadme.content.includes('Empirical Binary Identity Notice'), 'README must NOT have identity mismatch banner');
assert.ok(!pyPrd.content.includes('Empirical Binary Identity Notice'), 'PRD must NOT have identity mismatch banner');

console.log('✓ Test 28: Python Stack FIRST-PROMPT.md Scaffolding, Directory Structure, & Banner Suppression verified');

// ==========================================
// Test 29: Consumer Messaging Personas & Kotlin Paths in Docs Renderer
// ==========================================
const messagingBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    name: 'WhatsApp Messenger',
    description: 'Simple, reliable, private messaging and calling',
    domain: 'mobile_native',
    targetStack: {
      frontend: 'Android (Jetpack Compose)',
      backend: 'Kotlin Native',
      database: 'Room SQLite'
    }
  },
  features: [
    {
      featureId: 'FEAT-0001',
      title: 'Conversation & Chat Engine',
      description: 'Real-time messaging, conversation threads, and text input',
      category: 'feature',
      priority: 'P0',
      sourceFindingIds: ['F-0001'],
      epistemicStatus: 'observed',
      acceptanceCriteria: ['Chats work'],
      relatedRequirementIds: [],
      humanOverview: 'Provides conversation capability for users.',
      agentSpec: {
        componentPath: 'app/src/main/java/com/app/ui/ConversationEngineScreen.kt',
        stateModel: 'ConversationEngineState',
        testCriteria: ['Given chat screen, When message sent, Then displayed.']
      }
    }
  ]
};

const messagingDocs = renderAllDocuments(messagingBp);
const msgPrd = messagingDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
assert.ok(msgPrd, 'PRD.md must exist for messaging blueprint');

// 1. Consumer messaging personas present
assert.ok(msgPrd.content.includes('Mobile Chatter'), 'PRD must contain Primary: Mobile Chatter persona');
assert.ok(msgPrd.content.includes('Group Coordinator'), 'PRD must contain Secondary: Group Coordinator persona');
assert.ok(msgPrd.content.includes('Privacy-Conscious User'), 'PRD must contain Tertiary: Privacy-Conscious User persona');
assert.ok(msgPrd.content.includes('Fast text messaging, instant voice notes'), 'PRD must reflect messaging goals');

// 2. Feature specifications reflect Kotlin component paths
assert.ok(msgPrd.content.includes('app/src/main/java/com/app/ui/ConversationEngineScreen.kt'), 'PRD must display Kotlin component path');

console.log('✓ Test 29: Consumer Messaging Personas & Kotlin Paths in Docs Renderer verified');

// ==========================================
// Test 30: Stack-Native SQLite DDL and Desktop Topology
// ==========================================
const desktopBp = {
  ...testBlueprint,
  project: {
    ...testBlueprint.project,
    domain: 'desktop_utility',
    name: 'Voice Changer',
    targetStack: {
      frontend: 'PySide6',
      backend: 'Python',
      database: 'SQLite',
      language: 'Python'
    }
  },
  databaseDesign: [
    {
      entityId: 'ENT-0001',
      name: 'UserPreferences',
      description: 'User preferences',
      attributes: [
        { name: 'id', type: 'string', required: true },
        { name: 'theme', type: 'string', required: true }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    }
  ]
};

const desktopDocs = renderAllDocuments(desktopBp);

// 1. README and First Prompt pinned dependencies check
const desktopReadme = desktopDocs.find(d => d.path === 'README.md');
assert.ok(desktopReadme, 'README.md must exist');
assert.ok(desktopReadme.content.includes('database:** SQLite'), 'README must list database: SQLite');
assert.ok(!desktopReadme.content.includes('Room'), 'README must NOT contain Room');

const desktopFirstPromptDoc = desktopDocs.find(d => d.path === '00-START-HERE/FIRST-PROMPT.md');
assert.ok(desktopFirstPromptDoc, 'FIRST-PROMPT.md must exist');
assert.ok(desktopFirstPromptDoc.content.includes('SQLite / SQLAlchemy'), 'FIRST-PROMPT must list SQLite / SQLAlchemy');
assert.ok(!desktopFirstPromptDoc.content.includes('Room SQLite / DataStore'), 'FIRST-PROMPT must NOT contain Room SQLite / DataStore');

// 2. System architecture topology check
const desktopArch = desktopDocs.find(d => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
assert.ok(desktopArch, 'SYSTEM-ARCHITECTURE.md must exist');
assert.ok(!desktopArch.content.includes('BullMQ / Redis State'), 'Architecture must NOT contain BullMQ / Redis');
assert.ok(desktopArch.content.includes('Local Config & State Store'), 'Architecture must contain Local Config & State Store');

// 3. Database schema check
const desktopDb = desktopDocs.find(d => d.path === '04-ARCHITECTURE/DATABASE-SCHEMA.md');
assert.ok(desktopDb, 'DATABASE-SCHEMA.md must exist');
assert.ok(desktopDb.content.includes('Production Database DDL (SQLite & Embedded Persistence)'), 'Must render SQLite DDL');
assert.ok(desktopDb.content.includes('PRAGMA foreign_keys = ON;'), 'Must contain PRAGMA foreign_keys');
assert.ok(!desktopDb.content.includes('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";'), 'Must NOT render PostgreSQL UUID extension');
assert.ok(!desktopDb.content.includes("from 'mongoose'"), 'Must NOT render MongoDB Mongoose schema');

console.log('✓ Test 30: Stack-Native SQLite DDL & Desktop Persistence Topology verified');

console.log('ALL @reforge/docs-renderer TESTS PASSED SUCCESSFULLY (30/30).');