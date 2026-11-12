import { z } from 'zod';
import { FindingSchema } from './finding.js';
import { RequirementSchema } from './requirement.js';
import { DevelopmentTaskSchema } from './task.js';
import { EvidenceRecordSchema } from './evidence.js';

export type SourceArtifactFormat = 
  | 'javascript_bundle'
  | 'electron_asar'
  | 'zip_archive'
  | 'tar_archive'
  | 'android_apk'
  | 'java_jar'
  | 'windows_pe'
  | 'debian_package'
  | 'macos_dmg'
  | 'macos_app_bundle'
  | 'unknown';

export interface TargetStack {
  frontend: string;
  backend: string;
  database: string;
}

export function getDefaultStackForArtifact(
  format: SourceArtifactFormat,
  projectName?: string,
  description?: string
): TargetStack {
  const nameDesc = `${projectName || ''} ${description || ''}`.toLowerCase();
  const isMobilePort = nameDesc.includes('apk') || nameDesc.includes('android');
  const isGame = /game|2d|arcade|shooter|cs\b/.test(nameDesc);

  switch (format) {
    case 'android_apk':
      return {
        frontend: isGame ? 'Android (SurfaceView / Canvas)' : 'Android (Kotlin / Jetpack Compose)',
        backend: 'Native Android (Kotlin Coroutines)',
        database: 'Room (SQLite) / Jetpack DataStore'
      };
    case 'windows_pe':
      if (isMobilePort) {
        return {
          frontend: 'Android (Kotlin / SurfaceView)',
          backend: 'Native Android',
          database: 'Room (SQLite)'
        };
      }
      if (isGame) {
        return {
          frontend: 'C++ / SDL2 / DirectX',
          backend: 'C++ Native Desktop Engine',
          database: 'Local File Storage / SQLite'
        };
      }
      return {
        frontend: 'C# (.NET 8 / WinUI 3)',
        backend: 'Native Desktop Runtime',
        database: 'SQLite / Local AppData'
      };
    case 'debian_package':
      return {
        frontend: 'Linux Native (GTK4 / Qt6)',
        backend: 'Rust / C++',
        database: 'SQLite'
      };
    case 'macos_dmg':
    case 'macos_app_bundle':
      return {
        frontend: 'macOS Native (Swift / SwiftUI)',
        backend: 'Swift Native Runtime',
        database: 'SwiftData / SQLite'
      };
    case 'java_jar':
      return {
        frontend: 'JavaFX / Web UI',
        backend: 'Java 21 (Spring Boot 3)',
        database: 'PostgreSQL / H2'
      };
    case 'electron_asar':
      return {
        frontend: 'Electron + React (TypeScript)',
        backend: 'Node.js Main Process',
        database: 'SQLite / Local Storage'
      };
    case 'javascript_bundle':
    case 'zip_archive':
    case 'tar_archive':
    case 'unknown':
    default:
      return {
        frontend: 'React + Vite (TypeScript)',
        backend: 'NestJS',
        database: 'PostgreSQL'
      };
  }
}

export const PhaseSchema = z.object({
  id: z.string().regex(/^P\d+$/, 'Phase id must match P0-P9 format'),
  name: z.string().min(1),
  description: z.string().default(''),
  dependsOn: z.array(z.string()).default([]),
  exitCriteria: z.array(z.string()).default([])
});
export type Phase = z.infer<typeof PhaseSchema>;

export const GapSchema = z.object({
  id: z.string().regex(/^G-\d+$/, 'Gap id must match G-XXXX format'),
  description: z.string().min(1),
  severity: z.enum(['low', 'medium', 'high', 'critical'])
});
export type Gap = z.infer<typeof GapSchema>;

