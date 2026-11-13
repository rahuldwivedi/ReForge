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

export type TargetStack = Record<string, any>;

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

  const gameImports = ['opengl', 'dinput', 'ddraw', 'sound', 'sdl', 'directx'];
  
  const isMobileTarget = frontend === 'android' || frontend === 'ios' || backend === 'android' || backend === 'ios';
  const hasGameKeywords = /\b(game|2d|shooter|arcade|gaming)\b/i.test(nameDesc);
  const hasGameImports = findings.some(f => 
    gameImports.some(imp => f.statement.toLowerCase().includes(imp) || f.title.toLowerCase().includes(imp))
  );

  // Artifact-native classification takes priority over targetStack inference
  if (artifactKind === 'android_apk') {
    return (hasGameKeywords || (hasGameImports && (nameDesc.includes('game') || nameDesc.includes('2d')))) ? 'game_2d' : 'mobile_native';
  }
  
  if (artifactKind === 'windows_pe') {
    if (hasGameKeywords || (hasGameImports && (nameDesc.includes('game') || nameDesc.includes('2d')))) {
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
    // A JAR is a packaging format, not evidence of a desktop utility.  Keep
    // it generic until reviewed findings establish a domain.
    return 'generic';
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
  
  return 'web_saas';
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

function getComponentPaths(
  category: Feature['category'],
  componentName: string,
  targetStack?: TargetStack
): { componentPath: string; stateModel: string } {
  const fe = (targetStack?.frontend || '').toLowerCase();
  const be = (targetStack?.backend || '').toLowerCase();

  const isAndroid = fe.includes('android') || fe.includes('kotlin') || (be.includes('android') && !fe.includes('react') && !fe.includes('vue'));
  const isFlutter = fe.includes('flutter');
  const isGo = be.includes('go') || be.includes('golang');
  const isJava = be.includes('spring') || be.includes('java') || fe.includes('java');
  const isVue = fe.includes('vue');
  const isPython = be.includes('python') || be.includes('fastapi') || be.includes('flask') || be.includes('django') ||
                   fe.includes('python') || fe.includes('typer') || fe.includes('click') || fe.includes('rich') ||
                   (targetStack as any)?.language?.toLowerCase().includes('python');

  const safeName = componentName || (category === 'ui' ? 'Component' : 'Service');

  if (isPython) {
    const cleanName = safeName
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    let subfolder = 'services';
    if (category === 'ui') {
      subfolder = 'cli';
    } else if (cleanName.includes('provider') || cleanName.includes('auth')) {
      subfolder = 'providers';
    } else if (category === 'data') {
      subfolder = 'models';
    }
    const componentPath = `${subfolder}/${cleanName}.py`;
    return { componentPath, stateModel: `${safeName}Model` };
  }

  if (isAndroid) {
    let componentPath: string;
    if (category === 'ui') {
      componentPath = `app/src/main/java/com/app/ui/${safeName}Screen.kt`;
    } else if (category === 'data') {
      componentPath = `app/src/main/java/com/app/data/model/${safeName}.kt`;
    } else {
      componentPath = `app/src/main/java/com/app/domain/${category}/${safeName}.kt`;
    }
    return { componentPath, stateModel: `${safeName}State` };
  }

  if (isFlutter) {
    const componentPath = category === 'ui'
      ? `client/lib/features/${safeName.toLowerCase()}.dart`
      : `client/lib/${category}/${safeName.toLowerCase()}.dart`;
    return { componentPath, stateModel: `${safeName}State` };
  }

  if (isGo) {
    const componentPath = category === 'ui'
      ? `client/src/features/${safeName}.${isVue ? 'vue' : 'tsx'}`
      : `server/internal/${category}/${safeName.toLowerCase()}.go`;
    return { componentPath, stateModel: `${safeName}State` };
  }

  if (isJava) {
    const componentPath = category === 'ui'
      ? `client/src/features/${safeName}.${isVue ? 'vue' : 'tsx'}`
      : `server/src/main/java/com/app/${category}/${safeName}.java`;
    return { componentPath, stateModel: `${safeName}State` };
  }

  // Modern web default (React / Next.js / Vue / Node.js)
  const uiExt = isVue ? 'vue' : 'tsx';
  const componentPath = category === 'ui'
    ? `client/src/features/${safeName}.${uiExt}`
    : `src/${category}/${safeName}.ts`;
  return { componentPath, stateModel: `I${safeName}State` };
}

export function isAndroidComponentFinding(finding: Finding): boolean {
  const t = finding.title.toLowerCase();
  const s = finding.statement.toLowerCase();
  return (
    /^(android\s+)?(activity|service|receiver|provider):/i.test(finding.title) ||
    /^(activity|service|receiver|provider)\b/i.test(finding.title) ||
    /\b(com\.[a-z0-9_.]+\.[a-z0-9_]+)\b/i.test(finding.title) ||
    (finding.category === 'screen' && /\b(activity|screen:\s*activity)\b/i.test(finding.title))
  );
}

interface AndroidClusterDef {
  key: string;
  title: string;
  description: string;
  category: Feature['category'];
  priority: Feature['priority'];
  pattern: RegExp;
  componentName: string;
}

const ANDROID_CAPABILITY_CLUSTERS: AndroidClusterDef[] = [
  {
    key: 'account_auth',
    title: 'Account Lifecycle, Registration & Authentication',
    description: 'Manage user registration, phone number verification, authentication tokens, and account profile lifecycle',
    category: 'security',
    priority: 'P0',
    pattern: /\b(account\w*|registration|register\w*|login|otp|verify\w*|auth\w*|identity|profile)\b/i,
    componentName: 'AccountManager'
  },
  {
    key: 'conversation_chat',
    title: 'Conversation & Chat Engine',
    description: 'Real-time messaging, conversation threads, text input, and message lifecycle management',
    category: 'feature',
    priority: 'P0',
    pattern: /\b(conversation\w*|chat\w*|messag\w*|text|inbox|compose|thread\w*)\b/i,
    componentName: 'ConversationEngine'
  },
  {
    key: 'realtime_delivery',
    title: 'Realtime Delivery & Read Receipts',
    description: 'Reliable real-time message transport, delivery state synchronization, and read receipts',
    category: 'feature',
    priority: 'P0',
    pattern: /\b(sync\w*|transport|network|push|receipt\w*|delivery|presence|gateway|socket)\b/i,
    componentName: 'RealtimeDeliveryService'
  },
  {
    key: 'media_sharing',
    title: 'Media Sharing & Voice Notes',
    description: 'Capture, compress, preview, and transmit photos, videos, audio notes, and attachments',
    category: 'feature',
    priority: 'P1',
    pattern: /\b(media\w*|audio\w*|camera\w*|gallery|storage|photo\w*|video\w*|voice\w*|document\w*|attachment\w*)\b/i,
    componentName: 'MediaSharingManager'
  },
  {
    key: 'voip_calling',
    title: 'Voice & Video Calling (VoIP)',
    description: 'Low-latency bidirectional voice and video calling over IP networks with signaling and media negotiation',
    category: 'feature',
    priority: 'P1',
    pattern: /\b(voip\w*|calling\w*|call\w*|webrtc|telephony|ring\w*)\b/i,
    componentName: 'VoipCallingService'
  },
  {
    key: 'contact_discovery',
    title: 'Contact Discovery & Address Book Integration',
    description: 'Address book synchronization, contact matching, and user directory discovery',
    category: 'feature',
    priority: 'P1',
    pattern: /\b(contact\w*|phonematching\w*|people|addressbook|picker)\b/i,
    componentName: 'ContactDiscoveryManager'
  },
  {
    key: 'status_stories',
    title: 'Status Updates & Ephemeral Stories',
    description: 'Ephemeral multimedia status updates, story viewing, and broadcast messaging',
    category: 'feature',
    priority: 'P2',
    pattern: /\b(status\w*|story\w*|updates|ephemeral|broadcast)\b/i,
    componentName: 'StatusManager'
  },
  {
    key: 'security_privacy',
    title: 'Security, Privacy & Data Protection',
    description: 'End-to-end encryption, local chat backup, biometric lock, and granular user privacy controls',
    category: 'security',
    priority: 'P0',
    pattern: /\b(privacy\w*|encrypt\w*|backup\w*|security\w*|e2e|block\w*|fingerprint|pin|lock\w*)\b/i,
    componentName: 'SecurityPrivacyManager'
  },
  {
    key: 'system_workers',
    title: 'System Integration & Background Workers',
    description: 'Background worker execution, system broadcast receivers, push notification handling, and lifecycle sync',
    category: 'feature',
    priority: 'P2',
    pattern: /\b(service\w*|receiver\w*|alarm\w*|job\w*|worker\w*|boot\w*|notification\w*|handler\w*|splitapks)\b/i,
    componentName: 'SystemWorkerService'
  },
  {
    key: 'core_navigation',
    title: 'Application Navigation & Core Screens',
    description: 'Primary application navigation hierarchy, splash presentation, and core user-facing screen coordination',
    category: 'ui',
    priority: 'P1',
    pattern: /\b(main\w*|splash\w*|home\w*|navigat\w*|screen|activity)\b/i,
    componentName: 'NavigationManager'
  }
];

export function clusterAndroidComponents(
  findings: Finding[],
  targetStack?: TargetStack,
  startSeq: number = 1
): { features: Feature[]; nextSeq: number } {
  const clusterMap = new Map<string, Finding[]>();
  for (const c of ANDROID_CAPABILITY_CLUSTERS) {
    clusterMap.set(c.key, []);
  }

  for (const f of findings) {
    const text = `${f.title} ${f.statement}`.toLowerCase();
    let matched = false;
    for (const c of ANDROID_CAPABILITY_CLUSTERS) {
      if (c.pattern.test(text)) {
        clusterMap.get(c.key)!.push(f);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusterMap.get('system_workers')!.push(f);
    }
  }

  const features: Feature[] = [];
  let seq = startSeq;

  for (const c of ANDROID_CAPABILITY_CLUSTERS) {
    const matched = clusterMap.get(c.key) || [];
    if (matched.length === 0) continue;

    const allObserved = matched.every(f => f.epistemicStatus === 'observed');
    const { componentPath, stateModel } = getComponentPaths(c.category, c.componentName, targetStack);

    const sampleComponents = matched
      .map(f => f.title.replace(/^(android\s+)?(activity|service|receiver|provider):\s*/i, '').trim())
      .filter(Boolean)
      .slice(0, 5)
      .join(', ');
    const descSuffix = sampleComponents ? ` (components: ${sampleComponents})` : '';

    features.push({
      featureId: generateId('FEAT', seq++),
      title: c.title,
      description: `${c.description}${descSuffix}`,
      category: c.category,
      priority: c.priority,
      sourceFindingIds: matched.map(f => f.findingId),
      epistemicStatus: allObserved ? 'observed' : 'inferred',
      acceptanceCriteria: [
        `${c.title} workflows and interfaces are implemented`,
        `Component lifecycle, state management, and error boundaries verified`
      ],
      relatedRequirementIds: [],
      humanOverview: `Provides ${c.title.toLowerCase()} for application users, ensuring robust operation and expected platform behavior.`,
      agentSpec: {
        componentPath,
        stateModel,
        testCriteria: [
          `Given ${c.title}, When user interacts with component, Then expected state transitions succeed.`,
          `Given network or lifecycle changes, When processed, Then errors are handled gracefully without application crash.`
        ]
      }
    });
  }

  return { features, nextSeq: seq };
}

function deriveFeatures(
  findings: Finding[],
  evidence: EvidenceRecord[],
  domain: ProjectDomainType,
  artifactKind: string = '',
  targetStack?: TargetStack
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

  // Split candidate findings into Android component declarations vs other findings
  const androidComponentFindings = candidateFindings.filter(f => isAndroidComponentFinding(f));
  const otherCandidateFindings = candidateFindings.filter(f => !isAndroidComponentFinding(f));

  if (androidComponentFindings.length > 0) {
    const clusterResult = clusterAndroidComponents(androidComponentFindings, targetStack, seq);
    features.push(...clusterResult.features);
    seq = clusterResult.nextSeq;
  }

  for (const finding of otherCandidateFindings) {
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

    const isIntentAction =
      /^((intent|broadcast|ipc)\s*action:|(android\.intent\.action\.|io\.grpc\.action\.))/i.test(finding.title) ||
      /android\.intent\.action\./i.test(finding.title) ||
      /io\.grpc\.action\./i.test(finding.title);
    if (isIntentAction) {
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
    const { componentPath, stateModel } = getComponentPaths(category, componentName, targetStack);
    const agentSpec = {
      componentPath,
      stateModel,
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
    const permComponent = getComponentPaths('security', 'PermissionManager', targetStack);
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
        componentPath: permComponent.componentPath,
        stateModel: permComponent.stateModel,
        testCriteria: [
          'Given required permissions, When checked, Then runtime status is verified'
        ]
      }
    });
  }

  // Synthesize baseline domain features when only low-level OS primitives were observed
  if (features.length === 0 || (features.length === 1 && features[0].category === 'security')) {
    if (domain === 'desktop_utility') {
      const isPython = (targetStack?.backend || '').toLowerCase().includes('python') ||
                       (targetStack?.frontend || '').toLowerCase().includes('python') ||
                       (targetStack as any)?.language?.toLowerCase().includes('python');

      const feat1Path = isPython ? 'ui/control_surface.py' : 'src/ui/ControlSurface.tsx';
      features.push({
        featureId: generateId('FEAT', seq++),
        title: 'Desktop Lifecycle & Window Environment',
        description: 'Manage main window presentation, control surface rendering, and application lifecycle events',
        category: 'ui',
        priority: 'P0',
        sourceFindingIds: candidateFindings.slice(0, 3).map(f => f.findingId),
        epistemicStatus: 'inferred',
        acceptanceCriteria: [
          'Main window renders with responsive layout and proper hardware acceleration',
          'Application window handles minimize, restore, and graceful shutdown events cleanly'
        ],
        relatedRequirementIds: [],
        humanOverview: 'Provides desktop UI presentation surface and window management for user interaction.',
        agentSpec: {
          componentPath: feat1Path,
          stateModel: 'ControlSurfaceState',
          testCriteria: [
            'Given application launch, When window initialized, Then control surface is rendered in ready state'
          ]
        }
      });

      const feat2Path = isPython ? 'services/stream_engine.py' : 'src/services/StreamEngine.ts';
      features.push({
        featureId: generateId('FEAT', seq++),
        title: 'Core Stream & Processing Engine',
        description: 'Low-latency stream capture, buffer transformation pipeline, and output routing',
        category: 'feature',
        priority: 'P0',
        sourceFindingIds: candidateFindings.slice(0, 3).map(f => f.findingId),
        epistemicStatus: 'inferred',
        acceptanceCriteria: [
          'Capture audio/media stream from selected input source with bounded buffer latency (< 20ms)',
          'Apply parameter transformations in real-time and stream processed signal to output destination'
        ],
        relatedRequirementIds: [],
        humanOverview: 'Drives the real-time processing pipeline and low-latency audio/signal transformation.',
        agentSpec: {
          componentPath: feat2Path,
          stateModel: 'StreamProcessingState',
          testCriteria: [
            'Given an active stream, When transformation enabled, Then processed output matches configured DSP parameters'
          ]
        }
      });

      const feat3Path = isPython ? 'services/preset_manager.py' : 'src/services/PresetManager.ts';
      features.push({
        featureId: generateId('FEAT', seq++),
        title: 'Preset Configuration & Parameter Persistence',
        description: 'Save, load, and edit processing presets, user preferences, and hardware device mappings',
        category: 'data',
        priority: 'P1',
        sourceFindingIds: candidateFindings.slice(0, 3).map(f => f.findingId),
        epistemicStatus: 'inferred',
        acceptanceCriteria: [
          'Persist user configuration and preset parameters to local storage across restarts',
          'Export and import preset profiles in standard JSON format'
        ],
        relatedRequirementIds: [],
        humanOverview: 'Allows users to configure, store, and switch between customized transformation presets.',
        agentSpec: {
          componentPath: feat3Path,
          stateModel: 'PresetConfigurationState',
          testCriteria: [
            'Given modified preset parameters, When saved, Then settings are persisted to local database'
          ]
        }
      });

      const feat4Path = isPython ? 'services/runtime_discovery.py' : 'src/services/RuntimeDiscovery.ts';
      features.push({
        featureId: generateId('FEAT', seq++),
        title: 'Binary Runtime Interface & Hardware I/O Discovery',
        description: 'Enumerate system audio devices, host drivers, and runtime hardware capabilities',
        category: 'api',
        priority: 'P2',
        sourceFindingIds: candidateFindings.slice(0, 3).map(f => f.findingId),
        epistemicStatus: 'unknown',
        acceptanceCriteria: [
          'Enumerate available system input and output devices with sample rates',
          'Report unsupported audio driver configurations with actionable fallback notices'
        ],
        relatedRequirementIds: [],
        humanOverview: 'Discovers available host system audio devices, driver interfaces, and hardware endpoints.',
        agentSpec: {
          componentPath: feat4Path,
          stateModel: 'DeviceDiscoveryState',
          testCriteria: [
            'Given host system with active audio devices, When enumerated, Then device list is returned'
          ]
        }
      });
    }
  }

  return features;
}

function deriveRequirements(features: Feature[], findings: Finding[]): Requirement[] {
  const requirements: Requirement[] = [];
  let seq = 1;
  const findingMap = new Map(findings.map(f => [f.findingId, f]));
  const isIntentActionOrFilter = /((intent|broadcast|ipc)\s*action:|(android\.intent\.action\.|io\.grpc\.action\.))/i;

  for (const feature of features) {
    if (isIntentActionOrFilter.test(feature.title) || isIntentActionOrFilter.test(feature.description)) {
      continue;
    }
    const sourceFinding = feature.sourceFindingIds[0];
    const finding = sourceFinding ? findingMap.get(sourceFinding) : undefined;
    if (!finding && feature.sourceFindingIds.length === 0) continue;

    const cleanStatement = feature.description
      .replace(/^(allows the application to|enables the application to|provides capability to)\s+/i, '')
      .trim();
    const statement = `The system shall support ${cleanStatement.charAt(0).toLowerCase() + cleanStatement.slice(1)}`;

    const req: Requirement = {
      requirementId: generateId('REQ', seq++),
      title: feature.title.startsWith('Implement ') ? feature.title : `Implement ${feature.title}`,
      statement,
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

function deriveScreenSpecs(
  findings: Finding[],
  evidence: EvidenceRecord[],
  domain: ProjectDomainType,
  projectName?: string,
  projectDescription?: string,
  features?: Feature[]
): ScreenSpec[] {
  // Filter out OS/kernel findings from screen candidates
  const osKernelPattern = /(kernel32|user32|gdi32|advapi32|ntdll|libc|libm|pthread|import:|pe\s+section)/i;
  const screenFindings = findings.filter(f => 
    f.category === 'screen' && 
    !osKernelPattern.test(f.title) && 
    !osKernelPattern.test(f.statement)
  );
  const specs: ScreenSpec[] = [];
  let seq = 1;

  // If messaging domain or large Android activity screen dump, synthesize cohesive screens
  const universalDomain = classifyUniversalDomain(domain, projectName, projectDescription, features);
  const isMessagingScreenDump = universalDomain === 'messaging' ||
    (domain as string) === 'messaging' ||
    (screenFindings.length > 5 && screenFindings.some(f => /com\.whatsapp|conversation|chat|voip|message/i.test(`${f.title} ${f.statement}`)));

  if (isMessagingScreenDump) {
    const messagingScreens = [
      {
        id: 'SCR-0001',
        name: 'Conversation List & Recent Chats Screen',
        componentName: 'ConversationListScreen',
        route: '/chats',
        desc: 'Displays active conversations, unread badges, and search bar',
        uiElements: [
          { elementId: 'EL-0001', type: 'container', label: 'TopAppBar with Application Title & Search Action', validation: ['Search bar triggers filtered list within 50ms'] },
          { elementId: 'EL-0002', type: 'navigation', label: 'Navigation TabBar (Chats, Status, Calls)', validation: ['Smooth swipe tab transitions'] },
          { elementId: 'EL-0003', type: 'list', label: 'Recent Chat Threads LazyColumn', validation: ['Renders at 60 FPS with avatar, title, snippet, and unread counter badge'] },
          { elementId: 'EL-0004', type: 'button', label: 'FloatingActionButton (Start New Chat)', validation: ['Opens contact picker dialog on click'] }
        ],
        navigation: [
          { from: 'SCR-0001', to: 'SCR-0002', trigger: 'Tap conversation item' },
          { from: 'SCR-0001', to: 'SCR-0005', trigger: 'Tap FloatingActionButton' },
          { from: 'SCR-0001', to: 'SCR-0006', trigger: 'Select Status tab' },
          { from: 'SCR-0001', to: 'SCR-0007', trigger: 'Select Settings in overflow menu' }
        ]
      },
      {
        id: 'SCR-0002',
        name: 'Active Chat & Message Thread Screen',
        componentName: 'ChatScreen',
        route: '/chats/{id}',
        desc: 'Message history stream, text input bar, voice note recording, and media attachment menu',
        uiElements: [
          { elementId: 'EL-0005', type: 'container', label: 'ChatTopBar with Contact Avatar, Presence Indicator & VoIP Call Buttons', validation: ['Displays online/typing state in real-time'] },
          { elementId: 'EL-0006', type: 'list', label: 'Encrypted Message Bubble Stream (LazyColumn)', validation: ['Reverse scrolling with automatic scroll-to-bottom on new message'] },
          { elementId: 'EL-0007', type: 'input', label: 'Message Input Bar with Emoji Picker & Attachment Sheet Button', validation: ['Dynamic multi-line auto-expand up to 6 lines'] },
          { elementId: 'EL-0008', type: 'button', label: 'Push-To-Talk Voice Record Mic Button & Send Button', validation: ['Hold to record voice note, swipe left to cancel'] }
        ],
        navigation: [
          { from: 'SCR-0002', to: 'SCR-0001', trigger: 'Tap back arrow' },
          { from: 'SCR-0002', to: 'SCR-0003', trigger: 'Tap media message bubble' },
          { from: 'SCR-0002', to: 'SCR-0004', trigger: 'Tap voice or video call button in top bar' }
        ]
      },
      {
        id: 'SCR-0003',
        name: 'Media Viewer & Audio Playback Screen',
        componentName: 'MediaViewerScreen',
        route: '/media',
        desc: 'Full-screen media viewer for photos, video playback, and audio waveform scrubber',
        uiElements: [
          { elementId: 'EL-0009', type: 'container', label: 'Interactive Fullscreen Media Canvas (Pinch-to-zoom & Pan)', validation: ['Smooth hardware-accelerated zoom up to 4x'] },
          { elementId: 'EL-0010', type: 'media', label: 'Audio/Video Playback Controller with Dynamic Waveform Scrub Bar', validation: ['Accurate frame seek and zero audio stutter'] },
          { elementId: 'EL-0011', type: 'button', label: 'Top Action Toolbar (Share, Forward, Save to Device)', validation: ['Exports decrypted media to sandboxed storage'] }
        ],
        navigation: [
          { from: 'SCR-0003', to: 'SCR-0002', trigger: 'Tap close/back button' }
        ]
      },
      {
        id: 'SCR-0004',
        name: 'Voice & Video Call Screen',
        componentName: 'CallScreen',
        route: '/call',
        desc: 'VoIP call interface with participant video stream, audio controls, and call state',
        uiElements: [
          { elementId: 'EL-0012', type: 'container', label: 'Full-Screen Remote Video Surface & Picture-in-Picture Local Preview', validation: ['Hardware-accelerated WebRTC rendering with zero dropped frames'] },
          { elementId: 'EL-0013', type: 'text', label: 'Call Status & Duration Header with E2EE Encryption Indicator', validation: ['Live elapsed timer and verified identity badge'] },
          { elementId: 'EL-0014', type: 'container', label: 'Call Control Dock (Mute Mic, Switch Camera, Speakerphone, Hang Up)', validation: ['Immediate audio route toggle and call termination'] }
        ],
        navigation: [
          { from: 'SCR-0004', to: 'SCR-0001', trigger: 'Call ended or rejected' }
        ]
      },
      {
        id: 'SCR-0005',
        name: 'Contact Directory & New Chat Screen',
        componentName: 'ContactPickerScreen',
        route: '/contacts',
        desc: 'Address book contact list, search filtering, and conversation initiation',
        uiElements: [
          { elementId: 'EL-0015', type: 'input', label: 'Contact Search & Filter Bar', validation: ['Instant query debouncing (150ms)'] },
          { elementId: 'EL-0016', type: 'list', label: 'Device Contact Directory with Fast Alphabetic Scrollbar', validation: ['Renders registered users with high-resolution avatar and status'] },
          { elementId: 'EL-0017', type: 'button', label: 'Create New Group & New Broadcast Actions', validation: ['Navigates to group participant selector'] }
        ],
        navigation: [
          { from: 'SCR-0005', to: 'SCR-0002', trigger: 'Tap contact item' },
          { from: 'SCR-0005', to: 'SCR-0001', trigger: 'Tap back arrow' }
        ]
      },
      {
        id: 'SCR-0006',
        name: 'Status Updates & Ephemeral Stories Screen',
        componentName: 'StatusPlaybackScreen',
        route: '/status',
        desc: 'Ephemeral multimedia story viewer with progress bar and reply input',
        uiElements: [
          { elementId: 'EL-0018', type: 'container', label: 'Segmented Multi-Story Progress Bar', validation: ['Timed auto-advance every 5 seconds per photo'] },
          { elementId: 'EL-0019', type: 'media', label: 'Fullscreen Ephemeral Media Surface with Text Caption Overlay', validation: ['Preloads next story in background'] },
          { elementId: 'EL-0020', type: 'input', label: 'Quick Reaction Emoji Bar & Text Reply Input', validation: ['Sends reply directly to sender conversation thread'] }
        ],
        navigation: [
          { from: 'SCR-0006', to: 'SCR-0001', trigger: 'Tap close or swipe down' }
        ]
      },
      {
        id: 'SCR-0007',
        name: 'Settings & Privacy Controls Screen',
        componentName: 'SettingsScreen',
        route: '/settings',
        desc: 'Account security, privacy preferences, notifications, and storage management',
        uiElements: [
          { elementId: 'EL-0021', type: 'container', label: 'Profile Header Card (Avatar, Display Name, About Snippet & QR Code)', validation: ['Opens profile editor on tap'] },
          { elementId: 'EL-0022', type: 'navigation', label: 'Account Security & Two-Step Verification Tile', validation: ['Opens PIN / Passkey security setup'] },
          { elementId: 'EL-0023', type: 'navigation', label: 'Privacy Controls Tile (Last Seen, Read Receipts, Disappearing Messages)', validation: ['Persists privacy preferences locally and synchronizes to gateway'] },
          { elementId: 'EL-0024', type: 'navigation', label: 'Storage & Network Data Usage Dashboard Tile', validation: ['Displays accurate cached media breakdown with selective clean tool'] }
        ],
        navigation: [
          { from: 'SCR-0007', to: 'SCR-0001', trigger: 'Tap back arrow' }
        ]
      }
    ];

    for (const ms of messagingScreens) {
      specs.push({
        screenId: ms.id,
        name: ms.name,
        description: ms.desc,
        route: ms.route,
        componentName: ms.componentName,
        epistemicStatus: 'proposed',
        sourceFindingIds: screenFindings.length > 0 ? screenFindings.slice(0, 5).map(f => f.findingId) : [],
        uiElements: ms.uiElements,
        navigation: ms.navigation,
        states: [
          { stateId: generateId('ST', 1), name: 'Default', description: 'Normal display state with populated data' },
          { stateId: generateId('ST', 2), name: 'Loading', description: 'Shimmer placeholder loading state' },
          { stateId: generateId('ST', 3), name: 'Error', description: 'Network disconnect or retry action banner' }
        ]
      });
    }
    return specs;
  }

  const isDesktopUtil = universalDomain === 'desktop_utility' || (domain as string) === 'desktop_utility';
  if (isDesktopUtil) {
    const utilityScreens = [
      {
        id: 'SCR-0001',
        name: 'Main Control Surface Screen',
        componentName: 'ControlSurfaceScreen',
        route: '/control',
        desc: 'Master audio control surface, input/output device selectors, VU peak meters, and stream toggle',
        uiElements: [
          { elementId: 'EL-0001', type: 'dropdown', label: 'Audio Input Device Selector', validation: ['Lists verified host recording endpoints with sample rate indicators'] },
          { elementId: 'EL-0002', type: 'dropdown', label: 'Audio Output Destination Selector', validation: ['Lists verified host playback endpoints'] },
          { elementId: 'EL-0003', type: 'media', label: 'Real-time VU Peak Level Meter Canvas', validation: ['Refreshes at 60 FPS displaying peak and RMS dB levels'] },
          { elementId: 'EL-0004', type: 'switch', label: 'Master DSP Processing Enable/Bypass Toggle', validation: ['Engages real-time processing chain within 10ms without audio pops'] }
        ],
        navigation: [
          { from: 'SCR-0001', to: 'SCR-0002', trigger: 'Click Preset Editor tab' },
          { from: 'SCR-0001', to: 'SCR-0003', trigger: 'Click Settings button in toolbar' }
        ]
      },
      {
        id: 'SCR-0002',
        name: 'Preset Editor & Parameter Configuration Screen',
        componentName: 'PresetEditorScreen',
        route: '/presets',
        desc: 'Interactive parameter sliders for pitch, formant, wet/dry mix, and preset management list',
        uiElements: [
          { elementId: 'EL-0005', type: 'list', label: 'Preset Profile List View', validation: ['Displays active and saved preset cards with quick-select button'] },
          { elementId: 'EL-0006', type: 'slider', label: 'Pitch Shift Slider (-12 to +12 Semitones)', validation: ['Updates transformation pitch offset in real-time'] },
          { elementId: 'EL-0007', type: 'slider', label: 'Formant Scaling & Correction Slider', validation: ['Applies formant adjustment retaining natural speech balance'] },
          { elementId: 'EL-0008', type: 'slider', label: 'Dry / Wet Signal Mix Ratio Slider', validation: ['Blends unprocessed and processed audio from 0% to 100%'] },
          { elementId: 'EL-0009', type: 'button', label: 'Save / Export Preset Profile Actions', validation: ['Persists preset record to local SQLite storage or exports JSON'] }
        ],
        navigation: [
          { from: 'SCR-0002', to: 'SCR-0001', trigger: 'Click Back to Control Surface' }
        ]
      },
      {
        id: 'SCR-0003',
        name: 'Hardware Settings & Audio Engine Dialog',
        componentName: 'SettingsDialogScreen',
        route: '/settings',
        desc: 'Audio driver selection (WASAPI/DirectSound/ALSA), buffer frame size, and diagnostic logs',
        uiElements: [
          { elementId: 'EL-0010', type: 'dropdown', label: 'Audio Host Driver Architecture Selector', validation: ['Enumerates host audio APIs and driver backends'] },
          { elementId: 'EL-0011', type: 'dropdown', label: 'Buffer Frame Size Selector (64 to 1024 samples)', validation: ['Adjusts processing buffer and reports estimated round-trip latency'] },
          { elementId: 'EL-0012', type: 'container', label: 'Diagnostic Log Console & Latency Health Monitor', validation: ['Streams real-time buffer underrun and stream performance telemetry'] }
        ],
        navigation: [
          { from: 'SCR-0003', to: 'SCR-0001', trigger: 'Click Close / Apply Settings' }
        ]
      }
    ];

    for (const us of utilityScreens) {
      specs.push({
        screenId: us.id,
        name: us.name,
        description: us.desc,
        route: us.route,
        componentName: us.componentName,
        epistemicStatus: 'proposed',
        sourceFindingIds: screenFindings.length > 0 ? screenFindings.slice(0, 5).map(f => f.findingId) : [],
        uiElements: us.uiElements,
        navigation: us.navigation,
        states: [
          { stateId: generateId('ST', 1), name: 'Default', description: 'Active ready control state' },
          { stateId: generateId('ST', 2), name: 'Processing', description: 'Real-time audio stream actively processing' },
          { stateId: generateId('ST', 3), name: 'DeviceError', description: 'Hardware device disconnected or driver error state' }
        ]
      });
    }
    return specs;
  }

  for (const finding of screenFindings) {
    const spec: ScreenSpec = {
      screenId: generateId('SCR', seq++),
      name: finding.title.replace(/^Screen:?\s*/i, ''),
      description: finding.statement,
      route: undefined,
      componentName: undefined,
      epistemicStatus: finding.epistemicStatus,
      sourceFindingIds: [finding.findingId],
      uiElements: [
        { elementId: generateId('EL', 1), type: 'container', label: `${finding.title.replace(/^Screen:?\s*/i, '')} Container`, validation: ['Renders without error'] }
      ],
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
    const universalDomain = classifyUniversalDomain(domain, projectName, undefined, features);
    if (universalDomain === 'messaging' || (domain as string) === 'messaging') {
      const templates = [
        {
          name: 'Account Onboarding & SMS Verification',
          description: 'User enters phone number, verifies via SMS OTP, establishes cryptographic identity keys, and initializes user profile.',
          actor: 'Mobile User',
          steps: [
            { stepId: 'STEP-0001', description: 'Enter phone number and request SMS verification code', expectedOutcome: 'SMS gateway dispatches verification OTP' },
            { stepId: 'STEP-0002', description: 'Enter 6-digit verification code and verify with server', expectedOutcome: 'Authentication session token issued and cryptographic identity keys stored in Keystore' },
            { stepId: 'STEP-0003', description: 'Set display name and optional profile avatar', expectedOutcome: 'Profile synchronized and main chat list rendered' }
          ],
          preconditions: ['Device online with valid cellular or Wi-Fi network'],
          postconditions: ['Account active and local conversation database initialized']
        },
        {
          name: 'Real-time Messaging & Delivery Receipts',
          description: 'User navigates to a conversation thread, sends a text message or voice note, and tracks delivery and read status receipts.',
          actor: 'Mobile Chatter',
          steps: [
            { stepId: 'STEP-0001', description: 'Select contact or conversation from active chat list', expectedOutcome: 'Chat thread loads message history from local Room SQLite database' },
            { stepId: 'STEP-0002', description: 'Compose text message or record voice note and tap send', expectedOutcome: 'Message saved locally with pending status and dispatched over WebSocket' },
            { stepId: 'STEP-0003', description: 'Server acks transmission and recipient returns delivery receipt', expectedOutcome: 'Message status updates from clock icon to single checkmark to double checkmark' }
          ],
          preconditions: ['User authenticated and inside active conversation thread'],
          postconditions: ['Message persisted locally and delivered to recipient']
        },
        {
          name: 'Media Attachment Capture & Sharing',
          description: 'User captures a photo, selects a video from gallery, or records an audio note with compression and secure transport.',
          actor: 'Mobile Chatter',
          steps: [
            { stepId: 'STEP-0001', description: 'Tap attachment icon and select Camera, Gallery, or Voice Note', expectedOutcome: 'Media picker or audio recorder opens with necessary runtime permissions' },
            { stepId: 'STEP-0002', description: 'Capture media and preview with optional caption', expectedOutcome: 'Media compressed locally and thumbnail generated' },
            { stepId: 'STEP-0003', description: 'Upload encrypted media payload and send media message', expectedOutcome: 'Media message rendered in chat stream with inline progress and playback controls' }
          ],
          preconditions: ['Camera and storage/microphone permissions granted'],
          postconditions: ['Encrypted media stored in app sandbox and transferred successfully']
        },
        {
          name: 'Privacy Settings & Biometric App Lock',
          description: 'User manages read receipts, profile visibility, disappearing messages, and biometric lock protection.',
          actor: 'Privacy-Conscious User',
          steps: [
            { stepId: 'STEP-0001', description: 'Navigate to Settings -> Privacy menu', expectedOutcome: 'Privacy configuration loaded from DataStore preferences' },
            { stepId: 'STEP-0002', description: 'Toggle read receipts, last seen visibility, or app lock timeout', expectedOutcome: 'Updated privacy preferences persisted and enforced immediately' },
            { stepId: 'STEP-0003', description: 'Background application and re-open to verify biometric lock', expectedOutcome: 'Fingerprint/Face biometric prompt displayed before revealing conversations' }
          ],
          preconditions: ['User authenticated and inside settings menu'],
          postconditions: ['Privacy and security settings active across application lifecycle']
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
    } else if (domain === 'mobile_native') {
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
    } else if (domain === 'desktop_utility' || universalDomain === 'desktop_utility') {
      const templates = [
        {
          name: 'Application Launch & Audio Device Discovery',
          description: 'User launches application, host audio interfaces are enumerated, cached user preferences are loaded from SQLite, and the main control surface is rendered in ready state.',
          actor: 'Desktop User',
          steps: [
            { stepId: 'STEP-0001', description: 'Launch application executable', expectedOutcome: 'Application initializes main window surface and loads local SQLite configuration' },
            { stepId: 'STEP-0002', description: 'Enumerate system audio input and output devices', expectedOutcome: 'Host audio endpoints detected and populated in selector dropdowns' },
            { stepId: 'STEP-0003', description: 'Restore active preset and audio device mappings', expectedOutcome: 'Control surface rendered with persisted volume, buffer size, and active preset' }
          ],
          preconditions: ['Host OS has audio drivers and sound devices installed'],
          postconditions: ['Application in ready state waiting for user trigger']
        },
        {
          name: 'Real-Time Audio Stream Processing & Effect Tuning',
          description: 'User toggles master processing, adjusts real-time pitch shift, formant scaling, or wet/dry mix, and monitors output on VU meters.',
          actor: 'Audio Creator',
          steps: [
            { stepId: 'STEP-0001', description: 'Toggle Master Processing button to active', expectedOutcome: 'Low-latency ring buffer starts capturing input audio and routes through DSP worker' },
            { stepId: 'STEP-0002', description: 'Adjust pitch or formant sliders in real time', expectedOutcome: 'DSP filter recalculates transformation parameters with < 15ms latency' },
            { stepId: 'STEP-0003', description: 'Inspect output signal on real-time VU peak meter', expectedOutcome: 'Meter shows dynamic visual feedback without audio clipping' }
          ],
          preconditions: ['Audio devices selected and processing engine ready'],
          postconditions: ['Processed audio stream delivered to configured output destination']
        },
        {
          name: 'Preset Profile Creation, Persistence & Export',
          description: 'User modifies DSP transformation parameters, saves them as a new custom preset profile, and exports profile to JSON.',
          actor: 'Power User',
          steps: [
            { stepId: 'STEP-0001', description: 'Adjust parameters and click Save as New Preset', expectedOutcome: 'Dialog prompts for preset name and profile metadata' },
            { stepId: 'STEP-0002', description: 'Confirm preset save with name "Deep Radio"', expectedOutcome: 'Preset record committed to local SQLite database' },
            { stepId: 'STEP-0003', description: 'Click Export Preset to generate JSON profile file', expectedOutcome: 'Portable JSON file exported to user filesystem' }
          ],
          preconditions: ['Custom parameter configuration established'],
          postconditions: ['Preset saved locally and exported for external sharing']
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

function deriveArchitecture(
  features: Feature[],
  requirements: Requirement[],
  targetStack: Record<string, any>,
  domain: ProjectDomainType,
  projectName?: string,
  projectDescription?: string,
  artifactKind?: string
): ArchitectureComponent[] {
  const components: ArchitectureComponent[] = [];
  let seq = 1;

  // Filter out OS/kernel findings from integration candidates
  const osKernelPattern = /(kernel32|user32|gdi32|advapi32|ntdll|libc|libm|pthread|import:|pe\s+section)/i;
  const apiFindings = features.filter(f => 
    (f.category === 'api' || f.category === 'integration') &&
    !osKernelPattern.test(f.title) &&
    !osKernelPattern.test(f.description)
  );

  const universalDomain = classifyUniversalDomain(domain, projectName, projectDescription, features);

  if (universalDomain === 'messaging') {
    // Dedicated Real-Time Messaging Architecture (WhatsApp / Signal / Modern Chat App)
    const arch1 = generateId('ARCH', seq++);
    components.push({
      componentId: arch1,
      name: 'Client Presentation & UI Tier',
      type: 'frontend',
      responsibility: 'Jetpack Compose UI components, reactive view state flows, navigation graphs, and local user interactions',
      technology: targetStack.frontend || 'Android Jetpack Compose / Kotlin Flow',
      interfaces: [
        { name: 'UI State Flow Observers', protocol: 'Kotlin StateFlow / Coroutines', contract: undefined },
        { name: 'Navigation Router', protocol: 'Android Jetpack Navigation', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch2 = generateId('ARCH', seq++);
    components.push({
      componentId: arch2,
      name: 'Local Encrypted Persistence Tier',
      type: 'database',
      responsibility: 'Encrypted message caching, conversation threads, contact directory, and offline sync queue with Room DAO and SQLCipher',
      technology: targetStack.database || 'Room SQLite / SQLCipher / Jetpack DataStore',
      interfaces: [
        { name: 'Conversation DAO', protocol: 'Room Flow Queries', contract: undefined },
        { name: 'Encrypted KeyStore', protocol: 'Android Keystore Provider', contract: undefined }
      ],
      dependsOn: [arch1],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch3 = generateId('ARCH', seq++);
    components.push({
      componentId: arch3,
      name: 'Real-Time Transport & Gateway Tier',
      type: 'service',
      responsibility: 'Bidirectional WebSocket connection, message framing protocol, delivery receipts, typing indicators, and presence synchronization',
      technology: targetStack.backend || 'WebSocket Gateway / OkHttp / Netty / Coroutines',
      interfaces: [
        { name: 'WebSocket Framing Gateway', protocol: 'WSS / Protobuf Framing', contract: undefined },
        { name: 'Delivery Receipt Dispatcher', protocol: 'JSON / Binary Protocol', contract: undefined }
      ],
      dependsOn: [arch1, arch2],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch4 = generateId('ARCH', seq++);
    components.push({
      componentId: arch4,
      name: 'End-to-End Cryptography Engine',
      type: 'service',
      responsibility: 'Signal Protocol double ratchet session management, pre-key bundle generation, identity verification, and message payload encryption/decryption',
      technology: 'Signal Protocol / Libsignal Client / Curve25519 & AES-GCM',
      interfaces: [
        { name: 'Ratchet Session Manager', protocol: 'Native Crypto Binding', contract: undefined },
        { name: 'Pre-Key Distribution Client', protocol: 'REST HTTPS', contract: undefined }
      ],
      dependsOn: [arch2, arch3],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch5 = generateId('ARCH', seq++);
    components.push({
      componentId: arch5,
      name: 'Media Pipeline & Storage Sandbox',
      type: 'worker',
      responsibility: 'Client-side media compression (image resizing, video transcoding), audio note AAC encoding, chunked encrypted upload/download to CDN',
      technology: 'Android MediaCodec / FFmpeg / Exponent CDN / WorkManager',
      interfaces: [
        { name: 'Media Chunk Uploader', protocol: 'HTTPS Multipart Chunking', contract: undefined },
        { name: 'Voice Note Recorder', protocol: 'Android AudioRecord / MediaRecorder', contract: undefined }
      ],
      dependsOn: [arch1, arch2],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch6 = generateId('ARCH', seq++);
    components.push({
      componentId: arch6,
      name: 'VoIP Signaling & Media Engine',
      type: 'service',
      responsibility: 'Peer-to-peer audio/video call setup, WebRTC SDP signaling exchange, ICE/STUN/TURN negotiation, and Opus/VP8 codec pipeline',
      technology: 'WebRTC / STUN / TURN / Android Telecom Framework',
      interfaces: [
        { name: 'Call Signaling Protocol', protocol: 'WebSocket JSON-RPC / Protobuf', contract: undefined },
        { name: 'PeerConnection Stream Engine', protocol: 'SRTP / WebSockets', contract: undefined }
      ],
      dependsOn: [arch3],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'media_pipeline' || universalDomain === 'cli_tool') {
    // Modular CLI & Media Pipeline Engine
    const arch1 = generateId('ARCH', seq++);
    components.push({
      componentId: arch1,
      name: 'Command Parser & CLI Interface Tier',
      type: 'frontend',
      responsibility: 'CLI command routing, subcommand dispatch (generate, render, preview, config), argument validation, and terminal formatting',
      technology: targetStack.cli || targetStack.frontend || 'Click / Typer / Rich Terminal UI',
      interfaces: [
        { name: 'CLI Command Dispatcher', protocol: 'Terminal CLI', contract: 'API-0001' },
        { name: 'Terminal Reporter', protocol: 'ANSI / Rich Console', contract: undefined }
      ],
      dependsOn: [],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch2 = generateId('ARCH', seq++);
    components.push({
      componentId: arch2,
      name: 'Asset Generation & Pipeline Engine',
      type: 'service',
      responsibility: 'AI script generation, LLM prompt orchestration, voice synthesis (TTS), and subtitle alignment (Whisper)',
      technology: targetStack.backend || 'Python AsyncIO / AI SDKs (OpenAI, ElevenLabs, Whisper)',
      interfaces: [
        { name: 'Asset Pipeline Orchestrator', protocol: 'Internal Service', contract: undefined },
        { name: 'TTS Voice Synthesizer', protocol: 'REST / Streaming API', contract: undefined },
        { name: 'Subtitle Aligner', protocol: 'Whisper Model Interface', contract: undefined }
      ],
      dependsOn: [arch1],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch3 = generateId('ARCH', seq++);
    components.push({
      componentId: arch3,
      name: 'Audio-Video Muxing Worker & Render Engine',
      type: 'worker',
      responsibility: 'FFmpeg subprocess execution, audio-video stitching, dynamic caption burning, pan/zoom effects, and final video encoding',
      technology: 'FFmpeg / MoviePy Native Worker Subsystem',
      interfaces: [
        { name: 'Stitching Pipeline Controller', protocol: 'FFmpeg CLI / Subprocess', contract: 'API-0002' },
        { name: 'Muxing Worker', protocol: 'Process Pipe', contract: undefined }
      ],
      dependsOn: [arch2],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch4 = generateId('ARCH', seq++);
    components.push({
      componentId: arch4,
      name: 'Local Cache & Artifact Vault',
      type: 'database',
      responsibility: 'Local disk storage and caching for audio stems, video segments, subtitle JSONs, project metadata, and generated media files',
      technology: targetStack.database || 'Local Filesystem Storage / SQLite / JSON Vault',
      interfaces: [
        { name: 'Artifact Vault Interface', protocol: 'Filesystem / POSIX IO', contract: undefined },
        { name: 'Local Config Store', protocol: 'JSON / TOML', contract: undefined }
      ],
      dependsOn: [arch3],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'desktop_utility' || domain === 'desktop_utility') {
    // Dedicated Desktop Utility & Signal Processing Architecture
    const demangledFeatures = features.filter(f =>
      f.title.startsWith('Demangled Class:') ||
      f.title.startsWith('.NET ')
    );

    const hasElectronAsar = artifactKind === 'electron_asar' || features.some(f => f.title.startsWith('IPC Channel:'));

    const arch1 = generateId('ARCH', seq++);
    components.push({
      componentId: arch1,
      name: hasElectronAsar ? 'Electron Desktop & React UI Presentation Tier' : 'Desktop GUI Presentation Tier',
      type: 'frontend',
      responsibility: hasElectronAsar
        ? 'Desktop window lifecycle, React user interface, Redux state management, and Electron preload IPC bridge'
        : 'Desktop window lifecycle, control surface rendering, preset manager UI, and audio device selectors',
      technology: hasElectronAsar
        ? (targetStack.frontend || 'Electron + React 19 + Redux Toolkit')
        : (targetStack.frontend || (targetStack.backend?.toLowerCase().includes('python') ? 'PySide6 / Qt' : 'Desktop GUI Framework')),
      interfaces: [
        { name: 'Control Surface Signals', protocol: hasElectronAsar ? 'React Synthetic Events & Redux Store' : 'Qt Signals & Slots / Event Bus', contract: undefined },
        { name: 'Device Selection Controller', protocol: 'Internal UI Event Handler', contract: undefined },
        ...(hasElectronAsar ? [{ name: 'IPC Preload Bridge', protocol: 'Electron contextBridge / ipcRenderer', contract: undefined }] : [])
      ],
      dependsOn: [],
      epistemicStatus: hasElectronAsar ? 'observed' : 'proposed',
      sourceFindingIds: []
    });

    if (demangledFeatures.length > 0) {
      // Map authentic demangled class hierarchies directly into domain model components
      for (const feat of demangledFeatures) {
        const rawName = feat.title.replace(/^(Demangled Class|\.NET (?:class|interface|struct)):\s*/i, '').trim();
        const cleanName = rawName.split('(')[0].replace(/::/g, '.').trim();
        const archId = generateId('ARCH', seq++);

        const methodMatches = feat.description.match(/methods:\s*([^.]+)/i);
        const methodList = methodMatches ? methodMatches[1].split(',').map(m => m.trim()).filter(Boolean) : [];
        const interfaces = methodList.length > 0
          ? methodList.map(m => ({ name: `${m} Interface`, protocol: 'Native Method Invocation', contract: undefined }))
          : [{ name: `${cleanName} API`, protocol: 'Native Method Invocation', contract: undefined }];

        components.push({
          componentId: archId,
          name: `${cleanName} Domain Model`,
          type: 'service',
          responsibility: `Authentic domain subsystem derived from demangled native symbols: ${feat.description}`,
          technology: feat.title.startsWith('.NET') ? 'C# / .NET CLR Managed Assembly' : 'C++ / Demangled Native Implementation',
          interfaces,
          dependsOn: [arch1],
          epistemicStatus: 'observed',
          sourceFindingIds: feat.sourceFindingIds
        });
      }
    } else {
      // Fallback synthesis when no authentic native symbols exist
      const arch2 = generateId('ARCH', seq++);
      components.push({
        componentId: arch2,
        name: 'Core Processing & Dispatch Engine',
        type: 'service',
        responsibility: 'Low-latency stream buffer coordinator, parameter transformation worker thread, and DSP effect chain',
        technology: targetStack.backend || 'Multi-threaded DSP Worker / Ring Buffer Pipeline',
        interfaces: [
          { name: 'Stream Controller', protocol: 'Local Process IPC', contract: 'API-0001' },
          { name: 'Parameter Dispatcher', protocol: 'Thread-safe Queue', contract: undefined }
        ],
        dependsOn: [arch1],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });

      const arch3 = generateId('ARCH', seq++);
      components.push({
        componentId: arch3,
        name: 'Hardware Audio I/O Subsystem',
        type: 'service',
        responsibility: 'Host audio device enumeration, low-latency stream capture, output routing, and driver interface',
        technology: 'WASAPI / PortAudio / Low-Latency Audio Subsystem',
        interfaces: [
          { name: 'Audio Driver Interface', protocol: 'Host OS Audio API', contract: undefined },
          { name: 'Device Enumeration API', protocol: 'Internal Driver Query', contract: undefined }
        ],
        dependsOn: [arch2],
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }

    const arch4 = generateId('ARCH', seq++);
    components.push({
      componentId: arch4,
      name: 'Local Persistence & Configuration Store',
      type: 'database',
      responsibility: 'Local storage for preset profiles, hardware device mappings, audio engine configurations, and session state',
      technology: targetStack.database || (targetStack.backend?.toLowerCase().includes('python') ? 'SQLite / SQLAlchemy' : 'SQLite / Local Storage'),
      interfaces: [
        { name: 'Preset Repository', protocol: 'Local Database Queries', contract: undefined },
        { name: 'Config Storage', protocol: 'JSON / SQLite', contract: undefined }
      ],
      dependsOn: [arch1],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (domain === 'game_2d') {
    const isAndroidTarget = (targetStack.frontend || '').toLowerCase().includes('android') || (targetStack.backend || '').toLowerCase().includes('android');

    // Game Client & Presentation Tier
    components.push({
      componentId: generateId('ARCH', seq++),
      name: 'Game Client & Presentation Tier',
      type: 'frontend',
      responsibility: 'SurfaceView / Jetpack Compose rendering, input handling, and user-facing game screens',
      technology: targetStack.frontend || (isAndroidTarget ? 'Android Native / SurfaceView / Jetpack Compose' : 'Native 2D Canvas / WebGL'),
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
      technology: isAndroidTarget ? 'Android SoundPool / Oboe / AssetManager' : (targetStack.language?.toLowerCase().includes('python') ? 'PyGame / SoundDevice' : 'OpenAL / AudioEngine'),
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
      technology: isAndroidTarget ? 'Android Room SQLite / Jetpack DataStore' : (targetStack.database || 'SQLite / Local Storage'),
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
    const arch1 = generateId('ARCH', seq++);
    components.push({
      componentId: arch1,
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

    const arch2 = generateId('ARCH', seq++);
    components.push({
      componentId: arch2,
      name: 'Domain Application & Service Tier',
      type: 'service',
      responsibility: 'Application lifecycle management, domain use cases, and background synchronization',
      technology: 'Android WorkManager / Kotlin Coroutines',
      interfaces: [
        { name: 'Use Case Dispatcher', protocol: 'Internal Coroutine', contract: undefined },
        { name: 'WorkManager Background Scheduler', protocol: 'Android System Service', contract: undefined }
      ],
      dependsOn: [arch1],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch3 = generateId('ARCH', seq++);
    components.push({
      componentId: arch3,
      name: 'Local Persistence & Cache Engine',
      type: 'database',
      responsibility: 'Local offline-first database, preferences storage, and cached resource management',
      technology: targetStack.database || 'Android Room SQLite / Jetpack DataStore',
      interfaces: [
        { name: 'Room DAO Layer', protocol: 'SQLite / Room', contract: undefined },
        { name: 'Encrypted DataStore Preferences', protocol: 'DataStore Protocol', contract: undefined }
      ],
      dependsOn: [arch2],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    const arch4 = generateId('ARCH', seq++);
    components.push({
      componentId: arch4,
      name: 'Remote Network & Sync Layer',
      type: 'gateway',
      responsibility: 'REST API client, TLS certificate pinning, payload serialization, and retry policy',
      technology: 'Retrofit 2 / OkHttp / Kotlinx Serialization',
      interfaces: [
        { name: 'REST Client Interface', protocol: 'HTTPS / JSON', contract: 'API-0001' }
      ],
      dependsOn: [arch2],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else {
    // Web SaaS / Desktop Utility - Original 3-tier architecture
    const archFe = generateId('ARCH', seq++);
    components.push({
      componentId: archFe,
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

    const archBe = generateId('ARCH', seq++);
    components.push({
      componentId: archBe,
      name: 'Backend API Service',
      type: 'backend',
      responsibility: 'Business logic, authentication, and data access',
      technology: targetStack.backend || 'NestJS',
      interfaces: [
        { name: 'REST API', protocol: 'HTTP/REST', contract: 'API-0001' },
        { name: 'Database', protocol: 'Native Driver', contract: 'DB-0001' }
      ],
      dependsOn: [archFe],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    // Database component
    const archDb = generateId('ARCH', seq++);
    components.push({
      componentId: archDb,
      name: 'Primary Database',
      type: 'database',
      responsibility: 'Persistent data storage',
      technology: targetStack.database || 'MongoDB',
      interfaces: [
        { name: 'Database Connection', protocol: 'Native Driver', contract: 'DB-0001' }
      ],
      dependsOn: [archBe],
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
        dependsOn: [archBe],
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

export type UniversalDomain =
  | 'auth'
  | 'messaging'
  | 'commerce'
  | 'productivity'
  | 'package_manager'
  | 'media_pipeline'
  | 'cli_tool'
  | 'desktop_utility'
  | 'generic';

export function classifyUniversalDomain(
  domain?: ProjectDomainType,
  projectName?: string,
  projectDescription?: string,
  features: Feature[] = []
): UniversalDomain {
  const combined = [
    domain || '',
    projectName || '',
    projectDescription || '',
    ...features.map(f => `${f.title} ${f.description}`)
  ].join(' ').toLowerCase();

  // 1. Messaging / Chat / Communications (Evaluated before media_pipeline and cli_tool to prevent audio/voice notes from poisoning domain)
  const isMessaging =
    /\b(messag\w*|chat\w*|conversation\w*|whatsapp|telegram|signal|sms|inbox|direct[-_ ]message|im[-_ ]client)\b/i.test(combined) ||
    (domain && (domain.includes('communication') || domain.includes('messaging')));
  if (isMessaging) {
    return 'messaging';
  }

  // 2. Media Pipeline / Video Generation / Audio-Video Processing
  // Requires affirmative video/rendering pipeline keywords (standalone words audio and voice do NOT trigger media pipeline)
  const isMediaPipeline =
    /\b(moviepy|ffmpeg|tts|whisper|storyclip|transcrib\w*|subtitles?|video[-_ ]render\w*|video[-_ ]gen\w*|clip[-_ ]stitch\w*)\b/i.test(combined) ||
    /\b(video\s+(generation|rendering|editor|pipeline|clip))\b/i.test(combined) ||
    (domain && (domain.includes('media_pipeline') || domain.includes('video_generation')));
  if (isMediaPipeline) {
    return 'media_pipeline';
  }

  // 3. CLI / Terminal Tool (Only if not already classified as messaging, mobile_native, or game_2d)
  const isCliTool =
    /\b(cli|terminal|command[-_ ]line|argparse|click|typer|cobra|clap)\b/i.test(combined) ||
    (domain && (domain.includes('cli') || domain.includes('terminal')));
  if (isCliTool && domain !== 'mobile_native' && domain !== 'game_2d' && (domain as string) !== 'messaging') {
    return 'cli_tool';
  }

  // 4. Explicit Audio / Voice / DSP Desktop Utility
  if (
    /\b(voice[-_ ]changer|sound[-_ ]changer|audio[-_ ]effect|dsp[-_ ]tool)\b/i.test(combined)
  ) {
    return 'desktop_utility';
  }

  // 5. Auth / Identity / Security
  if (
    /\b(auth|authenticat\w*|identit\w*|credential\w*|totp|hotp|otp|2fa|mfa|security)\b/i.test(combined) ||
    (domain && (domain.includes('auth') || domain.includes('security')))
  ) {
    return 'auth';
  }

  // 6. Package Manager / App Distribution (matched before productivity to avoid 'uptodown' -> 'todo' collision)
  if (
    /\b(package\w*|installer\w*|appstore|downloader|splitapk|uptodown|distribution|apkinstaller)\b/i.test(combined)
  ) {
    return 'package_manager';
  }

  // 7. Commerce / Finance / Billing
  if (
    /\b(commerce|checkout|payment\w*|order\w*|cart|invoice\w*|billing|finance)\b/i.test(combined) ||
    (/\bstore\b/i.test(combined) && /\b(buy|product\w*|price\w*)\b/i.test(combined)) ||
    (domain && (domain.includes('commerce') || domain.includes('finance')))
  ) {
    return 'commerce';
  }

  // 8. Productivity / Tasks / Notes
  if (
    /\b(task\w*|todo\w*|productivity|note\w*|document\w*|workspace\w*)\b/i.test(combined)
  ) {
    return 'productivity';
  }

  // 8b. Generic Desktop Utility fallback (only after auth, package_manager, commerce, productivity)
  if (
    domain === 'desktop_utility' ||
    /\b(desktop[-_ ]utility|utility|changer|converter|enhancement)\b/i.test(combined)
  ) {
    return 'desktop_utility';
  }

  return 'generic';
}

function isAuthDomain(domain?: ProjectDomainType, projectName?: string, features: Feature[] = []): boolean {
  return classifyUniversalDomain(domain, projectName, undefined, features) === 'auth';
}

function isPackageManagerDomain(projectName?: string, features: Feature[] = []): boolean {
  return classifyUniversalDomain(undefined, projectName, undefined, features) === 'package_manager';
}

function deriveDatabaseDesign(
  features: Feature[],
  requirements: Requirement[],
  domain?: ProjectDomainType,
  projectName?: string,
  projectDescription?: string
): DatabaseEntity[] {
  const entities: DatabaseEntity[] = [];
  let seq = 1;

  const cleanDataFeatures = features.filter(
    f => (f.category === 'data' || f.category === 'feature') && !isNonDataComponentFeature(f.title)
  );

  const universalDomain = classifyUniversalDomain(domain, projectName, projectDescription, features);

  const isAudioDspUtility = /\b(audio|voice|sound|pitch|formant|dsp|miniaudio|alsa|pulseaudio|vst)\b/i.test(
    `${projectName} ${projectDescription || ''} ${features.map(f => `${f.title} ${f.description}`).join(' ')}`
  );

  if (universalDomain === 'desktop_utility' && isAudioDspUtility) {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'UserPreferences',
      description: 'Local user preferences, window geometry, selected audio devices, and processing defaults',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique preferences record identifier' },
        { name: 'theme', type: 'string', required: true, description: 'UI theme mode (dark, light, system)' },
        { name: 'inputDeviceId', type: 'string', required: false, description: 'Selected hardware audio input device ID' },
        { name: 'outputDeviceId', type: 'string', required: false, description: 'Selected hardware audio output device ID' },
        { name: 'sampleRate', type: 'number', required: true, description: 'Target audio sample rate in Hz (e.g. 44100, 48000)' },
        { name: 'bufferSize', type: 'number', required: true, description: 'Audio processing buffer frame size (e.g. 256, 512)' },
        { name: 'startMinimized', type: 'boolean', required: true, description: 'Launch minimized to system tray' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'PresetProfile',
      description: 'Named audio transformation presets, DSP parameters, and filter coefficients',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique preset identifier' },
        { name: 'name', type: 'string', required: true, description: 'Display name of the preset profile' },
        { name: 'isDefault', type: 'boolean', required: true, description: 'Whether this preset is a factory default' },
        { name: 'pitchShiftSemi', type: 'number', required: true, description: 'Pitch shift offset in semitones (-12 to +12)' },
        { name: 'formantCorrection', type: 'number', required: true, description: 'Formant scale factor (0.5 to 2.0)' },
        { name: 'dryWetMix', type: 'number', required: true, description: 'Wet/Dry mix balance ratio (0.0 to 1.0)' },
        { name: 'noiseGateThreshold', type: 'number', required: true, description: 'Noise gate threshold in dB' },
        { name: 'equalizerBandsJson', type: 'string', required: false, description: 'Serialized JSON array of equalizer band gains' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'name'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'SessionState',
      description: 'Transient runtime session state, active preset selection, and mute/volume status',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique session state identifier' },
        { name: 'activePresetId', type: 'string', required: false, description: 'ID of currently active preset profile' },
        { name: 'masterVolume', type: 'number', required: true, description: 'Master output volume scaling (0.0 to 1.0)' },
        { name: 'isMuted', type: 'boolean', required: true, description: 'Whether audio processing pipeline is muted' },
        { name: 'isProcessingActive', type: 'boolean', required: true, description: 'Active stream processing toggle state' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0002', description: 'Belongs to preset profile' }
      ],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    return entities;
  }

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

    return entities;
  }

  if (universalDomain === 'auth') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AccountCredential',
      description: 'Two-factor authentication credentials, OTP secrets, and account tokens',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique credential identifier' },
        { name: 'issuer', type: 'string', required: true, description: 'Account issuer or service provider' },
        { name: 'accountName', type: 'string', required: true, description: 'Account user name or identifier' },
        { name: 'secretKeyEncrypted', type: 'string', required: true, description: 'Encrypted shared secret seed' },
        { name: 'algorithm', type: 'string', required: true, description: 'Hashing algorithm (SHA1, SHA256, SHA512)' },
        { name: 'digits', type: 'number', required: true, description: 'Token digit length (6 or 8)' },
        { name: 'period', type: 'number', required: true, description: 'Time-step interval in seconds' },
        { name: 'type', type: 'string', required: true, description: 'Credential type (TOTP, HOTP)' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'issuer', 'accountName'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'UserSession',
      description: 'Active user authentication sessions and device authorizations',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Session identifier' },
        { name: 'userId', type: 'string', required: true, description: 'User identifier or device binding' },
        { name: 'tokenHash', type: 'string', required: true, description: 'Cryptographic hash of active session token' },
        { name: 'expiresAt', type: 'Date', required: true, description: 'Session expiration timestamp' },
        { name: 'ipAddress', type: 'string', required: false, description: 'Originating IP address or network identifier' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Session creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'userId', 'expiresAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AuditLog',
      description: 'Audit records for security events, credential access, and authorization actions',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique audit log identifier' },
        { name: 'action', type: 'string', required: true, description: 'Action performed (generate_otp, authenticate, delete_credential)' },
        { name: 'actor', type: 'string', required: true, description: 'Actor initiating the action' },
        { name: 'targetEntity', type: 'string', required: true, description: 'Target credential or account' },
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
      name: 'AppPreferences',
      description: 'Local device preferences, security settings, and theme configuration',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Preferences key' },
        { name: 'preferencesPayload', type: 'json', required: true, description: 'Serialized configuration values' },
        { name: 'themeMode', type: 'string', required: false, description: 'Theme setting (system, light, dark)' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'messaging') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'Conversation',
      description: 'Direct or group messaging conversation thread',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Conversation identifier' },
        { name: 'title', type: 'string', required: false, description: 'Conversation title or group name' },
        { name: 'isGroup', type: 'boolean', required: true, description: 'Whether the conversation is a group chat' },
        { name: 'participantIds', type: 'json', required: true, description: 'Array of participant user IDs' },
        { name: 'lastMessageAt', type: 'Date', required: false, description: 'Timestamp of the most recent message' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'lastMessageAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'MessagePayload',
      description: 'Individual message content, media attachment reference, and transmission metadata',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Message identifier' },
        { name: 'conversationId', type: 'string', required: true, description: 'Parent conversation reference' },
        { name: 'senderId', type: 'string', required: true, description: 'Sender user ID' },
        { name: 'content', type: 'string', required: true, description: 'Message text or payload body' },
        { name: 'contentType', type: 'string', required: true, description: 'MIME type: text/plain, image/png, application/octet-stream' },
        { name: 'status', type: 'string', required: true, description: 'Status: sent, delivered, read' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Message timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to conversation' }
      ],
      indexes: ['conversationId', 'createdAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'Contact',
      description: 'Address book contact profile and presence status',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Contact record identifier' },
        { name: 'userId', type: 'string', required: true, description: 'Associated user identifier' },
        { name: 'displayName', type: 'string', required: true, description: 'Contact display name' },
        { name: 'avatarUrl', type: 'string', required: false, description: 'Avatar image URL' },
        { name: 'publicKey', type: 'string', required: false, description: 'End-to-end encryption public identity key' },
        { name: 'status', type: 'string', required: true, description: 'Presence state: online, offline, away' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Contact creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'displayName'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'UserPreferences',
      description: 'Messaging client preferences, notification rules, and audio/visual themes',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Preferences identifier' },
        { name: 'notificationsEnabled', type: 'boolean', required: true, description: 'Push notification toggle' },
        { name: 'theme', type: 'string', required: false, description: 'Client UI theme' },
        { name: 'soundAlerts', type: 'boolean', required: true, description: 'Sound alerts toggle' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'MediaAttachment',
      description: 'Encrypted media attachment metadata, thumbnail references, and delivery status',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Attachment identifier' },
        { name: 'messageId', type: 'string', required: true, description: 'Associated message payload ID' },
        { name: 'mediaType', type: 'string', required: true, description: 'Media category: image, video, audio, document' },
        { name: 'mimeType', type: 'string', required: true, description: 'Canonical MIME format string' },
        { name: 'fileSizeBytes', type: 'number', required: true, description: 'Payload size in bytes' },
        { name: 'storageUrl', type: 'string', required: true, description: 'Remote encrypted CDN storage URL' },
        { name: 'localUri', type: 'string', required: false, description: 'Local sandboxed device URI' },
        { name: 'sha256Digest', type: 'string', required: true, description: 'Cryptographic hash of ciphertext' },
        { name: 'durationSeconds', type: 'number', required: false, description: 'Audio or video playback duration' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0002', description: 'Belongs to message payload' }
      ],
      indexes: ['id', 'messageId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'DevicePreKey',
      description: 'Signal Protocol end-to-end encryption pre-key bundle and identity keys',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Pre-key bundle identifier' },
        { name: 'userId', type: 'string', required: true, description: 'Associated user account identifier' },
        { name: 'deviceId', type: 'string', required: true, description: 'Multi-device client identifier' },
        { name: 'identityKey', type: 'string', required: true, description: 'Curve25519 identity public key' },
        { name: 'signedPreKey', type: 'string', required: true, description: 'Curve25519 signed pre-key' },
        { name: 'signedPreKeySignature', type: 'string', required: true, description: 'Ed25519 signature over signed pre-key' },
        { name: 'oneTimePreKeys', type: 'json', required: true, description: 'Array of ephemeral one-time public pre-keys' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Key registration timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Key rotation timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'userId', 'deviceId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'CallRecord',
      description: 'VoIP call history, participant session metadata, and call completion state',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Call session identifier' },
        { name: 'callerUserId', type: 'string', required: true, description: 'User ID of call initiator' },
        { name: 'calleeUserId', type: 'string', required: true, description: 'User ID of recipient or group room ID' },
        { name: 'callType', type: 'string', required: true, description: 'Call medium: audio, video, group' },
        { name: 'status', type: 'string', required: true, description: 'State: connected, missed, declined, busy' },
        { name: 'durationSeconds', type: 'number', required: false, description: 'Completed call duration in seconds' },
        { name: 'startedAt', type: 'Date', required: true, description: 'Call initiation timestamp' },
        { name: 'endedAt', type: 'Date', required: false, description: 'Call teardown timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'callerUserId', 'calleeUserId', 'startedAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'EphemeralStatus',
      description: '24-hour disappearing story update, media payload, and viewer interactions',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Status update identifier' },
        { name: 'userId', type: 'string', required: true, description: 'Author user identifier' },
        { name: 'mediaUrl', type: 'string', required: true, description: 'Encrypted media content URL' },
        { name: 'caption', type: 'string', required: false, description: 'Optional story text caption' },
        { name: 'expiresAt', type: 'Date', required: true, description: 'TTL expiration timestamp (24h from post)' },
        { name: 'viewedCount', type: 'number', required: true, description: 'Counter of unique contact views' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Post creation timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'userId', 'expiresAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'commerce') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'OrderRecord',
      description: 'Canonical customer purchase order, itemized ledger, and fulfillment lifecycle',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique order identifier' },
        { name: 'customerId', type: 'string', required: true, description: 'Customer profile identifier' },
        { name: 'totalAmount', type: 'number', required: true, description: 'Total charge amount' },
        { name: 'currency', type: 'string', required: true, description: 'ISO 4217 currency code (USD, EUR, etc.)' },
        { name: 'status', type: 'string', required: true, description: 'Order state: pending, completed, cancelled, refunded' },
        { name: 'items', type: 'json', required: true, description: 'Itemized line items array' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Order placement timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'customerId', 'status'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'PaymentTransaction',
      description: 'Financial payment transaction, gateway authorization, and settlement records',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Transaction identifier' },
        { name: 'orderId', type: 'string', required: true, description: 'Associated order reference' },
        { name: 'paymentMethod', type: 'string', required: true, description: 'Payment method: credit_card, bank_transfer, wallet' },
        { name: 'amount', type: 'number', required: true, description: 'Processed transaction amount' },
        { name: 'currency', type: 'string', required: true, description: 'Currency code' },
        { name: 'status', type: 'string', required: true, description: 'Status: authorized, captured, failed, refunded' },
        { name: 'transactionReference', type: 'string', required: true, description: 'Payment processor authorization reference' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Transaction timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to order' }
      ],
      indexes: ['orderId', 'transactionReference'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'CustomerProfile',
      description: 'Customer account information, billing details, and saved credentials',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Customer identifier' },
        { name: 'email', type: 'string', required: true, description: 'Customer email address' },
        { name: 'fullName', type: 'string', required: true, description: 'Customer full name' },
        { name: 'billingAddress', type: 'json', required: false, description: 'Postal and tax address payload' },
        { name: 'phoneNumber', type: 'string', required: false, description: 'Contact phone number' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Registration timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'email'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AccountLedger',
      description: 'Immutable financial double-entry bookkeeping ledger and balances',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Ledger entry identifier' },
        { name: 'accountIdentifier', type: 'string', required: true, description: 'Target ledger account identifier' },
        { name: 'entryType', type: 'string', required: true, description: 'Entry type: debit or credit' },
        { name: 'balanceAfter', type: 'number', required: true, description: 'Account balance following entry' },
        { name: 'referenceId', type: 'string', required: true, description: 'Originating transaction or invoice reference' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Entry posting timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['accountIdentifier', 'createdAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'productivity') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'DocumentItem',
      description: 'User-created document, note body, and revision payload',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Document identifier' },
        { name: 'title', type: 'string', required: true, description: 'Document title' },
        { name: 'content', type: 'string', required: true, description: 'Document Markdown or plain-text body' },
        { name: 'folderId', type: 'string', required: false, description: 'Parent folder workspace reference' },
        { name: 'status', type: 'string', required: true, description: 'Document lifecycle status: draft, published, archived' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'title', 'folderId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'TaskItem',
      description: 'Actionable task item, completion state, priority, and deadline schedule',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Task identifier' },
        { name: 'title', type: 'string', required: true, description: 'Task summary title' },
        { name: 'isCompleted', type: 'boolean', required: true, description: 'Completion status flag' },
        { name: 'priority', type: 'string', required: true, description: 'Task priority: low, medium, high, urgent' },
        { name: 'dueDate', type: 'Date', required: false, description: 'Target completion deadline' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'isCompleted', 'dueDate'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'FolderWorkspace',
      description: 'Organizational folder workspace, collection container, and nesting hierarchy',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Folder identifier' },
        { name: 'name', type: 'string', required: true, description: 'Folder display name' },
        { name: 'color', type: 'string', required: false, description: 'Visual UI color hex code' },
        { name: 'icon', type: 'string', required: false, description: 'Visual icon identifier' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'name'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AuditTrail',
      description: 'Operational audit trail tracking document edits, task transitions, and workspace modifications',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Audit trail record identifier' },
        { name: 'action', type: 'string', required: true, description: 'Operation performed: create, update, delete, archive' },
        { name: 'resourceType', type: 'string', required: true, description: 'Target entity type: document, task, folder' },
        { name: 'resourceId', type: 'string', required: true, description: 'Target resource ID' },
        { name: 'actor', type: 'string', required: true, description: 'User or agent who performed the action' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Event timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Record update timestamp' }
      ],
      relationships: [],
      indexes: ['resourceId', 'createdAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'package_manager') {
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
  } else if (universalDomain === 'media_pipeline') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'VideoProject',
      description: 'Video generation project configuration, aspect ratio, prompt, and rendering status',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique video project identifier' },
        { name: 'title', type: 'string', required: true, description: 'Project title or video topic' },
        { name: 'prompt', type: 'string', required: true, description: 'Source user prompt or script text' },
        { name: 'aspectRatio', type: 'string', required: true, description: 'Target aspect ratio (16:9, 9:16)' },
        { name: 'fps', type: 'number', required: true, description: 'Frame rate' },
        { name: 'resolution', type: 'string', required: true, description: 'Output resolution' },
        { name: 'status', type: 'string', required: true, description: 'Status: draft, rendering, completed' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'status', 'createdAt'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'MediaScene',
      description: 'Individual video scene segment, narration text, assets, and duration',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique scene identifier' },
        { name: 'projectId', type: 'string', required: true, description: 'Parent video project ID' },
        { name: 'sequenceNumber', type: 'number', required: true, description: 'Scene sequence number' },
        { name: 'sceneText', type: 'string', required: true, description: 'Narration script text' },
        { name: 'narrationAudioPath', type: 'string', required: false, description: 'Synthesized voiceover audio path' },
        { name: 'imageAssetPath', type: 'string', required: false, description: 'Visual asset or frame path' },
        { name: 'durationSeconds', type: 'number', required: true, description: 'Scene duration in seconds' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to video project' }
      ],
      indexes: ['projectId', 'sequenceNumber'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AudioTrack',
      description: 'Synthesized audio narration track, voice parameters, and subtitle words',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique audio track identifier' },
        { name: 'projectId', type: 'string', required: true, description: 'Parent video project ID' },
        { name: 'voiceId', type: 'string', required: true, description: 'TTS voice identifier' },
        { name: 'ttsProvider', type: 'string', required: true, description: 'TTS provider' },
        { name: 'audioDuration', type: 'number', required: true, description: 'Audio duration in seconds' },
        { name: 'subtitlesJson', type: 'json', required: false, description: 'Word-level subtitle alignment' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to video project' }
      ],
      indexes: ['projectId', 'voiceId'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'RenderJob',
      description: 'Video stitching and rendering job with output path, codec, progress, and exit code',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique render job identifier' },
        { name: 'projectId', type: 'string', required: true, description: 'Target video project ID' },
        { name: 'outputPath', type: 'string', required: true, description: 'Rendered video file path' },
        { name: 'codec', type: 'string', required: true, description: 'Video codec' },
        { name: 'progress', type: 'number', required: true, description: 'Rendering progress percentage' },
        { name: 'exitCode', type: 'number', required: false, description: 'Render process exit code' },
        { name: 'status', type: 'string', required: true, description: 'Job status: queued, rendering, completed, failed' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Job creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [
        { type: 'many-to-one', targetEntityId: 'ENT-0001', description: 'Belongs to video project' }
      ],
      indexes: ['projectId', 'status'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else if (universalDomain === 'cli_tool') {
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'CLICommandConfig',
      description: 'CLI tool execution configuration, flags, and runtime settings',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Configuration profile identifier' },
        { name: 'commandName', type: 'string', required: true, description: 'Command name or subcommand' },
        { name: 'defaultFlags', type: 'json', required: true, description: 'Default arguments and flags' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['commandName'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'ExecutionSession',
      description: 'CLI process execution session, return code, and runtime log',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Execution session identifier' },
        { name: 'command', type: 'string', required: true, description: 'Command string executed' },
        { name: 'exitCode', type: 'number', required: true, description: 'Process exit code' },
        { name: 'durationMs', type: 'number', required: true, description: 'Execution duration in ms' },
        { name: 'status', type: 'string', required: true, description: 'Status: running, success, error' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Execution start timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Completion timestamp' }
      ],
      relationships: [],
      indexes: ['command', 'status'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });
  } else {
    // Generic Domain Fallback
    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'DomainResource',
      description: 'Core domain resource representation and application payload',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique resource identifier' },
        { name: 'name', type: 'string', required: true, description: 'Display name or resource label' },
        { name: 'resourceType', type: 'string', required: true, description: 'Categorical type of domain resource' },
        { name: 'status', type: 'string', required: true, description: 'Lifecycle status: active, pending, archived' },
        { name: 'payload', type: 'json', required: false, description: 'Structured domain payload and attributes' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['id', 'name', 'resourceType'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AppSetting',
      description: 'Application configuration parameters and runtime settings',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Configuration setting identifier' },
        { name: 'key', type: 'string', required: true, description: 'Configuration key' },
        { name: 'value', type: 'json', required: true, description: 'Setting value payload' },
        { name: 'description', type: 'string', required: false, description: 'Setting description and purpose' },
        { name: 'createdAt', type: 'Date', required: true, description: 'Creation timestamp' },
        { name: 'updatedAt', type: 'Date', required: true, description: 'Last update timestamp' }
      ],
      relationships: [],
      indexes: ['key'],
      epistemicStatus: 'proposed',
      sourceFindingIds: []
    });

    entities.push({
      entityId: generateId('ENT', seq++),
      name: 'AuditLog',
      description: 'Audit records for application events, operations, and security status',
      attributes: [
        { name: 'id', type: 'string', required: true, description: 'Unique audit log identifier' },
        { name: 'action', type: 'string', required: true, description: 'Action performed' },
        { name: 'actor', type: 'string', required: true, description: 'Actor initiating the action' },
        { name: 'targetEntity', type: 'string', required: true, description: 'Target entity' },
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
  }

  return entities;
}

function deriveAPIContracts(
  features: Feature[],
  architecture: ArchitectureComponent[],
  domain?: ProjectDomainType,
  projectName?: string,
  projectDescription?: string
): APIContract[] {
  const contracts: APIContract[] = [];
  let seq = 1;

  // Map authentic native string endpoints directly into API contracts
  const endpointFeatures = features.filter(f =>
    f.title.startsWith('Endpoint Literal:') ||
    f.title.startsWith('String Literal: /') ||
    f.title.startsWith('String Literal: http')
  );

  for (const epFeat of endpointFeatures) {
    const rawVal = epFeat.title.replace(/^(Endpoint Literal|String Literal):\s*/i, '').trim();
    if (!rawVal.startsWith('/') && !rawVal.startsWith('http')) continue;

    const path = rawVal.startsWith('http')
      ? (rawVal.includes('://') ? '/' + rawVal.split('://')[1].split('/').slice(1).join('/') : rawVal)
      : rawVal;

    const cleanPath = path.startsWith('/') ? path : '/' + path;
    const lower = cleanPath.toLowerCase();
    const method: 'GET' | 'POST' | 'PUT' | 'DELETE' =
      lower.includes('login') || lower.includes('create') || lower.includes('start') || lower.includes('stop') || lower.includes('config') || lower.includes('update')
        ? 'POST'
        : 'GET';

    contracts.push({
      contractId: generateId('API', seq++),
      method,
      path: cleanPath,
      summary: `Observed native endpoint: ${cleanPath}`,
      request: {
        params: [],
        query: method === 'GET' ? [{ name: 'limit', type: 'number', required: false }] : [],
        body: method === 'POST' ? { schema: 'Record<string, unknown>' } : undefined
      },
      responses: [
        {
          status: 200,
          schema: 'Record<string, unknown>',
          description: `Success response for ${cleanPath}`
        }
      ],
      authentication: 'none',
      authorization: [],
      rateLimit: { requests: 120, window: '1m' },
      epistemicStatus: 'observed',
      sourceFindingIds: epFeat.sourceFindingIds
    });
  }

  // Map authentic Electron IPC channels directly into API contracts
  const ipcFeatures = features.filter(f => f.title.startsWith('IPC Channel:'));
  for (const ipcFeat of ipcFeatures) {
    const channelName = ipcFeat.title.replace(/^IPC Channel:\s*/i, '').trim();
    const cleanPath = `/api/v1/ipc/${channelName}`;
    if (!contracts.some(c => c.path === cleanPath)) {
      contracts.push({
        contractId: generateId('API', seq++),
        method: 'POST',
        path: cleanPath,
        summary: `Electron IPC channel: ${channelName}`,
        request: {
          params: [],
          query: [],
          body: { schema: 'Record<string, unknown>' }
        },
        responses: [
          {
            status: 200,
            schema: 'Record<string, unknown>',
            description: `Response payload for IPC channel ${channelName}`
          }
        ],
        authentication: 'none',
        authorization: [],
        rateLimit: { requests: 120, window: '1m' },
        epistemicStatus: 'observed',
        sourceFindingIds: ipcFeat.sourceFindingIds
      });
    }
  }

  const universalDomain = classifyUniversalDomain(domain, projectName, projectDescription, features);

  if (universalDomain === 'auth') {
    const authEndpoints = [
      {
        path: '/api/v1/credentials',
        method: 'GET' as const,
        summary: 'List all registered authentication credentials',
        schema: 'AccountCredential[]'
      },
      {
        path: '/api/v1/credentials',
        method: 'POST' as const,
        summary: 'Enroll and store a new 2FA/MFA account credential',
        schema: 'AccountCredential'
      },
      {
        path: '/api/v1/auth/verify',
        method: 'POST' as const,
        summary: 'Verify a time-based one-time password (TOTP) or auth token',
        schema: '{ verified: boolean }'
      }
    ];

    for (const ep of authEndpoints) {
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
          body: ep.method === 'POST' ? {
            schema: ep.path.includes('verify') ? 'VerifyTokenRequest' : 'CreateCredentialRequest',
            example: ep.path.includes('verify')
              ? '{\n  "credentialId": "cred-01",\n  "token": "123456"\n}'
              : '{\n  "issuer": "Google",\n  "accountName": "user@example.com",\n  "secret": "JBSWY3DPEHPK3PXP"\n}'
          } : undefined
        },
        responses: [
          { status: ep.method === 'POST' ? (ep.path.includes('verify') ? 200 : 201) : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Bad request' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: ep.path.includes('verify') ? 30 : 100, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  } else if (universalDomain === 'messaging') {
    const messagingEndpoints = [
      {
        path: '/api/v1/conversations',
        method: 'GET' as const,
        summary: 'List active conversations with pagination',
        schema: 'Conversation[]'
      },
      {
        path: '/api/v1/conversations',
        method: 'POST' as const,
        summary: 'Initiate a new direct or group conversation',
        schema: 'Conversation'
      },
      {
        path: '/api/v1/conversations/{id}/messages',
        method: 'GET' as const,
        summary: 'Retrieve message history for a conversation',
        schema: 'MessagePayload[]'
      },
      {
        path: '/api/v1/conversations/{id}/messages',
        method: 'POST' as const,
        summary: 'Send a message payload to a conversation',
        schema: 'MessagePayload'
      },
      {
        path: '/api/v1/media/upload',
        method: 'POST' as const,
        summary: 'Upload an encrypted media attachment (photo, video, voice note, document) to CDN',
        schema: 'MediaAttachment'
      },
      {
        path: '/api/v1/keys/prekey-bundle',
        method: 'GET' as const,
        summary: 'Fetch recipient E2EE Signal Protocol pre-key bundle for session initialization',
        schema: 'DevicePreKey'
      },
      {
        path: '/api/v1/keys/prekey-bundle',
        method: 'POST' as const,
        summary: 'Publish or replenish device public identity key and one-time pre-keys',
        schema: '{ success: boolean, keysRegistered: number }'
      },
      {
        path: '/api/v1/calls/signal',
        method: 'POST' as const,
        summary: 'Transmit WebRTC SDP offer, answer, or ICE candidates for VoIP calling',
        schema: '{ status: string, sessionId: string }'
      },
      {
        path: '/api/v1/contacts/sync',
        method: 'POST' as const,
        summary: 'Synchronize hashed phone numbers against user directory to discover registered contacts',
        schema: 'Contact[]'
      },
      {
        path: '/api/v1/status',
        method: 'GET' as const,
        summary: 'Retrieve active 24-hour disappearing stories from address book contacts',
        schema: 'EphemeralStatus[]'
      },
      {
        path: '/api/v1/status',
        method: 'POST' as const,
        summary: 'Publish a new ephemeral status story with encrypted media attachment',
        schema: 'EphemeralStatus'
      }
    ];

    for (const ep of messagingEndpoints) {
      const isPost = ep.method === 'POST';
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: ep.path.includes('{id}') ? [{ name: 'id', type: 'string', required: true }] : [],
          query: !isPost ? [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false },
            ...(ep.path.includes('prekey') ? [{ name: 'userId', type: 'string', required: true }] : [])
          ] : [],
          body: isPost ? {
            schema: ep.path.includes('messages')
              ? 'SendMessageRequest'
              : ep.path.includes('media')
              ? 'UploadMediaRequest'
              : ep.path.includes('keys')
              ? 'RegisterPreKeysRequest'
              : ep.path.includes('calls')
              ? 'VoipSignalingPayload'
              : ep.path.includes('contacts')
              ? 'ContactSyncRequest'
              : ep.path.includes('status')
              ? 'PublishStatusRequest'
              : 'CreateConversationRequest',
            example: ep.path.includes('messages')
              ? '{\n  "content": "Hello world",\n  "contentType": "text/plain"\n}'
              : ep.path.includes('media')
              ? '{\n  "mediaType": "image",\n  "fileSizeBytes": 1048576,\n  "sha256": "abcdef..."\n}'
              : ep.path.includes('keys')
              ? '{\n  "identityKey": "curve25519-pubkey",\n  "signedPreKey": "key",\n  "signature": "sig"\n}'
              : ep.path.includes('calls')
              ? '{\n  "targetUserId": "user-2",\n  "type": "offer",\n  "sdp": "v=0..."\n}'
              : ep.path.includes('contacts')
              ? '{\n  "phoneHashes": ["sha256(phone1)", "sha256(phone2)"]\n}'
              : ep.path.includes('status')
              ? '{\n  "mediaUrl": "https://cdn.example.com/status.jpg",\n  "caption": "My update"\n}'
              : '{\n  "participantIds": ["user-1", "user-2"],\n  "isGroup": false\n}'
          } : undefined
        },
        responses: [
          { status: isPost ? 201 : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Invalid request payload' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: ep.path.includes('upload') ? 30 : 120, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  } else if (universalDomain === 'commerce') {
    const commerceEndpoints = [
      {
        path: '/api/v1/orders',
        method: 'GET' as const,
        summary: 'List customer orders with pagination',
        schema: 'OrderRecord[]'
      },
      {
        path: '/api/v1/orders',
        method: 'POST' as const,
        summary: 'Create a new order record',
        schema: 'OrderRecord'
      },
      {
        path: '/api/v1/checkout',
        method: 'POST' as const,
        summary: 'Execute order checkout and initiate payment transaction',
        schema: 'PaymentTransaction'
      }
    ];

    for (const ep of commerceEndpoints) {
      const isPost = ep.method === 'POST';
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: !isPost ? [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false }
          ] : [],
          body: isPost ? {
            schema: ep.path.includes('checkout') ? 'CheckoutRequest' : 'CreateOrderRequest',
            example: ep.path.includes('checkout')
              ? '{\n  "orderId": "order-123",\n  "paymentMethod": "credit_card"\n}'
              : '{\n  "items": [{"productId": "prod-1", "quantity": 1}]\n}'
          } : undefined
        },
        responses: [
          { status: isPost ? 201 : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Invalid request' },
          { status: 401, description: 'Unauthorized' },
          { status: 500, description: 'Internal server error' }
        ],
        authentication: 'bearer',
        authorization: ['user'],
        rateLimit: { requests: 60, window: '1m' },
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  } else if (universalDomain === 'productivity') {
    const prodEndpoints = [
      {
        path: '/api/v1/items',
        method: 'GET' as const,
        summary: 'List document and task items with filtering and pagination',
        schema: 'DocumentItem[]'
      },
      {
        path: '/api/v1/items',
        method: 'POST' as const,
        summary: 'Create a new document or task item',
        schema: 'DocumentItem'
      }
    ];

    for (const ep of prodEndpoints) {
      const isPost = ep.method === 'POST';
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: !isPost ? [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false },
            { name: 'type', type: 'string', required: false }
          ] : [],
          body: isPost ? {
            schema: 'CreateItemRequest',
            example: '{\n  "title": "New item",\n  "content": "Description"\n}'
          } : undefined
        },
        responses: [
          { status: isPost ? 201 : 200, description: 'Success', schema: ep.schema },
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
  } else if (universalDomain === 'package_manager') {
    const pkgEndpoints = [
      {
        path: '/api/v1/packages',
        method: 'GET' as const,
        summary: 'List available packages and installation statuses',
        schema: 'PackageRecord[]'
      },
      {
        path: '/api/v1/tasks',
        method: 'GET' as const,
        summary: 'List active background package download tasks',
        schema: 'DownloadTask[]'
      },
      {
        path: '/api/v1/preferences',
        method: 'GET' as const,
        summary: 'Retrieve local client preferences and settings',
        schema: 'AppPreferences'
      }
    ];

    for (const ep of pkgEndpoints) {
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false }
          ],
          body: undefined
        },
        responses: [
          { status: 200, description: 'Success', schema: ep.schema },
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
  } else if (universalDomain === 'desktop_utility') {
    if (contracts.length === 0) {
      const utilityEndpoints = [
        {
          path: '/api/v1/stream/start',
          method: 'POST' as const,
          summary: 'Start real-time audio capture and processing stream',
          schema: 'StreamStatusResponse',
          bodySchema: 'StartStreamRequest',
          bodyExample: '{\n  "inputDeviceId": "dev-in-1",\n  "outputDeviceId": "dev-out-1",\n  "presetId": "preset-1"\n}'
        },
        {
          path: '/api/v1/stream/stop',
          method: 'POST' as const,
          summary: 'Stop real-time audio stream and release hardware buffers',
          schema: 'StreamStatusResponse'
        },
        {
          path: '/api/v1/stream/status',
          method: 'GET' as const,
          summary: 'Get current stream status, buffer latency, and VU levels',
          schema: 'StreamStatusResponse'
        },
        {
          path: '/api/v1/presets',
          method: 'GET' as const,
          summary: 'List available preset profiles',
          schema: 'PresetProfile[]'
        },
        {
          path: '/api/v1/presets',
          method: 'POST' as const,
          summary: 'Create or duplicate a preset profile',
          schema: 'PresetProfile',
          bodySchema: 'CreatePresetRequest',
          bodyExample: '{\n  "name": "Deep Radio",\n  "pitchShiftSemi": -4,\n  "formantCorrection": 1.1,\n  "dryWetMix": 1.0\n}'
        },
        {
          path: '/api/v1/devices',
          method: 'GET' as const,
          summary: 'Enumerate available audio input and output devices',
          schema: 'AudioDeviceListResponse'
        }
      ];

      for (const ep of utilityEndpoints) {
        const isPost = ep.method === 'POST';
        contracts.push({
          contractId: generateId('API', seq++),
          method: ep.method,
          path: ep.path,
          summary: ep.summary,
          request: {
            params: [],
            query: [],
            body: (ep as any).bodySchema ? {
              schema: (ep as any).bodySchema,
              example: (ep as any).bodyExample
            } : undefined
          },
          responses: [
            { status: isPost ? 201 : 200, description: 'Success', schema: ep.schema },
            { status: 400, description: 'Invalid request' },
            { status: 500, description: 'Internal processing error' }
          ],
          authentication: 'none',
          authorization: [],
          rateLimit: { requests: 120, window: '1m' },
          epistemicStatus: 'proposed',
          sourceFindingIds: []
        });
      }
    }
  } else if (universalDomain === 'media_pipeline' || universalDomain === 'cli_tool') {
    const isMedia = universalDomain === 'media_pipeline';
    const cliEndpoints = isMedia ? [
      {
        path: '/cli/generate',
        method: 'POST' as const,
        summary: 'CLI Command: generate (Generate video from text prompt)',
        schema: 'VideoProject',
        bodySchema: 'GenerateVideoRequest',
        bodyExample: '{\n  "prompt": "Create a short cinematic video about nature",\n  "aspectRatio": "16:9",\n  "voiceId": "voice-01",\n  "resolution": "1080p"\n}'
      },
      {
        path: '/cli/render',
        method: 'POST' as const,
        summary: 'CLI Command: render (Execute FFmpeg stitching pipeline)',
        schema: 'RenderJob',
        bodySchema: 'RenderVideoRequest',
        bodyExample: '{\n  "projectId": "proj-001",\n  "outputPath": "./dist/output.mp4",\n  "codec": "libx264",\n  "fps": 30\n}'
      },
      {
        path: '/cli/preview',
        method: 'POST' as const,
        summary: 'CLI Command: preview (Preview audio and scene frames)',
        schema: 'MediaScene',
        bodySchema: 'PreviewSceneRequest',
        bodyExample: '{\n  "projectId": "proj-001",\n  "sceneIndex": 0\n}'
      },
      {
        path: '/cli/config',
        method: 'PUT' as const,
        summary: 'CLI Command: config (Manage API keys and render presets)',
        schema: 'CLIConfiguration',
        bodySchema: 'ConfigureCLIRequest',
        bodyExample: '{\n  "openaiApiKey": "sk-...",\n  "elevenlabsApiKey": "...",\n  "defaultFps": 30\n}'
      }
    ] : [
      {
        path: '/cli/run',
        method: 'POST' as const,
        summary: 'CLI Command: run (Execute primary CLI workflow)',
        schema: 'ExecutionSession',
        bodySchema: 'RunCommandRequest',
        bodyExample: '{\n  "command": "run",\n  "arguments": ["--verbose"]\n}'
      },
      {
        path: '/cli/config',
        method: 'PUT' as const,
        summary: 'CLI Command: config (Manage tool configuration profile)',
        schema: 'CLICommandConfig',
        bodySchema: 'ConfigureCLIRequest',
        bodyExample: '{\n  "defaultFlags": {}\n}'
      }
    ];

    for (const ep of cliEndpoints) {
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: [],
          body: {
            schema: ep.bodySchema,
            example: ep.bodyExample
          }
        },
        responses: [
          { status: ep.method === 'POST' ? 201 : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Bad request / Invalid arguments' },
          { status: 500, description: 'Command execution failure' }
        ],
        authentication: 'none',
        authorization: ['cli_user'],
        rateLimit: undefined,
        epistemicStatus: 'proposed',
        sourceFindingIds: []
      });
    }
  } else {
    // Generic Domain Fallback
    const genericEndpoints = [
      {
        path: '/api/v1/resources',
        method: 'GET' as const,
        summary: 'List domain resources with pagination',
        schema: 'DomainResource[]'
      },
      {
        path: '/api/v1/resources',
        method: 'POST' as const,
        summary: 'Create or register a new domain resource',
        schema: 'DomainResource'
      }
    ];

    for (const ep of genericEndpoints) {
      const isPost = ep.method === 'POST';
      contracts.push({
        contractId: generateId('API', seq++),
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        request: {
          params: [],
          query: !isPost ? [
            { name: 'limit', type: 'number', required: false },
            { name: 'offset', type: 'number', required: false }
          ] : [],
          body: isPost ? {
            schema: 'CreateDomainResourceRequest',
            example: '{\n  "name": "New Resource",\n  "resourceType": "default"\n}'
          } : undefined
        },
        responses: [
          { status: isPost ? 201 : 200, description: 'Success', schema: ep.schema },
          { status: 400, description: 'Validation failed' },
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
  const isIntentActionOrFilter = /((intent|broadcast|ipc)\s*action:|(android\.intent\.action\.|io\.grpc\.action\.))/i;

  for (const req of requirements) {
    if (isIntentActionOrFilter.test(req.title) || isIntentActionOrFilter.test(req.statement)) {
      continue;
    }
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

interface ConsolidatedModuleInfo {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  isCore: boolean;
}

function deriveTasks(
  requirements: Requirement[],
  phases: Phase[],
  architecture: ArchitectureComponent[],
  features: Feature[],
  targetStack?: TargetStack,
  domain?: UniversalDomain | ProjectDomainType | string,
  findings?: Finding[],
  evidence?: EvidenceRecord[]
): DevelopmentTask[] {
  const tasks: DevelopmentTask[] = [];
  let seq = 1;
  let executionOrder = 1;

  const fe = (targetStack?.frontend || '').toLowerCase();
  const be = (targetStack?.backend || '').toLowerCase();
  const isNativeAndroid = fe.includes('android') || fe.includes('kotlin') || (be.includes('android') && !fe.includes('react') && !fe.includes('vue'));
  const isWebTarget = !isNativeAndroid;
  const isCliOrMedia = domain === 'cli_tool' || domain === 'media_pipeline';

  const rawPermPattern = /(permission:\s*android\.permission\.|android\.permission\.)/i;
  const isIntentActionOrFilter = /((intent|broadcast|ipc)\s*action:|(android\.intent\.action\.|io\.grpc\.action\.))/i;
  const rawAndroidComponentPattern = /(android\s*(activity|service|receiver)|intent\s*action|\b(activity|service|receiver):\s*[a-z0-9_.]+)/i;
  const isRawAndroidComponent = /^(implement\s+)?(android\s+)?(activity|service|receiver|provider):\s*/i;

  if (domain === 'messaging') {
    const defaultReqId = requirements[0]?.requirementId ? [requirements[0].requirementId] : [];
    const findReqIds = (pattern: RegExp): string[] => {
      const matched = requirements.filter(r => pattern.test(r.title) || pattern.test(r.statement)).map(r => r.requirementId);
      return matched.length > 0 ? matched : defaultReqId;
    };

    // Phase 1 (Foundation)
    const t01 = generateId('T', seq++);
    tasks.push({
      taskId: t01,
      phaseId: 'P1',
      title: 'Initialize repository, Gradle KTS configuration, and CI/CD pipeline',
      description: 'Set up Android Gradle build scripts, dependency management, and automated continuous integration',
      requirementIds: defaultReqId,
      dependsOn: [],
      acceptanceCriteria: ['Gradle KTS build scripts configured', 'CI pipeline builds APK cleanly', 'Lint and formatting checks pass'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t02 = generateId('T', seq++);
    tasks.push({
      taskId: t02,
      phaseId: 'P1',
      title: 'Implement local Room SQLite database, entity schemas, and DataStore preferences',
      description: 'Configure local persistence for conversations, messages, contacts, and encrypted user preferences',
      requirementIds: findReqIds(/database|persist|store|schema|cache/i),
      dependsOn: [t01],
      acceptanceCriteria: ['Room database migrations and DAOs verified', 'DataStore encryption and preference keys active', 'Local schema matches entity design'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t03 = generateId('T', seq++);
    tasks.push({
      taskId: t03,
      phaseId: 'P1',
      title: 'Configure network client, WebSocket/Socket.IO gateway connection, and auth token management',
      description: 'Set up OkHttp/Retrofit HTTP client, persistent bidirectional socket transport, and JWT/session token handling',
      requirementIds: findReqIds(/network|transport|socket|token|auth/i),
      dependsOn: [t01],
      acceptanceCriteria: ['TLS connection with certificate pinning configured', 'Socket connection lifecycle and heartbeat active', 'Auth token interceptor and refresh flow operational'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 2 (Core Domain)
    const t04 = generateId('T', seq++);
    tasks.push({
      taskId: t04,
      phaseId: 'P2',
      title: 'Implement account registration, SMS OTP verification, and profile management',
      description: 'User onboarding flow with phone number validation, SMS verification code, and cryptographic identity generation',
      requirementIds: findReqIds(/account|registration|login|otp|profile/i),
      dependsOn: [t02, t03],
      acceptanceCriteria: ['Phone number validation and SMS OTP request flow work', 'Cryptographic identity keys generated and stored in Android Keystore', 'Profile avatar and display name persistence functional'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t05 = generateId('T', seq++);
    tasks.push({
      taskId: t05,
      phaseId: 'P2',
      title: 'Implement local conversation and message persistence engine (Room DAO)',
      description: 'Fast local message storage, thread grouping, pagination, and full-text search indexing',
      requirementIds: findReqIds(/conversation|chat|message|thread/i),
      dependsOn: [t02],
      acceptanceCriteria: ['Message insertion and query latency < 10ms', 'Conversations sorted by most recent activity timestamp', 'Paging 3 integration with Room Flow queries operational'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t06 = generateId('T', seq++);
    tasks.push({
      taskId: t06,
      phaseId: 'P2',
      title: 'Implement contact sync, address book discovery, and phone matching',
      description: 'Safely read device contacts, hash phone numbers for privacy-preserving server lookup, and maintain local contact directory',
      requirementIds: findReqIds(/contact|address|people|phone/i),
      dependsOn: [t02, t03],
      acceptanceCriteria: ['Runtime contact permission handling works', 'Phone hashes matched against user directory securely', 'Contact list dynamically updates in Room database'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 3 (Realtime Messaging & Media)
    const t07 = generateId('T', seq++);
    tasks.push({
      taskId: t07,
      phaseId: 'P3',
      title: 'Implement realtime message exchange, offline queueing, and retry worker',
      description: 'Bidirectional message dispatch over WebSocket with WorkManager offline retry queue and deduplication',
      requirementIds: findReqIds(/realtime|delivery|transport|queue|offline/i),
      dependsOn: [t04, t05],
      acceptanceCriteria: ['Messages sent while offline automatically queued in Room', 'WorkManager flushes queue when network connectivity restores', 'Idempotent message IDs prevent duplicate sends'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t08 = generateId('T', seq++);
    tasks.push({
      taskId: t08,
      phaseId: 'P3',
      title: 'Implement delivery receipts (sent, delivered, read) and message status synchronization',
      description: 'Two-way ack protocol tracking message states with server timestamps and read status updates',
      requirementIds: findReqIds(/receipt|delivery|read|sync|status/i),
      dependsOn: [t07],
      acceptanceCriteria: ['Tick statuses transition: clock -> single tick -> double tick -> blue ticks', 'Read receipts broadcast to conversation participants', 'Privacy setting to disable read receipts honored'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t09 = generateId('T', seq++);
    tasks.push({
      taskId: t09,
      phaseId: 'P3',
      title: 'Implement media attachment handling (image, video, voice notes) and secure storage sandbox',
      description: 'Media compression, thumbnail generation, voice note recording, and isolated local storage',
      requirementIds: findReqIds(/media|audio|voice|camera|gallery|attachment/i),
      dependsOn: [t05],
      acceptanceCriteria: ['Images compressed and videos transcoded before upload', 'Voice notes recorded with AAC encoder and waveform visualizer data', 'Media stored securely in app-private external storage sandbox'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 4 (UI/UX - Jetpack Compose)
    const t10 = generateId('T', seq++);
    tasks.push({
      taskId: t10,
      phaseId: 'P4',
      title: 'Build conversation list screen and chat thread UI (Jetpack Compose)',
      description: 'Top-level conversation overview with search, unread badges, floating action button, and swipe actions',
      requirementIds: findReqIds(/conversation|chat|screen|ui/i),
      dependsOn: [t05, t06],
      acceptanceCriteria: ['Conversation list renders smoothly at 60/120 FPS', 'Unread badges dynamically increment and clear on open', 'Pull-to-refresh and search filtering work seamlessly'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t11 = generateId('T', seq++);
    tasks.push({
      taskId: t11,
      phaseId: 'P4',
      title: 'Build chat bubble rendering, message input bar, and media picker',
      description: 'Message stream with sender/receiver bubbles, timestamp labels, media previews, audio player, and emoji picker',
      requirementIds: findReqIds(/chat|message|media|audio|ui/i),
      dependsOn: [t07, t09, t10],
      acceptanceCriteria: ['Text, image, video, and audio bubbles render appropriate controls', 'Audio voice notes playable inline with seekbar scrub', 'Input bar expands dynamically with text input'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t12 = generateId('T', seq++);
    tasks.push({
      taskId: t12,
      phaseId: 'P4',
      title: 'Build settings, privacy toggles, and account management views',
      description: 'Comprehensive settings UI for profile, account security, two-step verification, chat wallpaper, and notifications',
      requirementIds: findReqIds(/setting|privacy|security|preference/i),
      dependsOn: [t04, t10],
      acceptanceCriteria: ['Privacy toggles (last seen, profile photo, read receipts) update instantly', 'Two-step verification PIN configuration functional', 'Biometric app lock toggle enabled via Android BiometricPrompt'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 5 (Testing & Hardening)
    const t13 = generateId('T', seq++);
    tasks.push({
      taskId: t13,
      phaseId: 'P5',
      title: 'Write end-to-end messaging tests and offline sync verification',
      description: 'Automated integration tests validating message delivery across simulated network drops and app process kills',
      requirementIds: requirements.map(r => r.requirementId),
      dependsOn: [t07, t08, t11],
      acceptanceCriteria: ['E2E test suite passes on Android emulator/device', 'Offline queue resilience verified with MockWebServer', 'Memory leak audit with LeakCanary reports zero leaks'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t14 = generateId('T', seq++);
    tasks.push({
      taskId: t14,
      phaseId: 'P5',
      title: 'Conduct security audit, cryptographic key verification, and penetration testing',
      description: 'Verify Signal protocol / E2E encryption implementation, local database encryption (SQLCipher), and TLS pinning',
      requirementIds: findReqIds(/security|privacy|encrypt/i),
      dependsOn: [t04, t08, t12],
      acceptanceCriteria: ['OWASP Mobile Top 10 vulnerabilities verified and remediated', 'TLS pinning prevents MITM proxy inspection', 'Local SQLite database encrypted with SQLCipher'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 6 (Deployment & Release)
    const t15 = generateId('T', seq++);
    tasks.push({
      taskId: t15,
      phaseId: 'P6',
      title: 'Configure APK/AAB release signing, build variants, and ProGuard/R8 optimization',
      description: 'Set up release keystore signing, R8 code shrinking rules, and split APK/AAB configuration',
      requirementIds: defaultReqId,
      dependsOn: [t13, t14],
      acceptanceCriteria: ['R8 shrinks unused bytecode without breaking reflection or serialization', 'Release AAB signed with production keystore', 'App bundle size verified within target budget'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t16 = generateId('T', seq++);
    tasks.push({
      taskId: t16,
      phaseId: 'P6',
      title: 'Configure production release telemetry, crash reporting, and operational runbooks',
      description: 'Set up opt-in diagnostic reporting, symbol mapping file upload (mapping.txt), and operational release runbook',
      requirementIds: defaultReqId,
      dependsOn: [t15],
      acceptanceCriteria: ['Crash symbolication mapping uploaded to release pipeline', 'Operational runbook documents release rollout and rollback procedures', 'Pre-launch report on Google Play Console passes with zero issues'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    return tasks;
  }

  if (domain === 'desktop_utility') {
    const defaultReqId = requirements[0]?.requirementId ? [requirements[0].requirementId] : [];
    const findReqIds = (pattern: RegExp): string[] => {
      const matched = requirements.filter(r => pattern.test(r.title) || pattern.test(r.statement)).map(r => r.requirementId);
      return matched.length > 0 ? matched : defaultReqId;
    };

    // Phase 1 (Foundation & Local Persistence)
    const t01 = generateId('T', seq++);
    tasks.push({
      taskId: t01,
      phaseId: 'P1',
      title: 'Initialize repository, desktop GUI framework, and build environment',
      description: 'Configure desktop framework dependencies, virtual environment/toolchain, linters, and CI build pipeline',
      requirementIds: defaultReqId,
      dependsOn: [],
      acceptanceCriteria: ['Desktop framework and packaging toolchain initialized', 'CI build and linting checks pass cleanly', 'Development environment instructions documented'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t02 = generateId('T', seq++);
    tasks.push({
      taskId: t02,
      phaseId: 'P1',
      title: 'Implement local SQLite persistence, entity schemas, and configuration store',
      description: 'Configure embedded SQLite storage for user preferences, preset profiles, and transient session states',
      requirementIds: findReqIds(/database|persist|store|schema|cache|preset|preference/i),
      dependsOn: [t01],
      acceptanceCriteria: ['Database schemas for UserPreferences, PresetProfile, and SessionState initialized', 'CRUD operations with atomic transactions verified', 'Schema migrations execute without data loss'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t03 = generateId('T', seq++);
    tasks.push({
      taskId: t03,
      phaseId: 'P1',
      title: 'Implement audio device discovery and driver integration layer',
      description: 'Enumerate host audio hardware devices, input/output endpoints, and sample rate capabilities',
      requirementIds: findReqIds(/device|hardware|driver|audio|stream/i),
      dependsOn: [t01],
      acceptanceCriteria: ['System audio input and output endpoints correctly enumerated', 'Supported sample rates (44.1kHz, 48kHz) and channel configurations detected', 'Graceful fallback on disconnected or disabled devices'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 2 (Core Processing Engine & UI Presentation)
    const t04 = generateId('T', seq++);
    tasks.push({
      taskId: t04,
      phaseId: 'P2',
      title: 'Implement low-latency ring buffer and real-time audio capture engine',
      description: 'Continuous audio capture from selected hardware device into bounded thread-safe ring buffer',
      requirementIds: findReqIds(/stream|buffer|capture|audio|latency/i),
      dependsOn: [t03],
      acceptanceCriteria: ['Capture audio stream without frame drops or buffer overrun', 'Buffer latency stays within target threshold (< 20ms)', 'Thread-safe handoff from capture thread to processing worker'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t05 = generateId('T', seq++);
    tasks.push({
      taskId: t05,
      phaseId: 'P2',
      title: 'Implement real-time DSP transformation pipeline (pitch, formant, wet/dry mix)',
      description: 'Digital signal processing worker applying pitch shifting, formant correction, and noise gating',
      requirementIds: findReqIds(/dsp|processing|pitch|formant|effect|transform/i),
      dependsOn: [t04],
      acceptanceCriteria: ['Real-time pitch scaling within +/- 12 semitones without aliasing', 'Formant filtering retains speech intelligibility', 'Dry/wet mixing parameter updates dynamically without clicks or pops'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t06 = generateId('T', seq++);
    tasks.push({
      taskId: t06,
      phaseId: 'P2',
      title: 'Implement main control surface UI and real-time VU audio meters',
      description: 'Desktop presentation tier with device selectors, master processing toggle, and live audio level meters',
      requirementIds: findReqIds(/ui|control|screen|surface|meter/i),
      dependsOn: [t01, t02],
      acceptanceCriteria: ['Audio input/output dropdowns populate with enumerated devices', 'Live VU level meters render at 60 FPS without UI thread stutter', 'Master effect enable/disable toggle reacts instantaneously'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t07 = generateId('T', seq++);
    tasks.push({
      taskId: t07,
      phaseId: 'P2',
      title: 'Implement preset profile editor, parameter controls, and export/import modals',
      description: 'Preset management surface with slider controls, preset switching, and JSON profile export/import',
      requirementIds: findReqIds(/preset|parameter|slider|profile|export/i),
      dependsOn: [t02, t06],
      acceptanceCriteria: ['Interactive sliders adjust pitch, formant, and wet/dry mix with live feedback', 'Creating, renaming, and deleting presets persists immediately to database', 'Importing and exporting preset JSON files validated against schema'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t08 = generateId('T', seq++);
    tasks.push({
      taskId: t08,
      phaseId: 'P2',
      title: 'Implement hardware settings, buffer size configuration, and diagnostics dialog',
      description: 'Configuration dialog for driver selection (WASAPI/DirectSound/ALSA), buffer frame size, and log viewer',
      requirementIds: findReqIds(/settings|buffer|sample|diagnostic|log/i),
      dependsOn: [t02, t03],
      acceptanceCriteria: ['Buffer size adjustments reconfigure audio pipeline cleanly', 'Driver mode selection persists across application sessions', 'Diagnostics log displays stream health, underruns, and sample rates'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    // Phase 3 (Integration, Testing & Distribution)
    const t09 = generateId('T', seq++);
    tasks.push({
      taskId: t09,
      phaseId: 'P3',
      title: 'Implement system tray integration, global hotkeys, and background lifecycle',
      description: 'Minimize-to-tray capability, single-instance mutex lock, and global hotkeys for preset toggling',
      requirementIds: findReqIds(/tray|lifecycle|hotkey|background|window/i),
      dependsOn: [t06],
      acceptanceCriteria: ['Application minimizes to system tray with context menu', 'Single-instance lock prevents duplicate process launches', 'Global hotkeys trigger preset shifts while other apps have focus'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t10 = generateId('T', seq++);
    tasks.push({
      taskId: t10,
      phaseId: 'P3',
      title: 'Implement automated loopback audio test suite and latency measurement',
      description: 'Integration test suite verifying round-trip audio latency, THD distortion, and buffer stability',
      requirementIds: defaultReqId,
      dependsOn: [t05, t08],
      acceptanceCriteria: ['Automated loopback test measures end-to-end latency < 35ms', 'Continuous 1-hour stress test runs with zero buffer underruns or memory leaks', 'Unit tests for DSP transformation mathematics achieve 100% branch coverage'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t11 = generateId('T', seq++);
    tasks.push({
      taskId: t11,
      phaseId: 'P3',
      title: 'Configure desktop application packaging and standalone installer bundle',
      description: 'Package standalone executable with native runtime, bundled assets, and desktop installer script',
      requirementIds: defaultReqId,
      dependsOn: [t09, t10],
      acceptanceCriteria: ['Standalone executable generated without external interpreter requirement', 'Installer creates desktop shortcuts, uninstall entries, and file associations', 'Clean install verified on target desktop OS without permission warnings'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    const t12 = generateId('T', seq++);
    tasks.push({
      taskId: t12,
      phaseId: 'P3',
      title: 'Document application architecture, user guide, and operational troubleshooting runbook',
      description: 'Comprehensive documentation covering architecture, audio driver configuration, and troubleshooting guide',
      requirementIds: defaultReqId,
      dependsOn: [t11],
      acceptanceCriteria: ['User manual covers audio routing, preset configuration, and hotkeys', 'Troubleshooting guide details common driver and latency issues', 'Architecture documentation reflects implemented subsystem design'],
      status: 'not_started',
      executionOrder: executionOrder++
    });

    return tasks;
  }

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
    title: isCliOrMedia ? 'Configure local state storage and project schemas' : 'Configure database and ORM',
    description: isCliOrMedia ? 'Set up local configuration directory, metadata schemas, and cache paths' : 'Set up database connection, migrations, and schema',
    requirementIds: [],
    dependsOn: [],
    acceptanceCriteria: isCliOrMedia
      ? ['Local storage directories and SQLite/JSON state initialized', 'Schemas match domain specifications', 'Cache directories verified']
      : ['Migrations run successfully', 'Schema matches design', 'Seed data works'],
    status: 'not_started',
    executionOrder: executionOrder++
  });

  if (isCliOrMedia) {
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P1',
      title: 'Implement CLI Configuration & Provider Credentials Management',
      description: 'API keys, video presets, and local cache paths',
      requirementIds: requirements.filter(r => /config|env|key|token|credential|preset|cache|provider/i.test(r.title)).map(r => r.requirementId),
      dependsOn: [],
      acceptanceCriteria: [
        'CLI configuration file is parsed and validated',
        'Provider API credentials (API keys, tokens) loaded from environment and config',
        'Video presets and local asset cache paths initialized'
      ],
      status: 'not_started',
      executionOrder: executionOrder++
    });
  } else {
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
  }

  // Build lookup maps for source module resolution
  const findingMap = new Map<string, Finding>((findings || []).map(f => [f.findingId, f]));
  const evidenceMap = new Map<string, EvidenceRecord>((evidence || []).map(e => [e.evidenceId, e]));

  function getRequirementModulePath(req: Requirement): string | null {
    for (const fid of req.sourceFindingIds) {
      const f = findingMap.get(fid);
      if (f && f.evidenceIds) {
        for (const eid of f.evidenceIds) {
          const ev = evidenceMap.get(eid);
          if (ev?.sourceLocator?.filePath) {
            return ev.sourceLocator.filePath;
          }
        }
      }
    }
    const inMatch = req.statement.match(/\bin\s+([a-zA-Z0-9_./\\-]+\.[a-zA-Z0-9]+)/i);
    if (inMatch) {
      return inMatch[1];
    }
    return null;
  }

  function getModuleKey(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    const lower = normalized.toLowerCase();
    if (lower.includes('voicestudio') || lower.includes('xtts')) {
      return 'voicestudio';
    }
    if (lower.includes('cloudflare_flux') || lower.includes('flux_provider')) {
      return 'cloudflare_flux_provider';
    }
    if (lower.includes('pexels')) {
      return 'pexels_video_provider';
    }
    if (lower.includes('media_runtime') || lower.includes('video_runtime')) {
      return 'media_runtime';
    }
    const parts = normalized.split('/');
    const fileName = parts[parts.length - 1];
    return fileName.replace(/\.[a-zA-Z0-9]+$/, '');
  }

  function isGranularRequirement(req: Requirement): boolean {
    const t = req.title.toLowerCase();
    const s = req.statement.toLowerCase();
    return (
      t.includes('function:') ||
      t.includes('class:') ||
      t.includes('method:') ||
      t.includes('config environment variable:') ||
      t.includes('environment variable') ||
      t.includes('ast_export') ||
      s.includes('reads environment variable') ||
      s.includes('observed declared function') ||
      s.includes('observed declared class') ||
      /^(implement\s+)?(function|class|method|config|var|variable)\b/i.test(req.title)
    );
  }

  function getConsolidatedModuleInfo(moduleKey: string, reqs: Requirement[]): ConsolidatedModuleInfo {
    const k = moduleKey.toLowerCase();
    if (k === 'cloudflare_flux_provider' || k.includes('flux')) {
      return {
        title: 'Implement Cloudflare Flux Provider (Prompt construction, Flux inference, and response validation)',
        description: 'Prompt construction, Flux inference, and response validation',
        acceptanceCriteria: [
          'Cloudflare Flux API provider initialized with authentication and account credentials',
          'Prompt construction, inference dimensions, and model parameters configured',
          'Flux API response validated and generated image assets saved to local disk'
        ],
        isCore: true
      };
    }
    if (k === 'pexels_video_provider' || k.includes('pexels')) {
      return {
        title: 'Implement Pexels Media Provider (Candidate video search, scoring, and asset download)',
        description: 'Candidate video search, scoring, and asset download',
        acceptanceCriteria: [
          'Pexels video API search query and orientation filters implemented',
          'Candidate video clips scored and selected by duration and aspect ratio',
          'High-resolution video assets downloaded, cached, and validated locally'
        ],
        isCore: true
      };
    }
    if (k === 'media_runtime' || k.includes('runtime')) {
      return {
        title: 'Implement Media Runtime Utilities (Subprocess execution, progress tracking, duration formatting)',
        description: 'Subprocess execution, progress tracking, duration formatting',
        acceptanceCriteria: [
          'FFmpeg and external subprocess execution wrappers implemented with execution timeouts',
          'Real-time encoding progress tracking and stdout/stderr status parsing active',
          'Duration formatting, timestamp calculations, and temp directory cleanup verified'
        ],
        isCore: true
      };
    }
    if (k === 'voicestudio' || k.includes('xtts') || k.includes('tts')) {
      return {
        title: 'Implement VoiceStudio & XTTS TTS Pipeline (Model loading, Hindi text normalization, audio synthesis)',
        description: 'Model loading, Hindi text normalization, audio synthesis',
        acceptanceCriteria: [
          'VoiceStudio & XTTS speech model loading and device allocation (CPU/CUDA) initialized',
          'Multilingual and Hindi text normalization and phoneme handling configured',
          'Audio synthesis pipeline generates synchronized speech files matching video scenes'
        ],
        isCore: true
      };
    }

    const words = moduleKey.split(/[-_]+/).filter(Boolean);
    const titleName = words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    const funcNames = reqs
      .map(r => r.title.replace(/^(Implement\s+)?(Function|Class|Method|Variable|Config Environment Variable):\s*/i, '').trim())
      .filter(f => !f.toUpperCase().includes('ENV_') && f.length > 2)
      .slice(0, 3);
    const descSuffix = funcNames.length > 0 ? ` (${funcNames.join(', ')})` : '';

    return {
      title: `Implement ${titleName} Module${descSuffix}`,
      description: `Consolidated module implementation: integrates ${funcNames.join(', ') || 'interfaces'} and required configuration`,
      acceptanceCriteria: [
        `${titleName} interfaces and module functionality fully implemented`,
        `Unit and integration tests pass for ${moduleKey} operations`,
        `Error handling and exception boundaries verified`
      ],
      isCore: words.some(w => ['provider', 'service', 'pipeline', 'engine', 'renderer', 'core'].includes(w.toLowerCase()))
    };
  }

  // Filter out boilerplate platform findings
  const validRequirements = requirements.filter(req => {
    if (rawPermPattern.test(req.title) || rawPermPattern.test(req.statement) || isIntentActionOrFilter.test(req.title) || isIntentActionOrFilter.test(req.statement)) {
      return false;
    }
    if (isRawAndroidComponent.test(req.title) || rawAndroidComponentPattern.test(req.title) || rawAndroidComponentPattern.test(req.statement)) {
      return false;
    }
    return true;
  });

  const moduleGroups = new Map<string, Requirement[]>();
  const discreteRequirements: Requirement[] = [];

  for (const req of validRequirements) {
    if (isGranularRequirement(req)) {
      const modulePath = getRequirementModulePath(req) || 'common_runtime';
      const modKey = getModuleKey(modulePath);
      if (!moduleGroups.has(modKey)) {
        moduleGroups.set(modKey, []);
      }
      moduleGroups.get(modKey)!.push(req);
    } else {
      discreteRequirements.push(req);
    }
  }

  // Synthesize consolidated module tasks
  const consolidatedModuleTasks: { info: ConsolidatedModuleInfo; reqIds: string[] }[] = [];
  for (const [modKey, reqs] of moduleGroups.entries()) {
    const info = getConsolidatedModuleInfo(modKey, reqs);
    consolidatedModuleTasks.push({
      info,
      reqIds: reqs.map(r => r.requirementId)
    });
  }

  // Phase P2: Core domain tasks & Core consolidated modules
  const p0Reqs = discreteRequirements.filter(r => r.priority === 'P0');
  for (const req of p0Reqs) {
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

  for (const modTask of consolidatedModuleTasks.filter(m => m.info.isCore)) {
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P2',
      title: modTask.info.title,
      description: modTask.info.description,
      requirementIds: modTask.reqIds,
      dependsOn: [],
      acceptanceCriteria: modTask.info.acceptanceCriteria,
      status: 'not_started',
      executionOrder: executionOrder++
    });
  }

  // Phase P3: Remaining feature tasks & non-core consolidated modules
  const p1Reqs = discreteRequirements.filter(r => r.priority === 'P1');
  for (const req of p1Reqs) {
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

  for (const modTask of consolidatedModuleTasks.filter(m => !m.info.isCore)) {
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P3',
      title: modTask.info.title,
      description: modTask.info.description,
      requirementIds: modTask.reqIds,
      dependsOn: [],
      acceptanceCriteria: modTask.info.acceptanceCriteria,
      status: 'not_started',
      executionOrder: executionOrder++
    });
  }

  // Phase P4: UI tasks
  const uiFeatures = features.filter(f => f.category === 'ui');
  if (isCliOrMedia && uiFeatures.length === 0) {
    tasks.push({
      taskId: generateId('T', seq++),
      phaseId: 'P4',
      title: 'Build CLI Interactive Terminal Interface & Progress Display',
      description: 'Implement command-line prompts, rich progress bars, and rendering status',
      requirementIds: [],
      dependsOn: [],
      acceptanceCriteria: [
        'Terminal interface renders responsive progress bars during media generation',
        'Command arguments, options, and error messages styled with rich formatting'
      ],
      status: 'not_started',
      executionOrder: executionOrder++
    });
  } else {
    for (const feature of uiFeatures.slice(0, 5)) {
      tasks.push({
        taskId: generateId('T', seq++),
        phaseId: 'P4',
        title: isCliOrMedia ? `Build CLI ${feature.title} interface` : `Build ${feature.title} screen`,
        description: `Implement UI for ${feature.title}`,
        requirementIds: feature.relatedRequirementIds,
        dependsOn: [],
        acceptanceCriteria: feature.acceptanceCriteria,
        status: 'not_started',
        executionOrder: executionOrder++
      });
    }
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
  const features = deriveFeatures(acceptedFindings, input.evidence, domain, input.sourceArtifact?.kind, input.targetStack);
  const requirements = deriveRequirements(features, acceptedFindings);
  const screenSpecs = deriveScreenSpecs(acceptedFindings, input.evidence, domain, input.projectName, input.projectDescription, features);
  const userWorkflows = deriveUserWorkflows(features, acceptedFindings, input.evidence, domain, input.projectName);
  const architecture = deriveArchitecture(features, requirements, input.targetStack, domain, input.projectName, input.projectDescription, input.sourceArtifact?.kind);
  const databaseDesign = deriveDatabaseDesign(features, requirements, domain, input.projectName, input.projectDescription);
  const apiContracts = deriveAPIContracts(features, architecture, domain, input.projectName, input.projectDescription);
  const businessRules = deriveBusinessRules(acceptedFindings);
  const phases = derivePhases(requirements, architecture);
  const universalDomain = classifyUniversalDomain(domain, input.projectName, input.projectDescription, features);
  const tasks = deriveTasks(requirements, phases, architecture, features, input.targetStack, universalDomain, acceptedFindings, input.evidence);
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
  (blueprint as any).identityCheck = identityCheck;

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
