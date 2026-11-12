import { describe, it, expect } from 'vitest';
import { BlueprintContextPackager } from './blueprint-context-packager.js';
import { Blueprint } from '@reforge/contracts';

describe('Subphase 12.6.1: BlueprintContextPackager', () => {
  const packager = new BlueprintContextPackager();

  const mockBlueprint: Blueprint = {
    schemaVersion: '1.0.0',
    blueprintId: 'BP-1234',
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
        findingId: 'F-IPC-02',
        category: 'api',
        title: 'IPC Channel: stopAvl',
        statement: 'Dispatched over electron preload contextBridge: window.electron.stopAvl',
        epistemicStatus: 'observed',
        evidenceIds: ['EV-02']
      },
      {
        findingId: 'F-CPP-01',
        category: 'architecture',
        title: 'Demangled Class: AlteredRTMorphClient',
        statement: 'C++ demangled symbol hierarchy: AlteredRTMorphClient::InitAudioEngine, ProcessFrame, SetPitch',
        epistemicStatus: 'observed',
        evidenceIds: ['EV-03']
      },
      {
        findingId: 'F-LIB-01',
        category: 'architecture',
        title: 'Library Binding: ONNX Runtime (onnxruntime.dll)',
        statement: 'Imported library categorized as audio / ml inference engine',
        epistemicStatus: 'inferred',
        evidenceIds: ['EV-04']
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
    features: [
      {
        featureId: 'FEAT-0001',
        title: 'IPC Channel: startAvl',
        description: 'Start audio voice conversion stream',
        category: 'api',
        priority: 'P0',
        epistemicStatus: 'observed',
        sourceFindingIds: ['F-IPC-01'],
        acceptanceCriteria: ['Stream starts with sub-20ms latency']
      }
    ],
    requirements: [
      {
        requirementId: 'REQ-0001',
        title: 'Support Real-Time Voice Morphing',
        statement: 'System must stream audio frames through ONNX neural voice model',
        priority: 'P0',
        epistemicStatus: 'observed',
        sourceFindingIds: ['F-CPP-01'],
        acceptanceCriteria: ['Passes frame buffer without underrun']
      }
    ],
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
      },
      {
        componentId: 'ARCH-0002',
        name: 'AlteredRTMorphClient Domain Model',
        type: 'service',
        responsibility: 'Neural DSP audio processing, pitch conversion, and ONNX runtime coordinator',
        technology: 'C++ / Demangled Native Implementation',
        interfaces: [{ name: 'Audio Buffer Stream', protocol: 'WASAPI Ring Buffer' }],
        dependsOn: [],
        epistemicStatus: 'observed',
        sourceFindingIds: ['F-CPP-01']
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

  it('compiles high-density empirical context summary with IPC channels and demangled classes', () => {
    const context = packager.packageContext(mockBlueprint);

    expect(context).toContain('**Project:** Altered RealTime Pro');
    expect(context).toContain('**Classified Domain:** desktop_utility');
    expect(context).toContain('**Target Stack:** React + Electron');
    expect(context).toContain('IPC Channel: startAvl');
    expect(context).toContain('AlteredRTMorphClient');
    expect(context).toContain('ONNX Runtime');
    expect(context).toContain('/api/v1/ipc/startAvl');
    // Bounded token budget check (approx 4 chars per token)
    expect(context.length).toBeLessThan(32000);
  });

  it('bounds long finding lists to prevent token exhaustion', () => {
    const bloatedBlueprint = {
      ...mockBlueprint,
      findings: Array.from({ length: 200 }, (_, i) => ({
        findingId: `F-BLOAT-${i}`,
        category: 'api' as const,
        title: `Granular Symbol ${i}`,
        statement: `Demangled symbol sub-routine detail ${i}`,
        epistemicStatus: 'observed' as const,
        evidenceIds: []
      }))
    };

    const context = packager.packageContext(bloatedBlueprint);
    expect(context).toContain('Granular Symbol');
    // Ensure bounded size
    expect(context.length).toBeLessThan(35000);
  });

  it('resolves dynamic fallback targetStack based on domain when omitted', () => {
    const webBlueprint: Blueprint = {
      ...mockBlueprint,
      project: { id: 'p-web', name: 'WebApp', description: 'SaaS', domain: 'web_saas' }
    };
    expect(packager.packageContext(webBlueprint)).toContain('**Target Stack:** React + Vite / NestJS / Modular Node.js / PostgreSQL');

    const cliBlueprint: Blueprint = {
      ...mockBlueprint,
      project: { id: 'p-cli', name: 'CliApp', description: 'CLI', domain: 'cli_tool' }
    };
    expect(packager.packageContext(cliBlueprint)).toContain('**Target Stack:** CLI (Commander / Typer) / Go / Python / Node.js Engine / Local File / Embedded KV');

    const mobileBlueprint: Blueprint = {
      ...mockBlueprint,
      project: { id: 'p-mob', name: 'MobApp', description: 'Mobile', domain: 'mobile_app' }
    };
    expect(packager.packageContext(mobileBlueprint)).toContain('**Target Stack:** React Native / Flutter / Node.js REST / GraphQL / SQLite / Realm');
  });
});
