import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import request from 'supertest';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { SourcesModule } from '../src/sources/sources.module.js';
import { CapabilitiesModule } from '../src/capabilities/capabilities.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { AnalysisModule } from '../src/analysis/analysis.module.js';
import { BlueprintModule } from '../src/blueprint/blueprint.module.js';
import { AIModule } from '../src/ai/ai.module.js';
import { AIService } from '../src/ai/ai.service.js';
import { BlueprintService } from '../src/blueprint/blueprint.service.js';
import { getRedisConnectionConfig } from '../src/jobs/redis-connection.js';
import { MockAIProvider } from '@reforge/ai-provider';

describe('Phase 8 — Universal AI Connector & Blueprint Enrichment Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aiService: AIService;
  let blueprintService: BlueprintService;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri),
        BullModule.forRootAsync({
          useFactory: () => ({
            connection: getRedisConnectionConfig()
          })
        }),
        HealthModule,
        UsersModule,
        AuthModule,
        ProjectsModule,
        SourcesModule,
        CapabilitiesModule,
        JobsModule,
        AnalysisModule,
        BlueprintModule,
        AIModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    aiService = moduleFixture.get<AIService>(AIService);
    blueprintService = moduleFixture.get<BlueprintService>(BlueprintService);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('8.1: AIService initializes from AI_API_KEY environment variable', async () => {
    // If AI_API_KEY is in .env (starts with nvapi-), it should identify NVIDIA NIM
    const isAvail = aiService.isAvailable();
    const detected = aiService.getDetectedProvider();

    if (process.env.AI_API_KEY?.startsWith('nvapi-')) {
      expect(isAvail).toBe(true);
      expect(detected).toBeDefined();
      expect(detected?.providerId).toBe('nvidia-nim');
      expect(detected?.providerName).toBe('NVIDIA NIM');
      expect(detected?.defaultModel).toBe('meta/llama-3.1-70b-instruct');
      expect(detected?.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
    } else {
      expect(detected).toBeDefined();
    }
  });

  it('8.2: AIService probeConnection returns health and latency', async () => {
    // Test with mock provider setup to ensure deterministic test without network flakiness
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'mock-model' });

    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const probe = await aiService.probeConnection();
    expect(probe.ok).toBe(true);
    expect(probe.provider).toBe('NVIDIA NIM');
    expect(probe.model).toBe('meta/llama-3.1-70b-instruct');
    expect(typeof probe.latencyMs).toBe('number');
  });

  it('8.3: Probe returns error when AI key is missing or disabled', async () => {
    aiService.setProvider(null, null);
    const probe = await aiService.probeConnection();
    expect(probe.ok).toBe(false);
    expect(probe.error).toBe('No AI_API_KEY configured');
  });

  it('8.4: Capabilities API exposes AI provider status', async () => {
    // Set active mock provider
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'mock-model' });
    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const res = await request(app.getHttpServer())
      .get('/capabilities')
      .expect(200);

    expect(res.body.aiProvider).toBeDefined();
    expect(res.body.aiProvider.available).toBe(true);
    expect(res.body.aiProvider.providerId).toBe('nvidia-nim');
    expect(res.body.aiProvider.providerName).toBe('NVIDIA NIM');
    expect(res.body.aiProvider.model).toBe('meta/llama-3.1-70b-instruct');
  });

  it('8.5: Blueprint enrichment pipeline synthesizes architecture recommendations', async () => {
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'meta/llama-3.1-70b-instruct' });
    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const initialBlueprint: any = {
      schemaVersion: '1.0.0',
      blueprintId: 'BP-0001',
      project: {
        name: 'Legacy Electron App',
        description: 'Existing desktop app',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
        intendedUse: 'modernization'
      },
      source: {
        kind: 'electron_asar',
        sha256: 'a'.repeat(64),
        analysisStatus: 'completed'
      },
      findings: [],
      evidence: [],
      features: [],
      requirements: [],
      screenSpecs: [],
      userWorkflows: [],
      architecture: [
        {
          componentId: 'ARCH-0001',
          name: 'Main Process',
          type: 'backend',
          responsibility: 'IPC gateway',
          epistemicStatus: 'observed',
          interfaces: [],
          dependsOn: [],
          sourceFindingIds: []
        }
      ],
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
      quality: { status: 'pass', errors: [], warnings: [] }
    };

    // Enrich with AI enabled
    const enriched = await aiService.enrichBlueprint(
      initialBlueprint,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );

    // Verify enrichment
    // Description should remain clean (not polluted with AI meta-headers)
    expect(enriched.project.description).toBe('Existing desktop app');
    // Architecture narrative should be in aiEnrichment
    expect(enriched.aiEnrichment?.architectureNarrative).toBeDefined();
    expect(enriched.aiEnrichment?.architectureNarrative).toContain('Mock response for:');
    expect(enriched.decisions.length).toBe(1);
    expect(enriched.decisions[0].decisionId).toBe('DEC-0001');
    expect(enriched.decisions[0].status).toBe('proposed');
    expect(enriched.decisions[0].title).toContain('AI Target Stack Migration Advice');
  });

  it('8.6: Graceful fallback when AI encounters error or is disabled', async () => {
    // When enableAI is false:
    const initialBlueprint: any = {
      project: { name: 'Test App', description: 'Original Description' },
      decisions: []
    };

    const result = await aiService.enrichBlueprint(
      initialBlueprint,
      { frontend: 'React' },
      { enableAI: false }
    );

    expect(result.project.description).toBe('Original Description');
    expect(result.decisions.length).toBe(0);

    // When provider throws an error:
    const failingProvider: any = {
      generate: async () => {
        throw new Error('503 Service Unavailable');
      }
    };
    aiService.setProvider(failingProvider, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: [],
      protocol: 'openai-compatible'
    });

    const safeFallbackResult = await aiService.enrichBlueprint(
      initialBlueprint,
      { frontend: 'React' },
      { enableAI: true }
    );

    // Should return initial blueprint without throwing!
    expect(safeFallbackResult.project.description).toBe('Original Description');
    expect(safeFallbackResult.decisions.length).toBe(0);
  });

  it('8.7: AI Gap & Issue Advisory Engine scans unknowns/gaps and produces strictly proposed recommendations', async () => {
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'meta/llama-3.1-70b-instruct' });
    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const testBlueprintWithGaps: any = {
      schemaVersion: '1.0.0',
      blueprintId: 'BP-0002',
      project: {
        name: 'Legacy Cloud App',
        description: 'App with legacy gaps',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
        intendedUse: 'modernization'
      },
      source: {
        kind: 'electron_asar',
        sha256: 'b'.repeat(64),
        analysisStatus: 'completed'
      },
      findings: [
        {
          findingId: 'F-0099',
          title: 'Dynamic Remote Script Execution',
          statement: 'Detected unverified remote script loading in renderer process.',
          category: 'risk',
          epistemicStatus: 'unknown',
          confidence: 0.9,
          evidenceIds: []
        }
      ],
      evidence: [],
      features: [],
      requirements: [],
      screenSpecs: [],
      userWorkflows: [],
      architecture: [
        {
          componentId: 'ARCH-0001',
          name: 'Core Module',
          type: 'backend',
          responsibility: 'Logic',
          epistemicStatus: 'observed',
          interfaces: [],
          dependsOn: [],
          sourceFindingIds: []
        }
      ],
      databaseDesign: [
        {
          entityId: 'ENT-0001',
          name: 'UserAccount',
          description: 'User authentication entity',
          attributes: [{ name: 'email', type: 'string', required: true }],
          relationships: [],
          indexes: ['email'],
          epistemicStatus: 'observed',
          sourceFindingIds: []
        }
      ],
      apiContracts: [],
      businessRules: [],
      phases: [],
      tasks: [
        {
          taskId: 'TSK-0001',
          title: 'Scaffold Workspace',
          phaseId: 'P1',
          description: 'Setup monorepo',
          acceptanceCriteria: ['Tests pass'],
          requirementIds: [],
          dependsOn: []
        }
      ],
      testSpecifications: [],
      decisions: [],
      blockers: [],
      unknowns: [
        {
          unknownId: 'UNK-0001',
          topic: 'Token Storage',
          question: 'Where are session tokens persisted?',
          impact: 'high',
          relatedFindingIds: [],
          relatedRequirementIds: []
        }
      ],
      gaps: [
        {
          id: 'G-0001',
          description: 'No CSRF protection on legacy endpoints',
          severity: 'high'
        }
      ],
      quality: { status: 'pass', errors: [], warnings: [] }
    };

    const enriched = await aiService.enrichBlueprint(
      testBlueprintWithGaps,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );

    // Verify Gap Advisory Engine output
    expect(enriched.resolvedGaps).toBeDefined();
    expect(enriched.resolvedGaps.length).toBeGreaterThanOrEqual(3); // UNK-0001, G-0001, F-0099

    // Check strict epistemic invariant: every resolved gap must be proposed!
    for (const gap of enriched.resolvedGaps) {
      expect(gap.epistemicStatus).toBe('proposed');
      expect(gap.gapId).toBeDefined();
      expect(gap.recommendation).toBeDefined();
      expect(gap.riskAssessment).toBeDefined();
    }

    // Verify docs-renderer generates RESOLVED-GAPS-AND-RECOMMENDATIONS.md
    const { renderAllDocuments } = await import('@reforge/docs-renderer');
    const docs = renderAllDocuments(enriched);
    const gapsDoc = docs.find((d: any) => d.path === '01-ANALYSIS/RESOLVED-GAPS-AND-RECOMMENDATIONS.md');
    expect(gapsDoc).toBeDefined();
    expect(gapsDoc.content).toContain('Resolved Gaps & Architecture Risk Advisory');
    expect(gapsDoc.content).toContain('Epistemic Rigor Invariant');
    expect(gapsDoc.content).toContain('proposed');

    const rootGapsDoc = docs.find((d: any) => d.path === 'RESOLVED-GAPS-AND-RECOMMENDATIONS.md');
    expect(rootGapsDoc).toBeUndefined();
  });

  it('8.8: Deep Markdown Generation produces full Mermaid diagrams, PostgreSQL DDLs, and agent instructions', async () => {
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'meta/llama-3.1-70b-instruct' });
    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const testBlueprint: any = {
      schemaVersion: '1.0.0',
      blueprintId: 'BP-0003',
      project: {
        name: 'Enterprise App',
        description: 'Modernizing legacy service',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
        intendedUse: 'modernization'
      },
      source: { kind: 'electron_asar', sha256: 'c'.repeat(64), analysisStatus: 'completed' },
      findings: [],
      evidence: [],
      features: [],
      requirements: [],
      screenSpecs: [],
      userWorkflows: [],
      architecture: [
        {
          componentId: 'ARCH-0001',
          name: 'AuthController',
          type: 'backend',
          responsibility: 'Auth gateway',
          epistemicStatus: 'observed',
          interfaces: [{ name: 'login', protocol: 'POST' }],
          dependsOn: [],
          sourceFindingIds: []
        }
      ],
      databaseDesign: [
        {
          entityId: 'ENT-0001',
          name: 'Session',
          description: 'Session store',
          attributes: [
            { name: 'session_token', type: 'string', required: true },
            { name: 'user_id', type: 'string', required: true }
          ],
          relationships: [],
          indexes: ['session_token'],
          epistemicStatus: 'observed',
          sourceFindingIds: []
        }
      ],
      apiContracts: [],
      businessRules: [],
      phases: [],
      tasks: [{ taskId: 'TSK-0001', title: 'Init', phaseId: 'P1', acceptanceCriteria: ['OK'], requirementIds: [], dependsOn: [] }],
      testSpecifications: [],
      decisions: [],
      blockers: [],
      unknowns: [],
      gaps: [],
      quality: { status: 'pass', errors: [], warnings: [] }
    };

    const enriched = await aiService.enrichBlueprint(
      testBlueprint,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );

    const { renderAllDocuments } = await import('@reforge/docs-renderer');
    const docs = renderAllDocuments(enriched);

    // 1. Architecture Document
    const archDoc = docs.find((d: any) => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
    expect(archDoc).toBeDefined();
    expect(archDoc.content).toContain('flowchart TD');
    expect(archDoc.content).toContain('sequenceDiagram');
    expect(archDoc.content).toContain('Legacy-to-Modern Architecture Translation Rationale');

    // 2. Database Schema Document
    const dbDoc = docs.find((d: any) => d.path === '04-ARCHITECTURE/DATABASE-SCHEMA.md');
    expect(dbDoc).toBeDefined();
    expect(dbDoc.content).toContain('erDiagram');
    expect(dbDoc.content).toContain('CREATE TABLE');
    expect(dbDoc.content).toContain('CREATE INDEX');
    expect(dbDoc.content).toContain('Schema');

    // 3. Autonomous Coding Agent First Prompt
    const promptDoc = docs.find((d: any) => d.path === '00-START-HERE/FIRST-PROMPT.md');
    expect(promptDoc).toBeDefined();
    expect(promptDoc.content).toContain('Scaffolding & Setup Instructions');
    expect(promptDoc.content).toContain('Pinned Dependencies & Tooling Versions');
    expect(promptDoc.content).toContain('Target Repository Directory Structure');
  });

  it('8.9: Zero Secret Leakage Invariant: API keys are never exposed in logs, outputs, or error messages', async () => {
    const rawSecretKey = 'nvapi-SECRET1234567890abcdef1234567890';
    const rawOpenAIKey = 'sk-proj-SUPERSECRET1234567890abcdef1234567890';

    // 1. Redact check on sensitive patterns
    const { redactSensitiveData } = await import('@reforge/contracts');
    expect(redactSensitiveData(`Failed with key: ${rawSecretKey}`)).not.toContain(rawSecretKey);
    expect(redactSensitiveData(`Failed with key: ${rawSecretKey}`)).toContain('[REDACTED_SECRET]');
    expect(redactSensitiveData(`Failed with key: ${rawOpenAIKey}`)).not.toContain(rawOpenAIKey);

    // 2. Probe connection error check with injected secret in error message
    const leakingProvider: any = {
      generate: async () => {
        throw new Error(`Unauthorized access with bearer ${rawSecretKey}`);
      }
    };
    aiService.setProvider(leakingProvider, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: [],
      protocol: 'openai-compatible'
    });

    const probeResult = await aiService.probeConnection();
    expect(probeResult.ok).toBe(false);
    expect(probeResult.error).not.toContain(rawSecretKey);
    expect(probeResult.error).toContain('[REDACTED_SECRET]');
  });

  // New tests for pre-flight probe failure and re-enrichment
  it('8.10: Pre-flight probe failure returns deterministic blueprint with aiEnrichment.status === failed', async () => {
    // Set up a provider that will fail the probe
    const failingProvider: any = {
      generate: async () => {
        throw new Error('401 Unauthorized');
      }
    };
    aiService.setProvider(failingProvider, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const initialBlueprint: any = {
      schemaVersion: '1.0.0',
      blueprintId: 'BP-0004',
      project: {
        name: 'Test App',
        description: 'Test description',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
        intendedUse: 'modernization'
      },
      source: { kind: 'electron_asar', sha256: 'd'.repeat(64), analysisStatus: 'completed' },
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
      quality: { status: 'pass', errors: [], warnings: [] }
    };

    // Enrich with AI enabled but provider will fail pre-flight
    const enriched = await aiService.enrichBlueprint(
      initialBlueprint,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );

    // Should return deterministic blueprint with failed status
    expect(enriched.aiEnrichment).toBeDefined();
    expect(enriched.aiEnrichment.status).toBe('failed');
    expect(enriched.aiEnrichment.message).toContain('pre-flight check failed');
    expect(enriched.aiEnrichment.canRetry).toBe(true);
    // Original blueprint data should be preserved
    expect(enriched.project.name).toBe('Test App');
    expect(enriched.blueprintId).toBe('BP-0004');
  });

  it('8.11: Re-enrichment endpoint updates blueprint with successful AI enrichment', async () => {
    // First create a blueprint with failed AI enrichment
    const failingProvider: any = {
      generate: async () => {
        throw new Error('401 Unauthorized');
      }
    };
    aiService.setProvider(failingProvider, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    const initialBlueprint: any = {
      schemaVersion: '1.0.0',
      blueprintId: 'BP-0005',
      project: {
        name: 'Retry App',
        description: 'Test for retry',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
        intendedUse: 'modernization'
      },
      source: { kind: 'electron_asar', sha256: 'e'.repeat(64), analysisStatus: 'completed' },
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
      quality: { status: 'pass', errors: [], warnings: [] }
    };

    // First enrichment fails
    const failedEnrichment = await aiService.enrichBlueprint(
      initialBlueprint,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );
    expect(failedEnrichment.aiEnrichment.status).toBe('failed');

    // Now switch to a working mock provider
    const mock = new MockAIProvider();
    await mock.initialize({ provider: 'mock', model: 'meta/llama-3.1-70b-instruct' });
    aiService.setProvider(mock, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'meta/llama-3.1-70b-instruct',
      supportedModels: ['meta/llama-3.1-70b-instruct'],
      protocol: 'openai-compatible'
    });

    // Re-enrich using the service method (simulating the re-enrichment endpoint)
    const reEnriched = await aiService.enrichBlueprint(
      failedEnrichment,
      { frontend: 'React', backend: 'NestJS', database: 'MongoDB' },
      { enableAI: true }
    );

    // Should now have successful enrichment
    expect(reEnriched.aiEnrichment.status).toBe('success');
    expect(reEnriched.aiEnrichment.architectureNarrative).toBeDefined();
    expect(reEnriched.aiEnrichment.canRetry).toBe(false);
    // Original data preserved
    expect(reEnriched.project.name).toBe('Retry App');
    expect(reEnriched.blueprintId).toBe('BP-0005');
  });

  it('8.12: Fallback cascade automatically switches model when primary model returns 410 Gone', async () => {
    const candidate1 = 'meta/llama-3.1-70b-instruct';
    const candidate2 = 'meta/llama-3.3-70b-instruct';

    aiService.setProviderFactory((model: string) => {
      return {
        name: 'mock',
        supportedModels: [candidate1, candidate2],
        async initialize() {},
        async validateConfig() { return true; },
        async estimateCost() { return { promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0, currency: 'USD' }; },
        async close() {},
        async generate() {
          if (model === candidate1) {
            throw new Error('HTTP 410 Gone: The requested model has been decommissioned.');
          }
          return {
            content: 'pong',
            model: candidate2,
            provider: 'NVIDIA NIM',
            metadata: {}
          };
        }
      } as any;
    });

    const primaryMock = aiService.createProvider({
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: candidate1,
      supportedModels: [candidate1, candidate2],
      protocol: 'openai-compatible'
    }, candidate1);

    aiService.setProvider(
      primaryMock,
      {
        providerId: 'nvidia-nim',
        providerName: 'NVIDIA NIM',
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        defaultModel: candidate1,
        supportedModels: [candidate1, candidate2],
        protocol: 'openai-compatible'
      },
      'default'
    );

    const probe = await aiService.probeConnection(5000);
    expect(probe.ok).toBe(true);
    expect(probe.switched).toBe(true);
    expect(probe.model).toBe(candidate2);
    expect(probe.modelSource).toBe('fallback_cascade');
    expect(aiService.getModelSource()).toBe('fallback_cascade');
    expect(aiService.getDetectedProvider()?.defaultModel).toBe(candidate2);
    expect(aiService.getActiveModel()).toBe(candidate2);

    // Clean up custom factory
    aiService.setProviderFactory(undefined);
  });

  it('8.13: Capability induction clusters low-level APK signals into high-level business capabilities with evidence grounding', async () => {
    const mockApkBlueprint: any = {
      blueprintId: 'BP-6446',
      schemaVersion: '1.0.0',
      project: {
        projectId: 'proj-dominos-001',
        name: "Domino's Pizza Delivery",
        description: 'Mobile food ordering and delivery application',
        targetStack: { frontend: 'Android', backend: 'Kotlin', database: 'Room' },
        domain: 'mobile_native'
      },
      source: {
        sourceArtifactId: 'art-apk-001',
        kind: 'android_apk',
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        analysisStatus: 'completed'
      },
      findings: [
        {
          findingId: 'F-0001',
          category: 'feature',
          title: 'Activity: com.dominos.order.PizzaCustomizerActivity',
          statement: 'Android Activity component handling custom pizza building',
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed in AndroidManifest.xml',
          evidenceIds: ['EV-0001'],
          limitations: []
        },
        {
          findingId: 'F-0002',
          category: 'feature',
          title: 'Activity: com.dominos.delivery.TrackerActivity',
          statement: 'Android Activity component handling GPS delivery tracking',
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed in AndroidManifest.xml',
          evidenceIds: ['EV-0002'],
          limitations: []
        },
        {
          findingId: 'F-0003',
          category: 'feature',
          title: 'Service: com.braze.push.BrazeFirebaseMessagingService',
          statement: 'Third-party tracking service for mobile push analytics',
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed in AndroidManifest.xml',
          evidenceIds: ['EV-0003'],
          limitations: []
        },
        {
          findingId: 'F-0004',
          category: 'security',
          title: 'Permission: android.permission.ACCESS_ADSERVICES_AD_ID',
          statement: 'Advertising identifier permission for ad attribution',
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed in AndroidManifest.xml',
          evidenceIds: ['EV-0004'],
          limitations: []
        },
        {
          findingId: 'F-0005',
          category: 'feature',
          title: 'Classes: classes2.dex',
          statement: 'Compiled secondary dex bytecode container',
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed zip archive entries',
          evidenceIds: ['EV-0005'],
          limitations: []
        }
      ],
      evidence: [
        { evidenceId: 'EV-0001', sourceArtifactId: 'art-apk-001', sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'PizzaCustomizerActivity' }, observationType: 'ast_structure', tool: 'REA', toolVersion: '6.9.0', digest: 'a1b2c3d4', dataSnippet: '<activity name=".PizzaCustomizerActivity"/>', limitations: [] },
        { evidenceId: 'EV-0002', sourceArtifactId: 'art-apk-001', sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'TrackerActivity' }, observationType: 'ast_structure', tool: 'REA', toolVersion: '6.9.0', digest: 'b2c3d4e5', dataSnippet: '<activity name=".TrackerActivity"/>', limitations: [] },
        { evidenceId: 'EV-0003', sourceArtifactId: 'art-apk-001', sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'BrazeFirebaseMessagingService' }, observationType: 'ast_structure', tool: 'REA', toolVersion: '6.9.0', digest: 'c3d4e5f6', dataSnippet: '<service name="com.braze..."/>', limitations: [] },
        { evidenceId: 'EV-0004', sourceArtifactId: 'art-apk-001', sourceLocator: { filePath: 'AndroidManifest.xml', symbol: 'ACCESS_ADSERVICES_AD_ID' }, observationType: 'ast_structure', tool: 'REA', toolVersion: '6.9.0', digest: 'd4e5f6a1', dataSnippet: '<uses-permission name="...ACCESS_ADSERVICES_AD_ID"/>', limitations: [] },
        { evidenceId: 'EV-0005', sourceArtifactId: 'art-apk-001', sourceLocator: { filePath: 'classes2.dex' }, observationType: 'binary_signature', tool: 'REA', toolVersion: '6.9.0', digest: 'e5f6a1b2', dataSnippet: 'classes2.dex', limitations: [] }
      ],
      features: [],
      requirements: [],
      tasks: [
        { taskId: 'T-0001', phaseId: 'P1', title: 'Initialize Android structure', description: 'Setup Gradle', requirementIds: [], dependsOn: [], acceptanceCriteria: ['Build passes'], status: 'not_started', executionOrder: 1 }
      ],
      phases: [
        { id: 'P1', name: 'Foundation', description: 'Core scaffolding', dependsOn: [], exitCriteria: ['App builds'] }
      ],
      screenSpecs: [],
      userWorkflows: [],
      architecture: [],
      databaseDesign: [],
      apiContracts: [],
      businessRules: [],
      testSpecifications: [],
      decisions: [],
      unknowns: [],
      blockers: [],
      gaps: [],
      quality: { status: 'pass', errors: [], warnings: [], score: 100 },
      generation: { generatorVersion: '1.0.0', generatedAt: new Date().toISOString(), deterministic: true }
    };

    const mockCapabilitiesJson = JSON.stringify({
      domain: 'Food & Beverage QSR',
      capabilities: [
        {
          capabilityId: 'CAP-0001',
          title: 'CAP-0001: Pizza Customization Matrix',
          category: 'feature',
          priority: 'P0',
          humanSummary: 'Allows customers to configure pizza crust, sauce, and toppings with live price updates.',
          agentSpec: {
            componentPath: 'app/src/main/java/com/dominos/ui/PizzaBuilder.kt',
            stateModel: 'PizzaCustomizationState',
            testCriteria: [
              'Given a base pizza, When topping added, Then price increments accordingly',
              'Given selected crust, When size changed, Then pricing recalculates'
            ]
          },
          sourceFindingIds: ['F-0001']
        },
        {
          capabilityId: 'CAP-0002',
          title: 'CAP-0002: Real-Time Order Lifecycle Tracker',
          category: 'feature',
          priority: 'P0',
          humanSummary: 'Live GPS delivery tracking displaying driver location and estimated arrival time.',
          agentSpec: {
            componentPath: 'app/src/main/java/com/dominos/ui/DeliveryTracker.kt',
            stateModel: 'DeliveryStatusState',
            testCriteria: [
              'Given driver assigned, When location updates, Then map marker moves',
              'Given order completed, When delivered, Then receipt screen displays'
            ]
          },
          sourceFindingIds: ['F-0002']
        }
      ]
    });

    const mock = {
      name: 'mock',
      supportedModels: ['mock-model'],
      async initialize() {},
      async validateConfig() { return true; },
      async estimateCost() { return { promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0, currency: 'USD' }; },
      async close() {},
      async generate(req: any) {
        if (req.prompt.includes('domain and capability induction')) {
          return { content: mockCapabilitiesJson, model: 'mock-model', provider: 'mock', metadata: {} };
        }
        if (req.prompt.includes('recommendation')) {
          return { content: JSON.stringify({ recommendation: 'keep' }), model: 'mock-model', provider: 'mock', metadata: {} };
        }
        return { content: 'Deep architecture narrative and specifications', model: 'mock-model', provider: 'mock', metadata: {} };
      }
    };

    aiService.setProvider(mock as any, {
      providerId: 'nvidia-nim',
      providerName: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      defaultModel: 'mock-model',
      supportedModels: ['mock-model'],
      protocol: 'openai-compatible'
    });

    const enriched = await aiService.enrichBlueprint(
      mockApkBlueprint,
      { frontend: 'Android', backend: 'Kotlin', database: 'Room' },
      { enableAI: true }
    );

    // 1. Verify Domain Induction
    expect(enriched.aiEnrichment?.domain).toBe('Food & Beverage QSR');
    expect(enriched.project.domain).toBe('Food & Beverage QSR');

    // 2. Verify Clustered Capabilities
    expect(enriched.features.length).toBe(2);
    const feat1 = enriched.features[0];
    const feat2 = enriched.features[1];

    expect(feat1.title).toContain('Pizza Customization Matrix');
    expect(feat1.epistemicStatus).toBe('proposed');
    expect(feat1.sourceFindingIds).toEqual(['F-0001']);
    expect(feat1.humanOverview).toContain('Allows customers to configure pizza crust');
    expect(feat1.agentSpec?.componentPath).toBe('app/src/main/java/com/dominos/ui/PizzaBuilder.kt');
    expect(feat1.agentSpec?.stateModel).toBe('PizzaCustomizationState');
    expect(feat1.agentSpec?.testCriteria?.length).toBe(2);

    expect(feat2.title).toContain('Real-Time Order Lifecycle Tracker');
    expect(feat2.epistemicStatus).toBe('proposed');
    expect(feat2.sourceFindingIds).toEqual(['F-0002']);
    expect(feat2.humanOverview).toContain('Live GPS delivery tracking');
    expect(feat2.agentSpec?.componentPath).toBe('app/src/main/java/com/dominos/ui/DeliveryTracker.kt');

    // 3. Verify Boilerplate Exclusion
    for (const feat of enriched.features) {
      expect(feat.title).not.toContain('Braze');
      expect(feat.title).not.toContain('ACCESS_ADSERVICES');
      expect(feat.title).not.toContain('classes2.dex');
    }

    // 4. Verify Requirements Alignment
    expect(enriched.requirements.length).toBe(2);
    expect(enriched.requirements[0].epistemicStatus).toBe('proposed');
    expect(enriched.requirements[0].sourceFindingIds).toEqual(['F-0001']);
    expect(enriched.requirements[1].sourceFindingIds).toEqual(['F-0002']);
  });
});