export const QualityReportSchema = z.object({
  status: z.enum(['draft', 'pass', 'pass_with_warnings', 'fail']),
  errors: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([])
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

export const FeatureSchema = z.object({
  featureId: z.string().regex(/^FEAT-\d+$/, 'featureId must match FEAT-XXXX format'),
  title: z.string().min(1).max(200),
  description: z.string().default(''),
  category: z.enum(['feature', 'ui', 'api', 'data', 'workflow', 'security', 'integration', 'infrastructure']),
  priority: z.enum(['P0', 'P1', 'P2']),
  sourceFindingIds: z.array(z.string()).default([]),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed', 'unknown']),
  acceptanceCriteria: z.array(z.string().min(1)).default([]),
  relatedRequirementIds: z.array(z.string()).default([]),
  humanOverview: z.string().optional(),
  agentSpec: z.object({
    componentPath: z.string().optional(),
    stateModel: z.string().optional(),
    testCriteria: z.array(z.string()).optional()
  }).optional()
});
export type Feature = z.infer<typeof FeatureSchema>;

export const ScreenSpecSchema = z.object({
  screenId: z.string().regex(/^SCR-\d+$/, 'screenId must match SCR-XXXX format'),
  name: z.string().min(1).max(200),
  description: z.string().default(''),
  route: z.string().optional(),
  componentName: z.string().optional(),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed', 'unknown']),
  sourceFindingIds: z.array(z.string()).default([]),
  uiElements: z.array(z.object({
    elementId: z.string(),
    type: z.string(),
    label: z.string().optional(),
    validation: z.array(z.string()).default([])
  })).default([]),
  navigation: z.array(z.object({
    from: z.string(),
    to: z.string(),
    trigger: z.string()
  })).default([]),
  states: z.array(z.object({
    stateId: z.string(),
    name: z.string(),
    description: z.string()
  })).default([])
});
export type ScreenSpec = z.infer<typeof ScreenSpecSchema>;

export const UserWorkflowSchema = z.object({
  workflowId: z.string().regex(/^WF-\d+$/, 'workflowId must match WF-XXXX format'),
  name: z.string().min(1).max(200),
  description: z.string().default(''),
  actor: z.string().default('user'),
  steps: z.array(z.object({
    stepId: z.string(),
    description: z.string(),
    screenId: z.string().optional(),
    apiCall: z.string().optional(),
    expectedOutcome: z.string()
  })).min(1),
  preconditions: z.array(z.string()).default([]),
  postconditions: z.array(z.string()).default([]),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed', 'unknown']),
  sourceFindingIds: z.array(z.string()).default([])
});
export type UserWorkflow = z.infer<typeof UserWorkflowSchema>;

export const ArchitectureComponentSchema = z.object({
  componentId: z.string().regex(/^ARCH-\d+$/, 'componentId must match ARCH-XXXX format'),
  name: z.string().min(1).max(200),
  type: z.enum(['frontend', 'backend', 'database', 'service', 'gateway', 'worker', 'integration']),
  responsibility: z.string().min(1),
  technology: z.string().optional(),
  interfaces: z.array(z.object({
    name: z.string(),
    protocol: z.string(),
    contract: z.string().optional()
  })).default([]),
  dependsOn: z.array(z.string()).default([]),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed']),
  sourceFindingIds: z.array(z.string()).default([])
});
export type ArchitectureComponent = z.infer<typeof ArchitectureComponentSchema>;

export const DatabaseEntitySchema = z.object({
  entityId: z.string().regex(/^ENT-\d+$/, 'entityId must match ENT-XXXX format'),
  name: z.string().min(1).max(200),
  description: z.string().default(''),
  attributes: z.array(z.object({
    name: z.string(),
    type: z.string(),
    required: z.boolean().default(true),
    description: z.string().optional()
  })).min(1),
  relationships: z.array(z.object({
    type: z.enum(['one-to-one', 'one-to-many', 'many-to-one', 'many-to-many']),
    targetEntityId: z.string(),
    description: z.string()
  })).default([]),
  indexes: z.array(z.string()).default([]),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed']),
  sourceFindingIds: z.array(z.string()).default([])
});
export type DatabaseEntity = z.infer<typeof DatabaseEntitySchema>;

export const APIContractSchema = z.object({
  contractId: z.string().regex(/^API-\d+$/, 'contractId must match API-XXXX format'),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS']),
  path: z.string().min(1),
  summary: z.string().min(1),
  request: z.object({
    params: z.array(z.object({ name: z.string(), type: z.string(), required: z.boolean() })).default([]),
    query: z.array(z.object({ name: z.string(), type: z.string(), required: z.boolean() })).default([]),
    body: z.object({ schema: z.string().optional(), example: z.string().optional() }).optional()
  }).optional(),
  responses: z.array(z.object({
    status: z.number().int(),
    description: z.string(),
    schema: z.string().optional()
  })).min(1),
  authentication: z.enum(['none', 'bearer', 'api_key', 'session']).default('bearer'),
  authorization: z.array(z.string()).default([]),
  rateLimit: z.object({ requests: z.number().int(), window: z.string() }).optional(),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed']),
  sourceFindingIds: z.array(z.string()).default([])
});
export type APIContract = z.infer<typeof APIContractSchema>;

export const BusinessRuleSchema = z.object({
  ruleId: z.string().regex(/^BR-\d+$/, 'ruleId must match BR-XXXX format'),
  name: z.string().min(1).max(200),
  description: z.string().min(1),
  domain: z.string().min(1),
  logic: z.string().min(1),
  triggers: z.array(z.string()).default([]),
  exceptions: z.array(z.string()).default([]),
  epistemicStatus: z.enum(['observed', 'inferred', 'proposed']),
  sourceFindingIds: z.array(z.string()).default([])
});
export type BusinessRule = z.infer<typeof BusinessRuleSchema>;

export const TestSpecificationSchema = z.object({
  testId: z.string().regex(/^TS-\d+$/, 'testId must match TS-XXXX format'),
  name: z.string().min(1).max(200),
  type: z.enum(['unit', 'integration', 'e2e', 'contract', 'performance', 'security']),
  target: z.string().min(1),
  requirementIds: z.array(z.string()).default([]),
  taskIds: z.array(z.string()).default([]),
  description: z.string().min(1),
  steps: z.array(z.string()).min(1),
  expectedResult: z.string().min(1),
  testData: z.object({ setup: z.string().optional(), teardown: z.string().optional() }).optional(),
  priority: z.enum(['P0', 'P1', 'P2']).default('P1')
});
export type TestSpecification = z.infer<typeof TestSpecificationSchema>;

export const DecisionSchema = z.object({
  decisionId: z.string().regex(/^DEC-\d+$/, 'decisionId must match DEC-XXXX format'),
  title: z.string().min(1).max(200),
  context: z.string().min(1),
  decision: z.string().min(1),
  alternatives: z.array(z.object({ option: z.string(), rationale: z.string() })).default([]),
  implications: z.array(z.string()).default([]),
  status: z.enum(['proposed', 'accepted', 'superseded', 'rejected']).default('proposed'),
  relatedIds: z.array(z.string()).default([])
});
export type Decision = z.infer<typeof DecisionSchema>;

export const BlockerSchema = z.object({
  blockerId: z.string().regex(/^BLK-\d+$/, 'blockerId must match BLK-XXXX format'),
  title: z.string().min(1).max(200),
  description: z.string().min(1),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  affectedTaskIds: z.array(z.string()).default([]),
  affectedRequirementIds: z.array(z.string()).default([]),
  status: z.enum(['open', 'in_progress', 'resolved', 'accepted', 'deferred']).default('open'),
  resolution: z.string().optional(),
  resolvedAt: z.string().optional()
});
export type Blocker = z.infer<typeof BlockerSchema>;

export const UnknownSchema = z.object({
  unknownId: z.string().regex(/^UNK-\d+$/, 'unknownId must match UNK-XXXX format'),
  topic: z.string().min(1).max(200),
  question: z.string().min(1),
  impact: z.enum(['low', 'medium', 'high', 'critical']),
  suggestedInvestigation: z.string().optional(),
  relatedFindingIds: z.array(z.string()).default([]),
  relatedRequirementIds: z.array(z.string()).default([])
});
export type Unknown = z.infer<typeof UnknownSchema>;

export const GenerationMetadataSchema = z.object({
  generatedAt: z.string().datetime(),
  generatorVersion: z.string().min(1),
  inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  reaVersion: z.string().min(1),
  evidenceVersion: z.string().min(1),
  findingVersion: z.string().min(1),
  schemaVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  aiProvider: z.string().nullable().default(null),
  aiModel: z.string().nullable().default(null),
  deterministic: z.boolean().default(true),
  durationMs: z.number().int().nonnegative().default(0)
});
export type GenerationMetadata = z.infer<typeof GenerationMetadataSchema>;

export type ProjectDomain = 'game_2d' | 'mobile_native' | 'desktop_utility' | 'web_saas';

export const ProjectDomainSchema = z.enum(['game_2d', 'mobile_native', 'desktop_utility', 'web_saas']);

export const BlueprintSchema = z.object({
  schemaVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'schemaVersion must follow semver'),
  blueprintId: z.string().regex(/^BP-\d+$/, 'blueprintId must match BP-XXXX format'),
  project: z.object({
    name: z.string().min(1).max(120),
    description: z.string().default(''),
    targetStack: z.record(z.any()).default({}),
    intendedUse: z.string().min(1),
    domain: ProjectDomainSchema.optional()
  }),
  source: z.object({
    kind: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    analysisStatus: z.string().min(1),
    reaVersion: z.string().nullable().default(null)
  }),
  findings: z.array(FindingSchema).default([]),
  evidence: z.array(EvidenceRecordSchema).default([]),
  features: z.array(FeatureSchema).default([]),
  requirements: z.array(RequirementSchema).default([]),
  screenSpecs: z.array(ScreenSpecSchema).default([]),
  userWorkflows: z.array(UserWorkflowSchema).default([]),
  architecture: z.array(ArchitectureComponentSchema).default([]),
  databaseDesign: z.array(DatabaseEntitySchema).default([]),
  apiContracts: z.array(APIContractSchema).default([]),
  businessRules: z.array(BusinessRuleSchema).default([]),
  phases: z.array(PhaseSchema).default([]),
  tasks: z.array(DevelopmentTaskSchema).default([]),
  testSpecifications: z.array(TestSpecificationSchema).default([]),
  decisions: z.array(DecisionSchema).default([]),
  blockers: z.array(BlockerSchema).default([]),
  unknowns: z.array(UnknownSchema).default([]),
  gaps: z.array(GapSchema).default([]),
  quality: QualityReportSchema.default({ status: 'draft', errors: [], warnings: [] }),
  generation: GenerationMetadataSchema.optional(),
  resolvedGaps: z.array(z.object({
    gapId: z.string(),
    description: z.string(),
    severity: z.string(),
    riskAssessment: z.string(),
    recommendation: z.string(),
    epistemicStatus: z.literal('proposed')
  })).optional(),
  aiEnrichment: z.object({
    status: z.enum(['success', 'timed_out', 'failed', 'disabled']).optional(),
    message: z.string().optional(),
    canRetry: z.boolean().optional(),
    architectureNarrative: z.string().optional(),
    architectureDiagram: z.string().optional(),
    databaseDDL: z.string().optional(),
    firstPromptInstructions: z.string().optional(),
    resolvedGapsDoc: z.string().optional(),
    domain: z.string().optional(),
    capabilities: z.array(z.record(z.unknown())).optional(),
    stagedDocuments: z.array(z.object({
      path: z.string(),
      title: z.string(),
      content: z.string()
    })).optional()
  }).optional()
}).superRefine((data, ctx) => {
  const taskMap = new Map<string, string[]>();
  for (const t of data.tasks) {
    taskMap.set(t.taskId, t.dependsOn);
  }

  const visited = new Set<string>();
  const recursionStack = new Set<string>();

  function hasCycle(taskId: string): boolean {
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
      if (hasCycle(taskId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Cyclic task dependency detected involving task "${taskId}".`,
          path: ['tasks']
        });
        break;
      }
    }
  }

  const reqIds = new Set(data.requirements.map((r) => r.requirementId));
  for (let i = 0; i < data.tasks.length; i++) {
    const task = data.tasks[i];
    for (const reqId of task.requirementIds) {
      if (!reqIds.has(reqId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Task ${task.taskId} references unknown requirementId "${reqId}".`,
          path: ['tasks', i, 'requirementIds']
        });
      }
    }
  }

  const phaseIds = new Set(data.phases.map((p) => p.id));
  for (let i = 0; i < data.tasks.length; i++) {
    const task = data.tasks[i];
    if (phaseIds.size > 0 && !phaseIds.has(task.phaseId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Task ${task.taskId} references unknown phaseId "${task.phaseId}".`,
        path: ['tasks', i, 'phaseId']
      });
    }
  }

  const featureIds = new Set(data.features.map((f) => f.featureId));
  for (let i = 0; i < data.requirements.length; i++) {
    const req = data.requirements[i];
    for (const featId of req.sourceFindingIds) {
      if (!featureIds.has(featId) && !data.findings.some(f => f.findingId === featId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Requirement ${req.requirementId} references unknown sourceFindingId "${featId}".`,
          path: ['requirements', i, 'sourceFindingIds']
        });
      }
    }
  }

  const evidenceIds = new Set(data.evidence.map((e) => e.evidenceId));
  for (let i = 0; i < data.findings.length; i++) {
    const finding = data.findings[i];
    if (finding.epistemicStatus === 'observed') {
      for (const evId of finding.evidenceIds) {
        if (!evidenceIds.has(evId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Observed finding ${finding.findingId} references unknown evidenceId "${evId}".`,
            path: ['findings', i, 'evidenceIds']
          });
        }
      }
    }
  }

  const findingIds = new Set(data.findings.map((f) => f.findingId));
  for (let i = 0; i < data.features.length; i++) {
    const feature = data.features[i];
    for (const fid of feature.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Feature ${feature.featureId} references unknown findingId "${fid}".`,
          path: ['features', i, 'sourceFindingIds']
        });
      }
    }
  }
});

export type Blueprint = z.infer<typeof BlueprintSchema>;

export * from './public-showcase.js';