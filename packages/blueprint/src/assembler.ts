import * as crypto from 'node:crypto';
import {
  Blueprint,
  BlueprintSchema,
  Finding,
  EvidenceRecord,
  Requirement,
  DevelopmentTask,
  Phase,
  Feature,
  ScreenSpec,
  UserWorkflow,
  ArchitectureComponent,
  DatabaseEntity,
  APIContract,
  BusinessRule,
  TestSpecification,
  Decision,
  Blocker,
  Unknown,
  Gap,
  QualityReport,
  GenerationMetadata,
  EpistemicStatus,
  Priority,
  ProjectDomain
} from '@reforge/contracts';
import { NormalizationResult } from '@reforge/evidence';
import { triageFindings } from './triage.js';
import { verifyBinaryIdentity } from './identity-verifier.js';

export interface BlueprintAssemblyInput {
  projectId: string;
  projectName: string;
  projectDescription: string;
  targetStack: Record<string, any>;
  intendedUse: string;
  sourceArtifact: {
    kind: string;
    sha256: string;
    analysisStatus: string;
    reaVersion: string | null;
  };
  findings: Finding[];
  evidence: EvidenceRecord[];
  reviewedFindingIds: string[];
  userCorrections: Map<string, string>;
  generationOptions?: {
    deterministic?: boolean;
    aiProvider?: string | null;
    aiModel?: string | null;
    generatorVersion?: string;
  };
}

export interface AssemblyResult {
  blueprint: Blueprint;
  qualityReport: QualityReport;
  warnings: string[];
  fingerprint: string;
}

type ProjectDomainType = ProjectDomain;

function classifyProjectDomain(
  projectName: string,
  projectDescription: string,
  targetStack: Record<string, any>,
  findings: Finding[],
  sourceArtifact?: { kind: string }
): ProjectDomainType {
  const frontend = (targetStack.frontend || '').toLowerCase();
  const backend = (targetStack.backend || '').toLowerCase();
  const nameDesc = `${projectName} ${projectDescription}`.toLowerCase();
  const artifactKind = sourceArtifact?.kind || '';

  const gameKeywords = ['game', '2d', 'cs', 'shooter', 'arcade', 'play', 'gaming'];
  const gameImports = ['opengl', 'dinput', 'ddraw', 'sound', 'sdl', 'directx', 'kernel32', 'user32', 'gdi32'];
  
  const isMobileTarget = frontend === 'android' || frontend === 'ios' || backend === 'android' || backend === 'ios';
  const hasGameKeywords = gameKeywords.some(kw => nameDesc.includes(kw));
  const hasGameImports = findings.some(f => 
    gameImports.some(imp => f.statement.toLowerCase().includes(imp) || f.title.toLowerCase().includes(imp))
  );

  // Artifact-native classification takes priority over targetStack inference
  if (artifactKind === 'android_apk') {
    return (hasGameKeywords || hasGameImports) ? 'game_2d' : 'mobile_native';
  }
  
  if (artifactKind === 'windows_pe') {
    if (hasGameKeywords || hasGameImports || nameDesc.includes('game') || nameDesc.includes('2d')) {
      return 'game_2d';
    }
    return 'desktop_utility';
  }
  
  if (artifactKind === 'debian_package' || artifactKind === 'linux_elf') {
    return 'desktop_utility';
  }
  
  if (artifactKind === 'macos_dmg' || artifactKind === 'macos_app_bundle') {
    return 'desktop_utility';
  }
  
  if (artifactKind === 'java_jar') {
    return 'desktop_utility';
  }

  if (artifactKind === 'electron_asar') {
    return 'desktop_utility';
  }

  // Only classify as web_saas if the artifact is web-native or user explicitly requested web frameworks
  const isMobileTargetOverride = isMobileTarget;
  if (isMobileTargetOverride && (hasGameKeywords || hasGameImports)) {
    return frontend === 'android' || backend === 'android' ? 'mobile_native' : 'game_2d';
  }
  
  if (isMobileTargetOverride) {
    return 'mobile_native';
  }
  
  const webFrameworks = ['react', 'vue', 'nextjs', 'next.js', 'nestjs', 'express', 'fastify'];
  const hasWebFramework = webFrameworks.some(fw => 
    frontend.includes(fw) || backend.includes(fw)
  );
  
  if (hasWebFramework || artifactKind === 'javascript_bundle') {
    return 'web_saas';
  }
  
  return 'desktop_utility';
}

