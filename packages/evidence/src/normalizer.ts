import * as crypto from 'node:crypto';
import {
  Finding,
  FindingSchema,
  EvidenceRecord,
  EvidenceRecordSchema
} from '@reforge/contracts';

export interface NormalizationResult {
  evidenceRecords: EvidenceRecord[];
  findings: Finding[];
  summary: {
    totalFindings: number;
    observedCount: number;
    inferredCount: number;
    proposedCount: number;
    unknownCount: number;
    ipcChannels: string[];
    contextBridgeApis: string[];
    entrypoints: string[];
  };
  warnings: string[];
}

export function normalizeReaEvidence(
  rawBundle: any,
  sourceArtifactId: string
): NormalizationResult {
  const evidenceRecords: EvidenceRecord[] = [];
  const findings: Finding[] = [];
  const warnings: string[] = [];

  let evidenceSeq = 1;
  let findingSeq = 1;

  const nextEvidenceId = () => `EV-${String(evidenceSeq++).padStart(4, '0')}`;
  const nextFindingId = () => `F-${String(findingSeq++).padStart(4, '0')}`;

  const records = rawBundle?.records || [];
  if (records.length === 0) {
    warnings.push('Raw evidence bundle contains no inspection records.');
  }

  const ipcChannelsSet = new Set<string>();
  const contextBridgeSet = new Set<string>();
  const entrypointsSet = new Set<string>();

  for (const record of records) {
    const graph = record?.normalized_result?.graph;
    if (!graph || !Array.isArray(graph.nodes)) {
      continue;
    }

    // Process nodes
    for (const node of graph.nodes) {
      const kind = node?.kind;
      const obs = node?.observations?.[0];
      if (!obs) continue;

      const location = obs?.evidence?.location?.value || {};
      const filePath = location.source || location.path || 'unknown';
      const startLine = location.start?.line;
      const endLine = location.end?.line;
      const sha256 =
        obs?.evidence?.artifact?.sha256 ||
        crypto.createHash('sha256').update(JSON.stringify(obs)).digest('hex');

      // 1. IPC Channels
      if (kind === 'ipc-channel') {
        const channelName = obs.properties?.channel || obs.label || 'unknown:channel';
        ipcChannelsSet.add(channelName);

        const evId = nextEvidenceId();
        const evRecord = EvidenceRecordSchema.parse({
          evidenceId: evId,
          sourceArtifactId,
          sourceLocator: {
            filePath,
            symbol: channelName,
            startOffset: startLine,
            endOffset: endLine
          },
          observationType: 'ipc_channel',
          tool: 'REA',
          toolVersion: '6.9.0',
          digest: sha256,
          dataSnippet: JSON.stringify(obs.properties || {}, null, 2),
          limitations: obs.limitations || []
        });
        evidenceRecords.push(evRecord);

        const finding = FindingSchema.parse({
          findingId: nextFindingId(),
          category: 'api',
          title: `IPC Channel: ${channelName}`,
          statement: `Electron IPC channel "${channelName}" observed in ${filePath} (mode: ${obs.properties?.mode || 'handle'}, side: ${obs.properties?.side || 'main'}).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
          evidenceIds: [evId],
          limitations: obs.limitations || []
        });
        findings.push(finding);
      }

      // 2. Context Bridge APIs
      else if (kind === 'context-bridge-api') {
        const apiKey = obs.properties?.api_key || obs.label || 'api';
        contextBridgeSet.add(apiKey);
        const members: string[] = Array.isArray(obs.properties?.members) ? obs.properties.members : [];

        const evId = nextEvidenceId();
        const evRecord = EvidenceRecordSchema.parse({
          evidenceId: evId,
          sourceArtifactId,
          sourceLocator: {
            filePath,
            symbol: apiKey,
            startOffset: startLine,
            endOffset: endLine
          },
          observationType: 'ast_export',
          tool: 'REA',
          toolVersion: '6.9.0',
          digest: sha256,
          dataSnippet: JSON.stringify(obs.properties || {}, null, 2),
          limitations: obs.limitations || []
        });
        evidenceRecords.push(evRecord);

        const finding = FindingSchema.parse({
          findingId: nextFindingId(),
          category: 'api',
          title: `ContextBridge API: ${apiKey}`,
          statement: `ContextBridge exposed API "${apiKey}" in ${filePath} exposing member functions: ${members.join(', ') || 'none'}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed contextBridge.exposeInMainWorld in preload script',
          evidenceIds: [evId],
          limitations: obs.limitations || []
        });
        findings.push(finding);
      }

      // 3. Package Manifest
      else if (kind === 'package') {
        const pkgName = obs.properties?.name || obs.label || 'unknown-package';
        const evId = nextEvidenceId();
        const evRecord = EvidenceRecordSchema.parse({
          evidenceId: evId,
          sourceArtifactId,
          sourceLocator: {
            filePath,
            symbol: pkgName,
            startOffset: startLine,
            endOffset: endLine
          },
          observationType: 'config_manifest',
          tool: 'REA',
          toolVersion: '6.9.0',
          digest: sha256,
          dataSnippet: JSON.stringify(obs.properties || {}, null, 2),
          limitations: obs.limitations || []
        });
        evidenceRecords.push(evRecord);

        const finding = FindingSchema.parse({
          findingId: nextFindingId(),
          category: 'feature',
          title: `Package Manifest: ${pkgName}`,
          statement: `Application package declaration: name="${pkgName}", version="${obs.properties?.version || '0.0.0'}", main="${obs.properties?.main || 'unknown'}".`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared package.json manifest bytes',
          evidenceIds: [evId],
          limitations: obs.limitations || []
        });
        findings.push(finding);
      }

      // 4. Component / Entrypoints
      else if (kind === 'electron-main' || kind === 'electron-preload' || kind === 'electron-renderer') {
        const targetPath = obs.properties?.resolved_path || obs.label || filePath;
        entrypointsSet.add(targetPath);

        const evId = nextEvidenceId();
        const evRecord = EvidenceRecordSchema.parse({
          evidenceId: evId,
          sourceArtifactId,
          sourceLocator: {
            filePath,
            symbol: targetPath,
            startOffset: startLine,
            endOffset: endLine
          },
          observationType: 'ast_export',
          tool: 'REA',
          toolVersion: '6.9.0',
          digest: sha256,
          dataSnippet: JSON.stringify(obs.properties || {}, null, 2),
          limitations: obs.limitations || []
        });
        evidenceRecords.push(evRecord);

        const isObserved = obs.evidence?.state === 'observed';
        const finding = FindingSchema.parse({
          findingId: nextFindingId(),
          category: 'feature',
          title: `Entrypoint: ${kind} (${targetPath})`,
          statement: `Identified ${kind} process entrypoint mapped to "${targetPath}".`,
          epistemicStatus: isObserved ? 'observed' : 'inferred',
          confidence: isObserved ? 1.0 : 0.85,
          confidenceBasis: isObserved
            ? 'Observed direct component declaration'
            : 'Inferred entrypoint from package manifest and static imports',
          evidenceIds: [evId],
          limitations: obs.limitations || []
        });
        findings.push(finding);
      }
    }
  }

  // Systematic Epistemic Boundary: Add unknown finding recording static limits
  const unknownFinding = FindingSchema.parse({
    findingId: nextFindingId(),
    category: 'security',
    title: 'Runtime Reachability & Dynamic Behaviors',
    statement: 'Static analysis proves syntax declarations and IPC registrations but cannot verify dynamic runtime execution, runtime config flags, or private server endpoints.',
    epistemicStatus: 'unknown',
    confidence: 0.0,
    confidenceBasis: 'Epistemic boundary of static AST reconstruction without dynamic sandbox execution',
    evidenceIds: [],
    limitations: [
      'Untrusted binaries are never executed dynamically on the host.',
      'Dynamic reachability requires future verified microVM sandboxing.'
    ]
  });
  findings.push(unknownFinding);

  const observedCount = findings.filter((f) => f.epistemicStatus === 'observed').length;
  const inferredCount = findings.filter((f) => f.epistemicStatus === 'inferred').length;
  const proposedCount = findings.filter((f) => f.epistemicStatus === 'proposed').length;
  const unknownCount = findings.filter((f) => f.epistemicStatus === 'unknown').length;

  return {
    evidenceRecords,
    findings,
    summary: {
      totalFindings: findings.length,
      observedCount,
      inferredCount,
      proposedCount,
      unknownCount,
      ipcChannels: Array.from(ipcChannelsSet),
      contextBridgeApis: Array.from(contextBridgeSet),
      entrypoints: Array.from(entrypointsSet)
    },
    warnings
  };
}
