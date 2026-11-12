import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BlueprintService } from './blueprint.service.js';

describe('BlueprintService — Phase 12.6 Staged Documents Overlay', () => {
  let service: BlueprintService;
  let mockBlueprintModel: any;
  let mockProjectsService: any;

  const baseBlueprintDoc: any = {
    schemaVersion: '1.0.0',
    blueprintId: 'BP-TEST-001',
    projectId: 'proj-001',
    ownerId: 'user-001',
    projectMeta: {
      id: 'proj-001',
      name: 'TestApp',
      description: 'Test application',
      domain: 'web_saas',
      targetStack: { frontend: 'React', backend: 'NestJS', database: 'PostgreSQL', language: 'TypeScript' }
    },
    source: { artifactId: 'art-1', format: 'zip', sha256: 'a'.repeat(64) },
    findings: [],
    evidence: [],
    features: [],
    requirements: [],
    screenSpecs: [],
    userWorkflows: [],
    architecture: [],
    databaseDesign: [],
    apiContracts: [],
    businessRules: [],
    phases: [],
    tasks: [],
    testSpecifications: [],
    decisions: [],
    blockers: [],
    unknowns: [],
    gaps: [],
    resolvedGaps: [],
    quality: { score: 90, readiness: 'ready', metrics: {}, checks: [] },
    generation: { generatorVersion: '1.0.0', inputFingerprint: 'fp-1', deterministic: false },
    aiEnrichment: {
      status: 'success',
      stagedDocuments: [
        {
          path: '02-REQUIREMENTS/PRD.md',
          title: 'Product Requirements Document',
          content: '# AI Authored PRD\n\nExhaustive production-grade PRD content.'
        }
      ]
    }
  };

  beforeEach(() => {
    mockBlueprintModel = {
      findOne: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(baseBlueprintDoc)
        }),
        exec: vi.fn().mockResolvedValue(baseBlueprintDoc)
      })
    };
    mockProjectsService = {
      findById: vi.fn().mockResolvedValue({ _id: 'proj-001', ownerId: 'user-001' })
    };

    service = new BlueprintService(
      mockBlueprintModel,
      {} as any,
      {} as any,
      {} as any,
      mockProjectsService,
      {} as any,
      {} as any
    );
  });

  it('overlays cached aiEnrichment.stagedDocuments onto rendered documents in getBlueprintDocuments', async () => {
    const docs = await service.getBlueprintDocuments('user-001', 'proj-001', 'BP-TEST-001');
    const prd = docs.find((d) => d.path === '02-REQUIREMENTS/PRD.md');

    expect(prd).toBeDefined();
    expect(prd?.content).toBe('# AI Authored PRD\n\nExhaustive production-grade PRD content.');
  });
});