function generateId(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

function computeFingerprint(input: BlueprintAssemblyInput): string {
  const relevantData = {
    projectName: input.projectName,
    targetStack: input.targetStack,
    sourceSha256: input.sourceArtifact.sha256,
    reaVersion: input.sourceArtifact.reaVersion,
    findings: input.findings
      .filter(f => input.reviewedFindingIds.includes(f.findingId))
      .map(f => ({
        id: f.findingId,
        status: f.epistemicStatus,
        statement: f.statement,
        evidenceIds: f.evidenceIds
      })),
    evidence: input.evidence.map(e => ({
      id: e.evidenceId,
      digest: e.digest,
      type: e.observationType
    })),
    generatorVersion: input.generationOptions?.generatorVersion || '1.0.0'
  };
  return crypto.createHash('sha256').update(JSON.stringify(relevantData)).digest('hex');
}

function filterAcceptedFindings(findings: Finding[], reviewedIds: string[]): Finding[] {
  return findings.filter(f => reviewedIds.includes(f.findingId));
}

function groupFindingsByCategory(findings: Finding[]): Map<string, Finding[]> {
  const map = new Map<string, Finding[]>();
  for (const f of findings) {
    if (!map.has(f.category)) map.set(f.category, []);
    map.get(f.category)!.push(f);
  }
  return map;
}

function deriveFeatures(
  findings: Finding[],
  evidence: EvidenceRecord[],
  domain: ProjectDomainType,
  artifactKind: string = ''
): Feature[] {
  const features: Feature[] = [];
  let seq = 1;
  const findingMap = new Map(findings.map(f => [f.findingId, f]));

  // 1. Deterministic triage
  const triage = triageFindings(findings, artifactKind);
  // Prioritize businessSignals, fallback to platformPrimitives if empty
  const candidateFindings = triage.businessSignals.length > 0
    ? triage.businessSignals
    : (triage.platformPrimitives.length > 0
        ? triage.platformPrimitives
        : findings.filter(f => !triage.excludedBoilerplate.includes(f)));

  // Patterns to identify PE/ELF section headers and OS primitives
  const peSectionPattern = /^pe\s+section:\s+/i;
  const osPrimitivePattern = /(kernel32|user32|gdi32|advapi32|ntdll|libc|libm|pthread|import:|pe\s+section)/i;
  const rawPermPattern = /^permission:\s+/i;
  const androidPermPattern = /android\.permission\./i;

  // Collect raw permission findings to consolidate (excluding boilerplate)
  const rawPermissionFindings = findings.filter(f =>
    !triage.excludedBoilerplate.includes(f) &&
    f.category === 'security' &&
    (rawPermPattern.test(f.title) || androidPermPattern.test(f.title))
  );

  for (const finding of candidateFindings) {
    const isPESection = peSectionPattern.test(finding.title) || peSectionPattern.test(finding.statement);
    const isOSPrimitive = osPrimitivePattern.test(finding.title) || osPrimitivePattern.test(finding.statement);
    
    // Skip PE section headers and OS kernel primitives entirely for all domains
    if (isPESection || isOSPrimitive) {
      continue;
    }

    const isRawPermission = 
      finding.category === 'security' && 
      (rawPermPattern.test(finding.title) || androidPermPattern.test(finding.title));
    if (isRawPermission) {
      continue;
    }

    const categoryMap: Record<string, Feature['category']> = {
      feature: 'feature',
      screen: 'ui',
      api: 'api',
      data_entity: 'data',
      workflow: 'workflow',
      security: 'security'
    };

    const category = categoryMap[finding.category] || 'feature';
    const cleanTitle = finding.title.replace(/^(Screen|API|IPC Channel|ContextBridge API|Package Manifest):\s*/i, '').trim();

    // Dual-perspective fallback defaults
    const humanOverview = `Provides ${cleanTitle.toLowerCase()} capability for users, ensuring expected domain workflow behavior and business continuity.`;
    const componentName = cleanTitle.replace(/[^a-zA-Z0-9]/g, '');
    const agentSpec = {
      componentPath: category === 'ui' ? `client/src/features/${componentName || 'Component'}.tsx` : `src/${category}/${componentName || 'Service'}.ts`,
      stateModel: `I${componentName || 'Domain'}State`,
      testCriteria: [
        `Given the application is running, When ${cleanTitle.toLowerCase()} is invoked, Then state transitions correctly.`,
        `Given invalid inputs, When processed, Then errors are handled gracefully without application crash.`
      ]
    };

    const feature: Feature = {
      featureId: generateId('FEAT', seq++),
      title: finding.title,
      description: finding.statement,
      category,
      priority: finding.confidence >= 0.9 ? 'P0' : finding.confidence >= 0.7 ? 'P1' : 'P2',
      sourceFindingIds: [finding.findingId],
      epistemicStatus: finding.epistemicStatus,
      acceptanceCriteria: finding.limitations.length > 0
        ? [`Address limitations: ${finding.limitations.join('; ')}`]
        : ['Implementation matches observed behavior'],
      relatedRequirementIds: [],
      humanOverview,
      agentSpec
    };
    features.push(feature);
  }

  if (rawPermissionFindings.length > 0) {
    const allObserved = rawPermissionFindings.every(f => f.epistemicStatus === 'observed');
    features.push({
      featureId: generateId('FEAT', seq++),
      title: 'Runtime Permissions & Device Security Integration',
      description: 'Manage runtime permissions, security boundaries, and privileged device capabilities',
      category: 'security',
      priority: 'P1',
      sourceFindingIds: rawPermissionFindings.map(f => f.findingId),
      epistemicStatus: allObserved ? 'observed' : 'inferred',
      acceptanceCriteria: [
        'Runtime permission check and request workflows are implemented',
        'Device security boundaries and isolation are verified prior to privileged operations'
      ],
      relatedRequirementIds: [],
      humanOverview: 'Integrates runtime permission handling and security enforcement required for device operation.',
      agentSpec: {
        componentPath: 'src/security/PermissionManager.ts',
        stateModel: 'IPermissionState',
        testCriteria: [
          'Given required permissions, When checked, Then runtime status is verified'
        ]
      }
    });
  }

  return features;
}

function deriveRequirements(features: Feature[], findings: Finding[]): Requirement[] {
  const requirements: Requirement[] = [];
  let seq = 1;
  const findingMap = new Map(findings.map(f => [f.findingId, f]));

  for (const feature of features) {
    const sourceFinding = feature.sourceFindingIds[0];
    const finding = sourceFinding ? findingMap.get(sourceFinding) : undefined;
    if (!finding && feature.sourceFindingIds.length === 0) continue;

    const req: Requirement = {
      requirementId: generateId('REQ', seq++),
      title: `Implement ${feature.title}`,
      statement: `The system shall support ${feature.description.toLowerCase()}`,
      sourceFindingIds: feature.sourceFindingIds,
      priority: feature.priority,
      acceptanceCriteria: feature.acceptanceCriteria,
      epistemicStatus: (feature.epistemicStatus && feature.epistemicStatus !== 'unknown') ? feature.epistemicStatus : (
        finding?.epistemicStatus === 'observed' ? 'observed' :
        finding?.epistemicStatus === 'inferred' ? 'inferred' : 'proposed'
      )
    };
    requirements.push(req);

    // Update feature with requirement reference
    feature.relatedRequirementIds.push(req.requirementId);
  }

  return requirements;
}

function deriveScreenSpecs(findings: Finding[], evidence: EvidenceRecord[], domain: ProjectDomainType): ScreenSpec[] {
  // Filter out OS/kernel findings from screen candidates
  const osKernelPattern = /(kernel32|user32|gdi32|advapi32|ntdll|libc|libm|pthread|import:|pe\s+section)/i;
  const screenFindings = findings.filter(f => 
    f.category === 'screen' && 
    !osKernelPattern.test(f.title) && 
    !osKernelPattern.test(f.statement)
  );
  const specs: ScreenSpec[] = [];
  let seq = 1;

  for (const finding of screenFindings) {
    const spec: ScreenSpec = {
      screenId: generateId('SCR', seq++),
      name: finding.title.replace(/^Screen:?\s*/i, ''),
      description: finding.statement,
      route: undefined,
      componentName: undefined,
      epistemicStatus: finding.epistemicStatus,
      sourceFindingIds: [finding.findingId],
      uiElements: [],
      navigation: [],
      states: [
        { stateId: generateId('ST', 1), name: 'Default', description: 'Normal display state' },
        { stateId: generateId('ST', 2), name: 'Loading', description: 'Data loading state' },
        { stateId: generateId('ST', 3), name: 'Error', description: 'Error display state' }
      ]
    };
    specs.push(spec);
  }

  // If no screen findings, synthesize domain-appropriate screens
  if (specs.length === 0) {
    if (domain === 'game_2d' || domain === 'mobile_native') {
      // Standard game UI screens
      const gameScreens = [
        { id: 'SCR-0001', name: 'Main Menu & Title Screen', componentName: 'MainMenuScreen', route: '/menu', description: 'Main menu with start game, settings, and exit options' },
        { id: 'SCR-0002', name: 'Gameplay HUD & Virtual Controls Canvas', componentName: 'GamePlayScreen', route: '/game', description: 'Core gameplay screen with HUD, virtual joystick, and action buttons' },
        { id: 'SCR-0003', name: 'Settings & Audio Configuration', componentName: 'SettingsScreen', route: '/settings', description: 'Audio volume, control sensitivity, and display options' }
      ];
      for (const gs of gameScreens) {
        const spec: ScreenSpec = {
          screenId: gs.id,
          name: gs.name,
          description: gs.description,
          route: gs.route,
          componentName: gs.componentName,
          epistemicStatus: 'proposed',
          sourceFindingIds: [],
          uiElements: [
            { elementId: generateId('EL', 1), type: 'container', label: 'Main Content', validation: ['Renders without error'] }
          ],
          navigation: [],
          states: [
            { stateId: generateId('ST', 1), name: 'Default', description: 'Normal display state' }
          ]
        };
        specs.push(spec);
      }
    } else {
      // Default web/desktop screens (original behavior)
      const featureFindings = findings.filter(f => f.category === 'feature' || f.category === 'api');
      for (const finding of featureFindings.slice(0, 3)) {
        const spec: ScreenSpec = {
          screenId: generateId('SCR', seq++),
          name: `${finding.title} Screen`,
          description: `Proposed screen for ${finding.title.toLowerCase()}`,
          route: `/${finding.title.toLowerCase().replace(/\s+/g, '-')}`,
          componentName: `${finding.title.replace(/\s+/g, '')}Screen`,
          epistemicStatus: 'proposed',
          sourceFindingIds: [finding.findingId],
          uiElements: [
            { elementId: generateId('EL', 1), type: 'container', label: 'Main Content', validation: ['Renders without error'] }
          ],
          navigation: [],
          states: [
            { stateId: generateId('ST', 1), name: 'Default', description: 'Normal display state' }
          ]
        };
        specs.push(spec);
      }
    }
  }

  return specs;
}

function isRawOsIntentOrEvent(name: string): boolean {
  return /(intent|action\.|boot_completed|package_replaced|connectivity_change|receiver|service:|provider:|activity:|splitapks|android\.|androidx\.|\.dex|class\s*l|classes\.dex)/i.test(name);
}

function deriveUserWorkflows(
  features: Feature[],
  findings: Finding[],
  evidence: EvidenceRecord[],
  domain: ProjectDomainType,
  projectName?: string
): UserWorkflow[] {
  const workflows: UserWorkflow[] = [];
  let seq = 1;

  // 1. Check for genuine domain workflow findings (excluding OS intents, services, receivers, and bytecode)
  const workflowFindings = findings.filter(
    f => f.category === 'workflow' && !isRawOsIntentOrEvent(f.title) && !isRawOsIntentOrEvent(f.statement)
  );

  for (const finding of workflowFindings) {
    workflows.push({
      workflowId: generateId('WF', seq++),
      name: finding.title,
      description: finding.statement,
      actor: 'End User',
      steps: [
        {
          stepId: generateId('STEP', 1),
          description: `Initiate ${finding.title.toLowerCase()}`,
          expectedOutcome: 'Workflow initiated and input validated'
        },
        {
          stepId: generateId('STEP', 2),
          description: `Execute core business operation for ${finding.title.toLowerCase()}`,
          expectedOutcome: 'Operation processed and state updated'
        },
        {
          stepId: generateId('STEP', 3),
          description: `Persist state and render confirmation view`,
          expectedOutcome: 'Workflow completed successfully'
        }
      ],
      preconditions: ['User authenticated and required permissions granted'],
      postconditions: ['Operation state committed and view updated'],
      epistemicStatus: finding.epistemicStatus,
      sourceFindingIds: [finding.findingId]
    });
  }

  // 2. If fewer than 3 domain workflows exist, synthesize realistic end-to-end user workflows matching the domain
  if (workflows.length < 3) {
    if (domain === 'mobile_native') {
      const templates = [
        {
          name: 'Application Initialization & Onboarding',
          description: 'User launches the application, grants necessary runtime permissions, initializes the local Room database, and loads cached preferences.',
          actor: 'Mobile User',
          steps: [
            { stepId: 'STEP-0001', description: 'Launch application and display splash screen', expectedOutcome: 'Application initializes DI graph and local Room database' },
            { stepId: 'STEP-0002', description: 'Request necessary runtime permissions with user context', expectedOutcome: 'Permissions granted or graceful fallback mode enabled' },
            { stepId: 'STEP-0003', description: 'Synchronize local DataStore preferences and render main view', expectedOutcome: 'Dashboard presented with cached offline data' }
          ],
          preconditions: ['Device online or offline with valid local storage'],
          postconditions: ['Application in ready interactive state']
        },
        {
          name: 'Resource Catalog Discovery & Search',
          description: 'User browses, filters, and searches through available domain items, viewing detailed metadata and inspection status.',
          actor: 'Mobile User',
          steps: [
            { stepId: 'STEP-0001', description: 'Input search keywords or select category filter', expectedOutcome: 'Filtered list displayed with active search query' },
            { stepId: 'STEP-0002', description: 'Tap item card to navigate to detailed resource view', expectedOutcome: 'Full metadata, version history, and actions rendered' },
            { stepId: 'STEP-0003', description: 'Bookmark or select item for batch processing', expectedOutcome: 'Item state flagged in local Room database' }
          ],
          preconditions: ['Application initialized and active on screen'],
          postconditions: ['Target resource identified and selected']
        },
        {
          name: 'Package Download & Integrity Verification',
          description: 'User initiates resource package download with real-time progress, background worker execution, and cryptographic hash verification.',
          actor: 'Mobile User',
          steps: [
            { stepId: 'STEP-0001', description: 'Tap download/sync action on selected package', expectedOutcome: 'WorkManager task enqueued with network constraints' },
            { stepId: 'STEP-0002', description: 'Stream download with incremental progress notification', expectedOutcome: 'Payload written to isolated app storage sandbox' },
            { stepId: 'STEP-0003', description: 'Compute and verify SHA-256 integrity digest', expectedOutcome: 'Payload verified and flagged ready for installation' }
          ],
          preconditions: ['Target package selected and network connectivity available'],
          postconditions: ['Verified package stored in secure local sandbox']
        },
        {
          name: 'Local Settings & Cache Management',
          description: 'User configures application preferences, notification thresholds, and inspects or purges local cache items.',
          actor: 'Mobile User',
          steps: [
            { stepId: 'STEP-0001', description: 'Navigate to Settings / Preferences screen', expectedOutcome: 'Current configuration loaded from DataStore' },
            { stepId: 'STEP-0002', description: 'Modify preference values (e.g. auto-sync, dark theme)', expectedOutcome: 'Changes persisted asynchronously to DataStore' },
            { stepId: 'STEP-0003', description: 'Select clear cache or export local diagnostic logs', expectedOutcome: 'Local cache reclaimed and confirmation toast displayed' }
          ],
          preconditions: ['User navigated to settings menu'],
          postconditions: ['Updated preferences applied across application lifecycle']
        }
      ];

      for (const t of templates) {
        if (workflows.length >= 4) break;
        workflows.push({
          workflowId: generateId('WF', seq++),
          name: t.name,
          description: t.description,
          actor: t.actor,
          steps: t.steps.map((s, idx) => ({
            stepId: generateId('STEP', idx + 1),
            description: s.description,
            expectedOutcome: s.expectedOutcome
          })),
          preconditions: t.preconditions,
          postconditions: t.postconditions,
          epistemicStatus: 'proposed',
          sourceFindingIds: []
        });
      }
    } else if (domain === 'game_2d') {
      const templates = [
        {
          name: 'Game Launch & Profile Initialization',
          description: 'Player starts the game, loads player profile, best scores, and configures audio and control sensitivity.',
          actor: 'Player',
          steps: [
            { stepId: 'STEP-0001', description: 'Launch game and render title screen', expectedOutcome: 'Game engine initializes graphics surface and sound pool' },
            { stepId: 'STEP-0002', description: 'Load player profile and progression from local storage', expectedOutcome: 'High score, custom settings, and achievements loaded' },
            { stepId: 'STEP-0003', description: 'Navigate to main lobby / level selector', expectedOutcome: 'Interactive menu ready for session start' }
          ],
          preconditions: ['Game installed on device'],
          postconditions: ['Player profile active and game ready to play']
        },
        {
          name: 'Match Session & Fixed-Timestep Gameplay',
          description: 'Player selects a level/difficulty and engages in real-time fixed 60 FPS gameplay with touch/keyboard controls.',
          actor: 'Player',
          steps: [
            { stepId: 'STEP-0001', description: 'Select level and tap Start Match', expectedOutcome: 'Asset manager loads textures, sound effects, and level map' },
            { stepId: 'STEP-0002', description: 'Engage in gameplay via touch controls / virtual joystick', expectedOutcome: 'Physics engine updates entities at 60 FPS fixed step' },
            { stepId: 'STEP-0003', description: 'Trigger in-game objective or survive time threshold', expectedOutcome: 'Score accumulator updates dynamically in HUD' }
          ],
          preconditions: ['Level selected and player profile active'],
          postconditions: ['Match outcome determined (win/loss/record)']
        },
        {
          name: 'Match Completion & Progression Commit',
          description: 'Match concludes, final stats are calculated, new records committed, and achievements unlocked.',
          actor: 'Player',
          steps: [
            { stepId: 'STEP-0001', description: 'Display match summary and breakdown screen', expectedOutcome: 'Score, duration, and bonus stats calculated' },
            { stepId: 'STEP-0002', description: 'Check against historical high score', expectedOutcome: 'If beaten, local high score updated in Room database' },
            { stepId: 'STEP-0003', description: 'Select replay or return to main menu', expectedOutcome: 'Session state reset cleanly for next game' }
          ],
          preconditions: ['Match session completed'],
          postconditions: ['Player stats persisted to local storage']
        }
      ];

      for (const t of templates) {
        if (workflows.length >= 4) break;
        workflows.push({
          workflowId: generateId('WF', seq++),
          name: t.name,
          description: t.description,
          actor: t.actor,
          steps: t.steps.map((s, idx) => ({
            stepId: generateId('STEP', idx + 1),
            description: s.description,
            expectedOutcome: s.expectedOutcome
          })),
          preconditions: t.preconditions,
          postconditions: t.postconditions,
          epistemicStatus: 'proposed',
          sourceFindingIds: []
        });
      }
    } else {
      const templates = [
        {
          name: 'User Authentication & Workspace Access',
          description: 'User authenticates with secure credentials, establishes a cryptographic session, and accesses workspace dashboard.',
          actor: 'End User',
          steps: [
            { stepId: 'STEP-0001', description: 'Navigate to login interface and enter credentials', expectedOutcome: 'Credentials validated via TLS endpoint' },
            { stepId: 'STEP-0002', description: 'Receive cryptographic session token and role claims', expectedOutcome: 'Client session state initialized with authorization context' },
            { stepId: 'STEP-0003', description: 'Redirect to primary dashboard view', expectedOutcome: 'Workspace resources and metrics loaded' }
          ],
          preconditions: ['Valid user credentials available'],
          postconditions: ['Secure session established']
        },
        {
          name: 'Core Entity Exploration & Management',
          description: 'User searches, views, creates, and updates primary business entity records with optimistic client updates.',
          actor: 'End User',
          steps: [
            { stepId: 'STEP-0001', description: 'Browse resource list with search filters and pagination', expectedOutcome: 'Matching records fetched and rendered in data grid' },
            { stepId: 'STEP-0002', description: 'Open entity editor and modify attributes with client validation', expectedOutcome: 'Form schema validated without errors' },
            { stepId: 'STEP-0003', description: 'Commit changes via REST API endpoint', expectedOutcome: 'Updated record committed and audit log written' }
          ],
          preconditions: ['User authenticated with write permissions'],
          postconditions: ['Entity state updated and persisted']
        },
        {
          name: 'Batch Processing & Data Export',
          description: 'User triggers background batch operation, monitors job execution progress, and downloads generated artifact.',
          actor: 'End User',
          steps: [
            { stepId: 'STEP-0001', description: 'Select multiple items and click batch action', expectedOutcome: 'Confirmation modal prompts for confirmation' },
            { stepId: 'STEP-0002', description: 'Submit job to background worker queue', expectedOutcome: 'Job ID returned with real-time status tracker' },
            { stepId: 'STEP-0003', description: 'Download generated export artifact on completion', expectedOutcome: 'Encrypted ZIP/CSV file delivered to user browser' }
          ],
          preconditions: ['User authenticated with export permissions'],
          postconditions: ['Batch job completed and artifact downloaded']
        }
      ];

      for (const t of templates) {
        if (workflows.length >= 4) break;
        workflows.push({
          workflowId: generateId('WF', seq++),
          name: t.name,
          description: t.description,
          actor: t.actor,
          steps: t.steps.map((s, idx) => ({
            stepId: generateId('STEP', idx + 1),
            description: s.description,
            expectedOutcome: s.expectedOutcome
          })),
          preconditions: t.preconditions,
          postconditions: t.postconditions,
          epistemicStatus: 'proposed',
          sourceFindingIds: []
        });
      }
    }
  }

  return workflows;
}

function deriveArchitecture(features: Feature[], requirements: Requirement[], targetStack: Record<string, any>, domain: ProjectDomainType): ArchitectureComponent[] {
  const components: ArchitectureComponent[] = [];
  let seq = 1;

  // Filter out OS/kernel findings from integration candidates
  const osKernelPattern = /(kernel32|user32|gdi32|advapi32|ntdll|libc|libm|pthread|import:|pe\s+section)/i;
  const apiFindings = features.filter(f => 
    (f.category === 'api' || f.category === 'integration') &&
    !osKernelPattern.test(f.title) &&
    !osKernelPattern.test(f.description)
  );

  if (domain === 'game_2d') {
    // Game Client & Presentation Tier
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Game Client & Presentation Tier',
      type: 'frontend',
      responsibility: 'SurfaceView / Jetpack Compose rendering, input handling, and user-facing game screens',
      technology: targetStack.frontend || 'Android Native / SurfaceView / Jetpack Compose',
      interfaces: [
        { name: 'Game Loop Interface', protocol: 'Internal', contract: undefined },
        { name: 'Input Dispatcher', protocol: 'Internal', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Game Engine & Loop Controller
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Game Engine & Loop Controller',
      type: 'service',
      responsibility: 'Fixed-timestep 60 FPS game loop, state machine, physics, and touch input dispatcher',
      technology: 'Fixed-timestep 60 FPS Loop / State Machine / Touch Input Dispatcher',
      interfaces: [
        { name: 'Game Loop', protocol: 'Internal', contract: undefined },
        { name: 'State Machine', protocol: 'Internal', contract: undefined },
        { name: 'Input Handler', protocol: 'Internal', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Audio & Asset Subsystem
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Audio & Asset Subsystem',
      type: 'service',
      responsibility: 'Sound playback, music streaming, and asset loading',
      technology: 'Android SoundPool / Oboe / AssetManager',
      interfaces: [
        { name: 'Audio Engine', protocol: 'Internal', contract: undefined },
        { name: 'Asset Loader', protocol: 'Internal', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Local Persistence Engine
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Local Persistence Engine',
      type: 'database',
      responsibility: 'Local data storage for settings, profiles, and match history',
      technology: 'Android Room SQLite / Jetpack DataStore',
      interfaces: [
        { name: 'DAO Layer', protocol: 'Internal', contract: undefined },
        { name: 'DataStore Preferences', protocol: 'Internal', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (domain === 'mobile_native') {
    // Native Mobile Architecture (Android / iOS / Cross-Platform)
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Native UI & Presentation Tier',
      type: 'frontend',
      responsibility: 'Declarative user interface, navigation flows, and reactive view state management',
      technology: targetStack.frontend || 'Android Jetpack Compose / Material 3',
      interfaces: [
        { name: 'ViewModel State Observers', protocol: 'Kotlin Flow', contract: undefined },
        { name: 'Navigation Graph', protocol: 'Navigation Compose', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Domain Application & Service Tier',
      type: 'service',
      responsibility: 'Application lifecycle management, domain use cases, and background synchronization',
      technology: 'Android WorkManager / Kotlin Coroutines',
      interfaces: [
        { name: 'Use Case Dispatcher', protocol: 'Internal Coroutine', contract: undefined },
        { name: 'WorkManager Background Scheduler', protocol: 'Android System Service', contract: undefined }
      ],
      dependsOn: ['Native UI & Presentation Tier'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Local Persistence & Cache Engine',
      type: 'database',
      responsibility: 'Local offline-first database, preferences storage, and cached resource management',
      technology: targetStack.database || 'Android Room SQLite / Jetpack DataStore',
      interfaces: [
        { name: 'Room DAO Layer', protocol: 'SQLite / Room', contract: undefined },
        { name: 'Encrypted DataStore Preferences', protocol: 'DataStore Protocol', contract: undefined }
      ],
      dependsOn: ['Domain Application & Service Tier'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Remote Network & Sync Layer',
      type: 'gateway',
      responsibility: 'REST API client, TLS certificate pinning, payload serialization, and retry policy',
      technology: 'Retrofit 2 / OkHttp / Kotlinx Serialization',
      interfaces: [
        { name: 'REST Client Interface', protocol: 'HTTPS / JSON', contract: 'API-0001' }
      ],
      dependsOn: ['Domain Application & Service Tier'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else {
    // Web SaaS / Desktop Utility - Original 3-tier architecture
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Frontend Application',
      type: 'frontend',
      responsibility: 'User interface and client-side state management',
      technology: targetStack.frontend || 'React',
      interfaces: [
        { name: 'API Client', protocol: 'HTTP/REST', contract: 'API-0001' }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Backend API Service',
      type: 'backend',
      responsibility: 'Business logic, authentication, and data access',
      technology: targetStack.backend || 'NestJS',
      interfaces: [
        { name: 'REST API', protocol: 'HTTP/REST', contract: 'API-0001' },
        { name: 'Database', protocol: 'Native Driver', contract: 'DB-0001' }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Database component
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Primary Database',
      type: 'database',
      responsibility: 'Persistent data storage',
      technology: targetStack.database || 'MongoDB',
      interfaces: [
        { name: 'Database Connection', protocol: 'Native Driver', contract: 'DB-0001' }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Add integration components for external APIs found in findings
    for (const feature of apiFindings.slice(0, 2)) {
      components.push({
        componentId: generateId('ARCH', seq++),
        name: `${feature.title} Integration`,
        type: 'integration',
        responsibility: `Integration with ${feature.title}`,
        technology: 'External API',
        interfaces: [
          { name: 'External API', protocol: 'HTTP/REST', contract: undefined }
        ],
        dependsOn: ['Backend API Service'],
        epistemicStatus: 'proposed',
        sourceFindingIds: feature.sourceFindingIds
      });
    }
  }

  return components;
}

function isNonDataComponentFeature(title: string): boolean {
  if (!title) return true;
  if (/class:?\s*l/i.test(title)) return true;
  if (/^lcom\//i.test(title)) return true;
  if (/dex/i.test(title)) return true;
  if (/classes\d*\.dex/i.test(title)) return true;
  const componentPattern = /(service:|activity:|receiver:|provider:|intent:|jobservice|firebasemessaging|splitapks|android\.|androidx\.|class:?\s*l|^lcom\/|dex|classes\d*\.dex|pe\s+section|section:|import:|export:|entrypoint:|window\s+class|\b(code|data|bss|rdata)\b|braze|adjust|crashlytics|adservices)/i;
  return componentPattern.test(title);
}

function deriveCleanEntityName(title: string, seq: number): string {
  if (!title || isNonDataComponentFeature(title)) {
    return `DomainRecord${seq}`;
  }
  if (/class:?\s*l/i.test(title) || /^lcom/i.test(title) || /dex/i.test(title) || /classes\d*\.dex/i.test(title)) {
    return `DomainRecord${seq}`;
  }
  const clean = title.replace(/[^a-zA-Z0-9]/g, ' ').trim();
  const words = clean.split(/\s+/).filter(w => w.length > 0 && !isNonDataComponentFeature(w));
  if (words.length === 0) return `DomainRecord${seq}`;
  const pascal = words.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
  if (pascal.length === 0 || /^ClassL/i.test(pascal) || /^Lcom/i.test(pascal) || /dex/i.test(pascal)) {
    return `DomainRecord${seq}`;
  }
  if (pascal.length > 30) return pascal.slice(0, 30);
  return pascal;
}

function deriveDatabaseDesign(features: Feature[], requirements: Requirement[], domain: ProjectDomainType): DatabaseEntity[] {
  const entities: DatabaseEntity[] = [];
  let seq = 1;

  const cleanDataFeatures = features.filter(
    f => (f.category === 'data' || f.category === 'feature') && !isNonDataComponentFeature(f.title)
  );

  if (domain === 'game_2d') {
    // GameSettings entity
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'GameSettings',
      description: 'User-configurable game settings and audio/visual preferences',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
        { name: 'soundVolume', type: 'number', required: true, description: 'Master sound volume (0.0-1.0)' },
        { name: 'sfxVolume', type: 'number', required: true, description: 'Sound effects volume (0.0-1.0)' },
        { name: 'controlSensitivity', type: 'number', required: true, description: 'Touch/joystick sensitivity' },
        { name: 'showFps', type: 'boolean', required: true, description: 'Display FPS counter' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // PlayerProfile entity
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'PlayerProfile',
      description: 'Local player profile, progression, and high score records',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
        { name: 'profileId', type: 'string', required: true, description: 'Profile identifier' },
        { name: 'displayName', type: 'string', required: true, description: 'Player display name' },
        { name: 'highScore', type: 'number', required: true, description: 'All-time high score' },
        { name: 'lastPlayed', type: 'string', required: true, description: 'ISO timestamp of last play session' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['profileId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // MatchStats entity
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'MatchStats',
      description: 'Individual match statistics and performance history',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
        { name: 'matchId', type: 'string', required: true, description: 'Match identifier' },
        { name: 'kills', type: 'number', required: true, description: 'Number of kills in match' },
        { name: 'deaths', type: 'number', required: true, description: 'Number of deaths in match' },
        { name: 'durationSeconds', type: 'number', required: true, description: 'Match duration in seconds' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: entities[1]?.entityId || 'ENT-0002', description: 'Belongs to player profile' }
      ],
      indexes: ['matchId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Add entity for each data feature that suggests data storage
    for (const feature of cleanDataFeatures.slice(0, 2)) {
      const entityName = deriveCleanEntityName(feature.title, seq);
      entities.push({
        entityId: generateId('ENT', seq++),
        name: entityName,
        description: `Entity for ${feature.title}`,
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
          { name: 'name', type: 'string', required: true, description: 'Display name' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
        ],
        relationships: [],
        indexes: ['id'],
        epistemicStatus: 'proposed',
        sourceFindingIds: feature.sourceFindingIds
      });
    }
  } else if (domain === 'mobile_native') {
    // Mobile native app settings / preferences entity
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AppPreferences',
      description: 'Local device preferences, user configuration, and synchronization state',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Preferences key' },
        { name: 'preferencesPayload', type: 'json', required: true, description: 'Serialized preferences and configuration values' },
        { name: 'themeMode', type: 'string', required: false, description: 'Theme setting (system, light, dark)' },
        { name: 'lastSyncedAt', type: 'Date', required: false, description: 'Last cloud sync timestamp' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Dynamically derive entities from clean domain data features, filtering out all bytecode symbols
    const validDomainFeatures = cleanDataFeatures.filter(f => {
      const name = deriveCleanEntityName(f.title, 0);
      return name &&
        !name.startsWith('DomainRecord') &&
        !isNonDataComponentFeature(name) &&
        !/class:?\s*l/i.test(name) &&
        !/^lcom/i.test(name) &&
        !/dex/i.test(name);
    });

    if (validDomainFeatures.length > 0) {
      for (const feature of validDomainFeatures.slice(0, 3)) {
        const entityName = deriveCleanEntityName(feature.title, seq);
        entities.push({
          entityId: generateId('ENT', seq++),
          name: entityName,
          description: `Entity derived from ${feature.title}`,
          attributes: [
            { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
            { name: 'name', type: 'string', required: true, description: 'Display name' },
            { name: 'metadata', type: 'json', required: false, description: 'Associated domain payload' },
            { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
            { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
          ],
          relationships: [],
          indexes: ['id'],
          epistemicStatus: 'proposed',
          sourceFindingIds: feature.sourceFindingIds
        });
      }
    } else {
      // Clean domain models matching detected capabilities: PackageRecord, AppPreferences, AuditLog, DownloadTask
      entities.push({
        entityId: generateId('ENT', seq++),
        name: 'PackageRecord',
        description: 'Canonical package metadata, versioning records, and binary verification hashes',
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Canonical package identifier' },
          { name: 'packageName', type: 'string', required: true, description: 'Application package name' },
          { name: 'versionName', type: 'string', required: true, description: 'Display version name' },
          { name: 'versionCode', type: 'number', required: true, description: 'Monotonic integer version code' },
          { name: 'checksumSha256', type: 'string', required: true, description: 'SHA-256 binary integrity digest' },
          { name: 'fileSizeBytes', type: 'number', required: true, description: 'Payload size in bytes' },
          { name: 'downloadUrl', type: 'string', required: false, description: 'Package distribution download URL' },
          { name: 'installationStatus', type: 'string', required: true, description: 'Status: installed, pending, uninstalled' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
        ],
        relationships: [],
        indexes: ['packageName', 'checksumSha256'],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });

      entities.push({
        entityId: generateId('ENT', seq++),
        name: 'AuditLog',
        description: 'Audit records for package operations, permission events, and security status',
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Unique audit log identifier' },
          { name: 'action', type: 'string', required: true, description: 'Action performed (install, verify, update)' },
          { name: 'actor', type: 'string', required: true, description: 'Actor initiating the action' },
          { name: 'targetEntity', type: 'string', required: true, description: 'Target entity or package ID' },
          { name: 'details', type: 'json', required: false, description: 'Structured event details' },
          { name: 'ipAddress', type: 'string', required: false, description: 'Originating IP address or device identifier' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Event timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Record update timestamp' }
        ],
        relationships: [],
        indexes: ['action', 'createdAt'],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });

      entities.push({
        entityId: generateId('ENT', seq++),
        name: 'DownloadTask',
        description: 'Background WorkManager download tasks and execution states',
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Unique task identifier' },
          { name: 'packageId', type: 'string', required: true, description: 'Target package reference' },
          { name: 'status', type: 'string', required: true, description: 'Task state: pending, downloading, completed, failed' },
          { name: 'progressPercentage', type: 'number', required: true, description: 'Current download progress (0-100)' },
          { name: 'localFilePath', type: 'string', required: false, description: 'Sandboxed cache destination path' },
          { name: 'retryCount', type: 'number', required: true, description: 'Number of failed download retries' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
        ],
        relationships: [
          { type: 'many-to-one', targetEntityId: 'ENT-0002', description: 'Associated package manifest' }
        ],
        indexes: ['packageId', 'status'],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });

      entities.push({
        entityId: generateId('ENT', seq++),
        name: 'LocalCacheItem',
        description: 'Locally cached item metadata, icons, and offline resources',
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Cache entry identifier' },
          { name: 'cacheKey', type: 'string', required: true, description: 'Lookup key for the cached item' },
          { name: 'contentPayload', type: 'json', required: true, description: 'Cached JSON data or resource metadata' },
          { name: 'expiresAt', type: 'Date', required: false, description: 'Cache expiration timestamp' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
        ],
        relationships: [],
        indexes: ['cacheKey'],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  } else {
    // Web SaaS / Desktop Utility - Original SaaS User entity
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'User',
      description: 'Application user account and authentication state',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
        { name: 'email', type: 'string', required: true, description: 'User email address' },
        { name: 'passwordHash', type: 'string', required: true, description: 'Hashed password' },
        { name: 'role', type: 'string', required: true, description: 'User role: admin, user, guest' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Account creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['email'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Add entity for each clean feature that suggests data storage
    if (cleanDataFeatures.length > 0) {
      for (const feature of cleanDataFeatures.slice(0, 3)) {
        const entityName = deriveCleanEntityName(feature.title, seq);
        entities.push({
          entityId: generateId('ENT', seq++),
          name: entityName,
          description: `Entity for ${feature.title}`,
          attributes: [
            { name: 'id', type: 'string', required: true, description: 'Unique identifier' },
            { name: 'name', type: 'string', required: true, description: 'Display name' },
            { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
            { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
          ],
          relationships: [
            { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to user' }
          ],
          indexes: ['id'],
          epistemicStatus: 'proposed',
          sourceFindingIds: feature.sourceFindingIds
        });
      }
    } else {
      entities.push({
        entityId: generateId('ENT', seq++),
        name: 'LocalCacheItem',
        description: 'Locally cached data item and operational state',
        attributes: [
          { name: 'id', type: 'string', required: true, description: 'Cache entry identifier' },
          { name: 'cacheKey', type: 'string', required: true, description: 'Cache lookup key' },
          { name: 'contentPayload', type: 'json', required: true, description: 'Payload' },
          { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
          { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
        ],
        relationships: [
          { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to user' }
        ],
        indexes: ['cacheKey'],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  }

  return entities;
}

function deriveAPIContracts(features: Feature[], architecture: ArchitectureComponent[], domain?: ProjectDomainType): APIContract[] {
  const contracts: APIContract[] = [];
  let seq = 1;

  // Filter out any features that represent Android components or DEX bytecode symbols
  const cleanDataFeatures = features.filter(
    f => (f.category === 'data' || f.category === 'feature') &&
         !isNonDataComponentFeature(f.title) &&
         !/class:?\s*l/i.test(f.title) &&
         !/^lcom\//i.test(f.title) &&
         !/dex/i.test(f.title) &&
         !/classes\d*\.dex/i.test(f.title)
  ).filter(f => {
    const rawSlug = f.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return rawSlug.length > 0 &&
      !rawSlug.includes('class') &&
      !rawSlug.includes('dex') &&
      !rawSlug.includes('service') &&
      !rawSlug.includes('activity');
  });

  if (cleanDataFeatures.length > 0) {
    for (const feature of cleanDataFeatures.slice(0, 3)) {
      const rawSlug = feature.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const resourceSlug = rawSlug.endsWith('s') ? rawSlug : `${rawSlug}s`;
      const basePath = `/api/v1/${resourceSlug}`;
      const entityName = deriveCleanEntityName(feature.title, seq);

      contracts.push({
        contractId: generateId('API', seq++),
        method: 'GET',
        path: basePath,
        summary: `List all ${feature.title} records with pagination`,
        request: {
          params: [],
          query: [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false }
          ],
          body: undefined
        },
        responses: [
          { status: 200, description: 'Success', schema: `${entityName}[]` },
          { status: 400, description: 'Invalid query parameters' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: 100, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: feature.sourceFindingIds
      });

      contracts.push({
        contractId: generateId('API', seq++),
        method: 'POST',
        path: basePath,
        summary: `Create or register a new ${feature.title}`,
        request: {
          params: [],
          query: [],
          body: { schema: `Create${entityName}Request`, example: '{\n  "name": "example"\n}' }
        },
        responses: [
          { status: 201, description: 'Created successfully', schema: entityName },
          { status: 400, description: 'Validation failed' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: 50, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: feature.sourceFindingIds
      });
    }
  }

  // If no clean domain contracts derived, generate clean RESTful kebab-case endpoints
  if (contracts.length === 0) {
    const defaultEndpoints = [
      {
        path: '/api/v1/packages',
        method: 'GET' as const,
        summary: 'List available resource packages with metadata',
        schema: 'PackageRecord[]'
      },
      {
        path: '/api/v1/tasks',
        method: 'GET' as const,
        summary: 'List background tasks and operational status',
        schema: 'DownloadTask[]'
      },
      {
        path: '/api/v1/tasks',
        method: 'POST' as const,
        summary: 'Enqueue a background task or operation',
        schema: 'DownloadTask'
      },
      {
        path: '/api/v1/preferences',
        method: 'GET' as const,
        summary: 'Retrieve user device preferences and sync state',
        schema: 'AppPreferences'
      },
      {
        path: '/api/v1/preferences',
        method: 'PUT' as const,
        summary: 'Update application configuration and preferences',
        schema: 'AppPreferences'
      }
    ];

    for (const ep of defaultEndpoints) {
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: ep.method === 'GET' ? [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false }
          ] : [],
          body: ep.method === 'POST' || ep.method === 'PUT' ? { schema: 'Record<string, any>', example: '{\n  "name": "example"\n}' } : undefined
        },
        responses: [
          { status: ep.method === 'POST' ? 201 : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Bad request' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: 100, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  }

  return contracts;
}

function deriveBusinessRules(findings: Finding[]): BusinessRule[] {
  const rules: BusinessRule[] = [];
  let seq = 1;

  // Extract business rules from workflow and feature findings
  const ruleFindings = findings.filter(f => f.category === 'workflow' || f.category === 'feature');
  for (const finding of ruleFindings.slice(0, 3)) {
    rules.push({
      ruleId: generateId('BR', seq++),
      name: `${finding.title} Rule`,
      description: `Business logic for ${finding.title.toLowerCase()}`,
      domain: finding.category,
      logic: finding.statement,
      triggers: [`Create ${finding.title}`, `Update ${finding.title}`],
      exceptions: finding.limitations,
      epistemicStatus: finding.epistemicStatus === 'observed' ? 'inferred' : 'proposed',
      sourceFindingIds: [finding.findingId]
    });
  }

  return rules;
}

function deriveTestSpecifications(requirements: Requirement[], tasks: DevelopmentTask[]): TestSpecification[] {
  const specs: TestSpecification[] = [];
  let seq = 1;

  for (const req of requirements) {
    specs.push({
      testId: generateId('TS', seq++),
      name: `${req.title} - Acceptance Test`,
      type: 'integration',
      target: req.requirementId,
      requirementIds: [req.requirementId],
      taskIds: tasks.filter(t => t.requirementIds.includes(req.requirementId)).map(t => t.taskId),
      description: `Verify ${req.title.toLowerCase()} meets acceptance criteria`,
      steps: req.acceptanceCriteria.map((ac, i) => `${i + 1}. ${ac}`),
      expectedResult: 'All acceptance criteria pass',
      testData: { setup: 'Create test fixtures', teardown: 'Clean up test data' },
      priority: req.priority
    });
  }

  return specs;
}

function deriveDecisions(architecture: ArchitectureComponent[], targetStack: Record<string, any>): Decision[] {
  const decisions: Decision[] = [];
  let seq = 1;

  decisions.push({
    decisionId: generateId('DEC', seq++),
    title: 'Frontend Framework Selection',
    context: 'Need a modern frontend framework for the new application',
    decision: `Use ${targetStack.frontend || 'React'} for frontend development`,
    alternatives: [
      { option: 'Vue.js', rationale: 'Progressive framework with good ecosystem' },
      { option: 'Svelte', rationale: 'Compiler-based, smaller bundle size' }
    ],
    implications: ['Team must have React expertise', 'Ecosystem compatibility with chosen backend'],
    status: 'proposed',
    relatedIds: architecture.filter(a => a.type === 'frontend').map(a => a.componentId)
  });

  decisions.push({
    decisionId: generateId('DEC', seq++),
    title: 'Backend Framework Selection',
    context: 'Need a robust backend framework for API development',
    decision: `Use ${targetStack.backend || 'NestJS'} for backend development`,
    alternatives: [
      { option: 'Express.js', rationale: 'Minimal, flexible, large ecosystem' },
      { option: 'Fastify', rationale: 'High performance, low overhead' }
    ],
    implications: ['TypeScript-first development', 'Built-in dependency injection'],
    status: 'proposed',
    relatedIds: architecture.filter(a => a.type === 'backend').map(a => a.componentId)
  });

  decisions.push({
    decisionId: generateId('DEC', seq++),
    title: 'Database Selection',
    context: 'Need a database for persistent storage',
    decision: `Use ${targetStack.database || 'MongoDB'} for primary data storage`,
    alternatives: [
      { option: 'PostgreSQL', rationale: 'Relational, ACID compliant, mature' },
      { option: 'SQLite', rationale: 'Embedded, zero-config, good for small apps' }
    ],
    implications: ['Schema flexibility vs. relational integrity', 'Team familiarity with chosen DB'],
    status: 'proposed',
    relatedIds: architecture.filter(a => a.type === 'database').map(a => a.componentId)
  });

  return decisions;
}

function deriveBlockers(findings: Finding[], unknowns: Unknown[]): Blocker[] {
  const blockers: Blocker[] = [];
  let seq = 1;

  // Create blockers for unknown findings with high impact
  for (const unknown of unknowns) {
    if (unknown.impact === 'high' || unknown.impact === 'critical') {
      blockers.push({
        blockerId: generateId('BLK', seq++),
        title: `Unknown: ${unknown.topic}`,
        description: unknown.question,
        severity: unknown.impact,
        affectedTaskIds: [],
        affectedRequirementIds: unknown.relatedRequirementIds,
        status: 'open',
        resolution: undefined,
        resolvedAt: undefined
      });
    }
  }

  // Add blocker for any observed findings with low confidence
  const lowConfidenceObserved = findings.filter(f => f.epistemicStatus === 'observed' && f.confidence < 0.7);
  for (const finding of lowConfidenceObserved) {
    blockers.push({
      blockerId: generateId('BLK', seq++),
      title: `Low Confidence: ${finding.title}`,
      description: `Observed finding has confidence ${finding.confidence}: ${finding.confidenceBasis}`,
      severity: 'medium',
      affectedTaskIds: [],
      affectedRequirementIds: [],
      status: 'open',
      resolution: undefined,
      resolvedAt: undefined
    });
  }

  return blockers;
}

function deriveUnknowns(findings: Finding[], evidence: EvidenceRecord[]): Unknown[] {
  const unknowns: Unknown[] = [];
  let seq = 1;

  // Add unknown for each finding with epistemicStatus 'unknown'
  const unknownFindings = findings.filter(f => f.epistemicStatus === 'unknown');
  for (const finding of unknownFindings) {
    unknowns.push({
      unknownId: generateId('UNK', seq++),
      topic: finding.title,
      question: finding.statement,
      impact: 'medium',
      suggestedInvestigation: 'Dynamic analysis or manual verification required',
      relatedFindingIds: [finding.findingId],
      relatedRequirementIds: []
    });
  }

  // Add generic unknowns for common gaps
  unknowns.push({
    unknownId: generateId('UNK', seq++),
    topic: 'Runtime Behavior',
    question: 'How does the application behave under real-world load and edge cases?',
    impact: 'high',
    suggestedInvestigation: 'Load testing and chaos engineering in staging environment',
    relatedFindingIds: [],
    relatedRequirementIds: []
  });

  unknowns.push({
    unknownId: generateId('UNK', seq++),
    topic: 'Security Vulnerabilities',
    question: 'Are there security vulnerabilities in the original application or proposed design?',
    impact: 'critical',
    suggestedInvestigation: 'Security audit and penetration testing',
    relatedFindingIds: [],
    relatedRequirementIds: []
  });

  unknowns.push({
    unknownId: generateId('UNK', seq++),
    topic: 'Data Migration',
    question: 'How will existing user data be migrated to the new system?',
    impact: 'high',
    suggestedInvestigation: 'Analyze source data formats and design migration scripts',
    relatedFindingIds: [],
    relatedRequirementIds: []
  });

  return unknowns;
}

function deriveGaps(findings: Finding[], evidence: EvidenceRecord[]): Gap[] {
  const gaps: Gap[] = [];
  let seq = 1;

  // Gap: Missing authentication in original
  const hasAuth = findings.some(f => f.category === 'security' && f.statement.toLowerCase().includes('auth'));
  if (!hasAuth) {
    gaps.push({
      id: generateId('G', seq++),
      description: 'Original application lacks authentication mechanism',
      severity: 'high'
    });
  }

  // Gap: No API versioning
  gaps.push({
    id: generateId('G', seq++),
    description: 'No API versioning strategy observed in original application',
    severity: 'medium'
  });

  // Gap: Limited error handling
  gaps.push({
    id: generateId('G', seq++),
    description: 'Error handling and logging not observed in static analysis',
    severity: 'medium'
  });

  // Gap: No test coverage data
  gaps.push({
    id: generateId('G', seq++),
    description: 'Test coverage and quality metrics unavailable from static analysis',
    severity: 'low'
  });

  return gaps;
}

function derivePhases(requirements: Requirement[], architecture: ArchitectureComponent[]): Phase[] {
  return [
    {
      id: 'P1',
      name: 'Foundation & Core Infrastructure',
      description: 'Project setup, database, authentication, and core API infrastructure',
      dependsOn: [],
      exitCriteria: [
        'Project builds and runs locally',
        'Database migrations work',
        'Authentication endpoints functional',
        'CI/CD pipeline configured'
      ]
    },
    {
      id: 'P2',
      name: 'Core Domain Implementation',
      description: 'Implement primary business entities and their APIs',
      dependsOn: ['P1'],
      exitCriteria: [
        'All P0 requirements have working APIs',
        'Database entities created and tested',
        'Unit test coverage > 80% for core domain'
      ]
    },
    {
      id: 'P3',
      name: 'Feature Completion & Integration',
      description: 'Complete remaining features, integrate external services',
      dependsOn: ['P2'],
      exitCriteria: [
        'All P0 and P1 requirements implemented',
        'External integrations working',
        'Integration tests passing'
      ]
    },
    {
      id: 'P4',
      name: 'UI/UX Implementation',
      description: 'Build frontend screens and user workflows',
      dependsOn: ['P2'],
      exitCriteria: [
        'All screens implemented per specifications',
        'User workflows functional end-to-end',
        'Accessibility audit passed'
      ]
    },
    {
      id: 'P5',
      name: 'Testing, Security & Hardening',
      description: 'Comprehensive testing, security audit, performance optimization',
      dependsOn: ['P3', 'P4'],
      exitCriteria: [
        'E2E test suite passes',
        'Security audit completed',
        'Performance benchmarks met',
        'Load testing passed'
      ]
    },
    {
      id: 'P6',
      name: 'Deployment & Launch Preparation',
      description: 'Production deployment, monitoring, documentation',
      dependsOn: ['P5'],
      exitCriteria: [
        'Production deployment successful',
        'Monitoring and alerting configured',
        'Runbooks documented',
        'Launch checklist completed'
      ]
    }
  ];
}

function deriveTasks(
  requirements: Requirement[],
  phases: Phase[],
  architecture: ArchitectureComponent[],
  features: Feature[]
): DevelopmentTask[] {
  const tasks: DevelopmentTask[] = [];
  let seq = 1;
  let executionOrder = 1;

  // Phase P1: Foundation tasks
  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P1',
    title: 'Initialize project repository and CI/CD',
    description: 'Set up monorepo, linting, testing, and deployment pipeline',
    requirementIds: [],
    dependsOn: [],
    acceptanceCriteria: ['Repository builds', 'CI pipeline passes', 'Deploy preview works'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P1',
    title: 'Configure database and ORM',
    description: 'Set up database connection, migrations, and schema',
    requirementIds: [],
    dependsOn: [],
    acceptanceCriteria: ['Migrations run successfully', 'Schema matches design', 'Seed data works'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P1',
    title: 'Implement authentication system',
    description: 'User registration, login, JWT issuance, and token refresh',
    requirementIds: requirements.filter(r => r.title.toLowerCase().includes('auth')).map(r => r.requirementId),
    dependsOn: [],
    acceptanceCriteria: ['Register works', 'Login returns JWT', 'Refresh token works', 'Protected routes enforced'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  // Phase P2: Core domain tasks
  const rawPermPattern = /(permission:\s*android\.permission\.|android\.permission\.)/i;
  const p0Requirements = requirements.filter(r => r.priority === 'P0');
  for (const req of p0Requirements) {
    if (rawPermPattern.test(req.title) || rawPermPattern.test(req.statement)) {
      continue;
    }
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P2',
      title: req.title.startsWith('Implement ') ? req.title : `Implement ${req.title}`,
      description: req.statement,
      requirementIds: [req.requirementId],
      dependsOn: [],
      acceptanceCriteria: req.acceptanceCriteria,
      status: 'not_started',
      executionOrder: executionOrder++
    });
  }

  // Phase P3: Remaining feature tasks
  const p1Requirements = requirements.filter(r => r.priority === 'P1');
  for (const req of p1Requirements) {
    if (rawPermPattern.test(req.title) || rawPermPattern.test(req.statement)) {
      continue;
    }
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P3',
      title: req.title.startsWith('Implement ') ? req.title : `Implement ${req.title}`,
      description: req.statement,
      requirementIds: [req.requirementId],
      dependsOn: [],
      acceptanceCriteria: req.acceptanceCriteria,
      status: 'not_started',
      executionOrder: executionOrder++
    });
  }

  // Phase P4: UI tasks
  for (const feature of features.filter(f => f.category === 'ui')) {
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P4',
      title: `Build ${feature.title} screen`,
      description: `Implement UI for ${feature.title}`,
      requirementIds: feature.relatedRequirementIds,
      dependsOn: [],
      acceptanceCriteria: feature.acceptanceCriteria,
      status: 'not_started',
      executionOrder: executionOrder++
    });
  }

  // Phase P5: Testing and security tasks
  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P5',
    title: 'Write integration and E2E tests',
    description: 'Comprehensive test coverage for all critical paths',
    requirementIds: requirements.map(r => r.requirementId),
    dependsOn: tasks.filter(t => t.phaseId === 'P2' || t.phaseId === 'P3').map(t => t.taskId),
    acceptanceCriteria: ['E2E tests pass', 'Coverage > 80%', 'Critical paths covered'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P5',
    title: 'Security audit and penetration testing',
    description: 'Identify and remediate security vulnerabilities',
    requirementIds: [],
    dependsOn: [],
    acceptanceCriteria: ['No critical vulnerabilities', 'OWASP Top 10 addressed', 'Security headers configured'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  // Phase P6: Deployment tasks
  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P6',
    title: 'Configure production deployment',
    description: 'Set up production environment, monitoring, and alerting',
    requirementIds: [],
    dependsOn: tasks.filter(t => t.phaseId === 'P5').map(t => t.taskId),
    acceptanceCriteria: ['Production deploys successfully', 'Health checks pass', 'Monitoring alerts work'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  tasks.push({
    taskId: generateId('T', seq++),
    phaseId: 'P6',
    title: 'Create runbooks and operational documentation',
    description: 'Document deployment, rollback, and incident response procedures',
    requirementIds: [],
    dependsOn: [],
    acceptanceCriteria: ['Runbooks complete', 'Team trained on procedures', 'Contact lists updated'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  return tasks;
}

export function assembleBlueprint(input: BlueprintAssemblyInput): AssemblyResult {
  const startTime = Date.now();
  const warnings: string[] = [];

  // Stage 0: Verify Binary Identity against user-supplied project title
  const identityCheck = verifyBinaryIdentity(input.projectName, input.evidence);
  if (identityCheck.isMismatch && identityCheck.warningNotice) {
    warnings.push(identityCheck.warningNotice);
  }

  // Filter to only reviewed/accepted findings
  const acceptedFindings = filterAcceptedFindings(input.findings, input.reviewedFindingIds);

  if (acceptedFindings.length === 0) {
    warnings.push('No reviewed findings accepted; blueprint will be based on proposed designs only');
  }

  // Check for rejected findings that should be excluded
  const rejectedFindings = input.findings.filter(f =>
    !input.reviewedFindingIds.includes(f.findingId) && f.epistemicStatus !== 'unknown'
  );
  if (rejectedFindings.length > 0) {
    warnings.push(`${rejectedFindings.length} findings not reviewed; excluded from confirmed requirements`);
  }

  // Classify project domain
  const domain = classifyProjectDomain(
    input.projectName,
    input.projectDescription,
    input.targetStack,
    acceptedFindings,
    input.sourceArtifact
  );

  // Derive all blueprint components
  const features = deriveFeatures(acceptedFindings, input.evidence, domain, input.sourceArtifact?.kind);
  const requirements = deriveRequirements(features, acceptedFindings);
  const screenSpecs = deriveScreenSpecs(acceptedFindings, input.evidence, domain);
  const userWorkflows = deriveUserWorkflows(features, acceptedFindings, input.evidence, domain, input.projectName);
  const architecture = deriveArchitecture(features, requirements, input.targetStack, domain);
  const databaseDesign = deriveDatabaseDesign(features, requirements, domain);
  const apiContracts = deriveAPIContracts(features, architecture, domain);
  const businessRules = deriveBusinessRules(acceptedFindings);
  const phases = derivePhases(requirements, architecture);
  const tasks = deriveTasks(requirements, phases, architecture, features);
  const testSpecifications = deriveTestSpecifications(requirements, tasks);
  const decisions = deriveDecisions(architecture, input.targetStack);
  const unknowns = deriveUnknowns(input.findings, input.evidence);
  const blockers = deriveBlockers(input.findings, unknowns);
  const gaps = deriveGaps(input.findings, input.evidence);

  // Create quality report
  const qualityReport: QualityReport = {
    status: warnings.length > 0 ? 'pass_with_warnings' : 'pass',
    errors: [],
    warnings: [...warnings]
  };

  // Compute fingerprint for reproducibility
  const fingerprint = computeFingerprint(input);

  // Generation metadata
  const generation: GenerationMetadata = {
    generatedAt: new Date().toISOString(),
    generatorVersion: input.generationOptions?.generatorVersion || '1.0.0',
    inputFingerprint: fingerprint,
    reaVersion: input.sourceArtifact.reaVersion || '6.9.0',
    evidenceVersion: '1.0.0',
    findingVersion: '1.0.0',
    schemaVersion: '1.0.0',
    aiProvider: input.generationOptions?.aiProvider || null,
    aiModel: input.generationOptions?.aiModel || null,
    deterministic: input.generationOptions?.deterministic !== false,
    durationMs: Date.now() - startTime
  };

  const blueprint: Blueprint = {
    schemaVersion: '1.0.0',
    blueprintId: `BP-${String(parseInt(fingerprint.slice(0, 8), 16) % 10000).padStart(4, '0')}`,
    project: {
      name: input.projectName,
      description: input.projectDescription,
      targetStack: input.targetStack,
      intendedUse: input.intendedUse,
      domain
    },
    source: input.sourceArtifact,
    findings: acceptedFindings,
    evidence: input.evidence,
    features,
    requirements,
    screenSpecs,
    userWorkflows,
    architecture,
    databaseDesign,
    apiContracts,
    businessRules,
    phases,
    tasks,
    testSpecifications,
    decisions,
    blockers,
    unknowns,
    gaps,
    quality: qualityReport,
    generation
  };

  // Validate the blueprint
  const validation = BlueprintSchema.safeParse(blueprint);
  if (!validation.success) {
    const errors = validation.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
    return {
      blueprint,
      qualityReport: { status: 'fail', errors, warnings },
      warnings: [...warnings, ...errors],
      fingerprint
    };
  }

  return { blueprint, qualityReport, warnings, fingerprint };
}

export { computeFingerprint };