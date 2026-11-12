import { describe, it, expect, beforeEach } from 'vitest';
import { AIService } from './ai.service.js';
import { Blueprint } from '@reforge/contracts';
import { MockAIProvider } from '@reforge/ai-provider';

describe('Subphase 12.6: Staged AI Document Generation Pipeline', () => {
  let aiService: AIService;
  let mockProvider: MockAIProvider;

  const sampleBlueprint: Blueprint = {
    schemaVersion: '1.0.0',
    blueprintId: 'BP-AUDIO-001',
    project: {
      id: 'proj-001',
      name: 'Altered RealTime Pro',
      description: 'Real-time AI voice conversion desktop suite',
      domain: 'desktop_utility',
      targetStack: {
        frontend: 'React + Electron',
        backend: 'Node.js IPC',
        database: 'SQLite',
        language: 'TypeScript'
      }
    },
    findings: [
      {
        findingId: 'F-IPC-01',
        category: 'api',
        title: 'IPC Channel: startAvl',
        statement: 'Dispatched over electron preload contextBridge: window.electron.startAvl',
        epistemicStatus: 'observed',
        evidenceIds: ['EV-01']
      },
      {
        findingId: 'F-CPP-01',
        category: 'architecture',
        title: 'Demangled Class: AlteredRTMorphClient',
        statement: 'C++ demangled symbol hierarchy: AlteredRTMorphClient::InitAudioEngine, ProcessFrame, SetPitch',
        epistemicStatus: 'observed',
        evidenceIds: ['EV-02']
      }
    ],
    evidence: [
      {
        evidenceId: 'EV-01',
        observationType: 'ipc_channel',
        digest: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
        sourceLocator: { filePath: 'build/electron/preload.js' }
      }
    ],
    features: [],
    requirements: [],
    architecture: [
      {
        componentId: 'ARCH-0001',
        name: 'Electron Desktop & React UI Presentation Tier',
        type: 'frontend',
        responsibility: 'Desktop window lifecycle, React user interface, Redux state management',
        technology: 'React + Electron',
        interfaces: [{ name: 'IPC Bridge', protocol: 'ipcRenderer' }],
        dependsOn: [],
        epistemicStatus: 'observed',
        sourceFindingIds: ['F-IPC-01']
      }
    ],
    databaseDesign: [],
    apiContracts: [
      {
        contractId: 'API-0001',
        method: 'POST',
        path: '/api/v1/ipc/startAvl',
        summary: 'Electron IPC channel: startAvl',
        request: { params: [], query: [], body: { schema: 'Record<string, unknown>' } },
        responses: [{ status: 200, schema: 'Record<string, unknown>', description: 'Stream status' }],
        authentication: 'none',
        authorization: [],
        epistemicStatus: 'observed',
        sourceFindingIds: ['F-IPC-01']
      }
    ],
    tasks: [],
    phases: [],
    decisions: []
  };

  beforeEach(async () => {
    aiService = new AIService();
    mockProvider = new MockAIProvider();
    await mockProvider.initialize({ provider: 'mock', model: 'mock-model' });

    aiService.setProvider(mockProvider, {
      providerId: 'mock-provider',
      providerName: 'Mock AI Engine',
      baseUrl: 'http://localhost',
      defaultModel: 'mock-model',
      supportedModels: ['mock-model'],
      protocol: 'openai-compatible'
    });
  });

  it('generates all 5 staged documents sequentially with grounded content', async () => {
    // Override generate method to return specialized document content
    mockProvider.generate = async (req: any) => {
      const docPath = req.metadata?.docPath || '';
      let content = 'Generic document content';
      if (docPath === '02-REQUIREMENTS/PRD.md') {
        content = '# Product Requirements Document (PRD)\n\n## 1. Executive Summary\nAltered RealTime Pro is an enterprise AI voice morphing suite.';
      } else if (docPath === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md') {
        content = '# System Architecture Specification\n\n```mermaid\nsequenceDiagram\nRenderer->>Preload: startAvl\n```';
      } else if (docPath === '04-ARCHITECTURE/API-CONTRACTS.md') {
        content = '# API & IPC Contracts Specification\n\n## 1. IPC Channel startAvl\nPOST /api/v1/ipc/startAvl';
      } else if (docPath === '08-TESTING/TEST-PLAN.md') {
        content = '# Quality Engineering & Test Plan\n\n## 1. Latency Benchmarks\nAudio buffer latency must remain < 20ms.';
      } else if (docPath === '00-START-HERE/FIRST-PROMPT.md') {
        content = '# Autonomous Coding Agent Prompt\n\n## 1. Mission Briefing\nImplement Altered RealTime Pro Phase 1.';
      }
      return {
        content,
        usage: { promptTokens: 100, completionTokens: 100, totalTokens: 200 },
        model: 'mock-model',
        provider: 'mock',
        finishReason: 'stop'
      };
    };

    const stagedDocs = await aiService.generateStagedDocumentation(sampleBlueprint, { enableAI: true });

    expect(stagedDocs.length).toBe(5);
    expect(stagedDocs.map(d => d.path)).toEqual([
      '02-REQUIREMENTS/PRD.md',
      '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md',
      '04-ARCHITECTURE/API-CONTRACTS.md',
      '08-TESTING/TEST-PLAN.md',
      '00-START-HERE/FIRST-PROMPT.md'
    ]);

    const prd = stagedDocs.find(d => d.path === '02-REQUIREMENTS/PRD.md');
    expect(prd?.content).toContain('Altered RealTime Pro is an enterprise AI voice morphing suite');
    expect(prd?.generatedByAI).toBe(true);

    const arch = stagedDocs.find(d => d.path === '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md');
    expect(arch?.content).toContain('sequenceDiagram');
  });

  it('gracefully degrades and skips documents when AI is disabled or encounters timeout', async () => {
    const disabledResults = await aiService.generateStagedDocumentation(sampleBlueprint, { enableAI: false });
    expect(disabledResults.length).toBe(0);

    // Mock timeout on second document
    let callCount = 0;
    mockProvider.generate = async () => {
      callCount++;
      if (callCount === 2) {
        throw new Error('Timeout generating document');
      }
      return {
        content: 'Valid document content',
        usage: { promptTokens: 50, completionTokens: 50, totalTokens: 100 },
        model: 'mock-model',
        provider: 'mock',
        finishReason: 'stop'
      };
    };

    const resilientResults = await aiService.generateStagedDocumentation(sampleBlueprint, {
      enableAI: true,
      timeoutPerDocMs: 100
    });

    // 4 should succeed, 1 failed document gracefully skipped
    expect(resilientResults.length).toBe(4);
    expect(resilientResults.some(d => d.path === '02-REQUIREMENTS/PRD.md')).toBe(true);
  });

  it('parameterizes domain SLA guidance in prompts based on blueprint.project.domain', async () => {
    const capturedPrompts: Record<string, string> = {};
    mockProvider.generate = async (req: any) => {
      capturedPrompts[req.metadata?.docPath] = req.prompt;
      return {
        content: 'Generated content',
        usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
        model: 'mock-model',
        provider: 'mock',
        finishReason: 'stop'
      };
    };

    const webBlueprint: Blueprint = {
      ...sampleBlueprint,
      project: { id: 'proj-web', name: 'CloudPortal', description: 'SaaS', domain: 'web_saas' }
    };
    await aiService.generateStagedDocumentation(webBlueprint, { enableAI: true });
    expect(capturedPrompts['02-REQUIREMENTS/PRD.md']).toContain('API response p95 < 120ms');
    expect(capturedPrompts['02-REQUIREMENTS/PRD.md']).not.toContain('WASAPI');

    const audioBlueprint: Blueprint = {
      ...sampleBlueprint,
      project: { id: 'proj-aud', name: 'VoiceDSP', description: 'Audio', domain: 'audio_dsp' }
    };
    await aiService.generateStagedDocumentation(audioBlueprint, { enableAI: true });
    expect(capturedPrompts['02-REQUIREMENTS/PRD.md']).toContain('< 20ms audio buffer processing');
    expect(capturedPrompts['02-REQUIREMENTS/PRD.md']).toContain('WASAPI');
    expect(capturedPrompts['04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md']).toContain('Hardware Audio & Machine Learning Subsystems');
  });
});
