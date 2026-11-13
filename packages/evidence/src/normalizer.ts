import * as crypto from 'node:crypto';
import {
  Finding,
  FindingSchema,
  EvidenceRecord,
  EvidenceRecordSchema,
  FindingCategory,
  EpistemicStatus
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

interface MakeEvidenceOptions {
  filePath?: string;
  symbol?: string;
  startOffset?: number;
  endOffset?: number;
  observationType?:
    | 'ast_export'
    | 'string_literal'
    | 'ipc_channel'
    | 'network_call'
    | 'config_manifest'
    | 'android_permission'
    | 'android_activity'
    | 'android_service'
    | 'android_receiver'
    | 'android_provider'
    | string;
  tool?: string;
  toolVersion?: string;
  digest?: string;
  dataSnippet?: string;
  limitations?: string[];
}

interface MakeFindingOptions {
  category: FindingCategory;
  title: string;
  statement: string;
  epistemicStatus?: EpistemicStatus;
  confidence?: number;
  confidenceBasis: string;
  evidenceIds?: string[];
  limitations?: string[];
}

/**
 * Normalizes raw REA evidence output bundles into canonical Zod EvidenceRecord and Finding models.
 * Supports legacy Electron/JS and multi-format application intake (Android APK, Java JAR, Windows PE,
 * Linux Debian, macOS DMG/.app) with strict epistemic provenance.
 */
export function normalizeReaEvidence(
  rawBundle: any,
  sourceArtifactId: string,
  _detectedFormat?: string,
  idNamespace = 'primary'
): NormalizationResult {
  const evidenceRecords: EvidenceRecord[] = [];
  const findings: Finding[] = [];
  const warnings: string[] = [];

  let evidenceSeq = 1;
  let findingSeq = 1;

  // Derive a deterministic numeric namespace per artifact + pass so IDs never collide across artifacts or passes
  const nsHash = crypto.createHash('sha256').update(`${sourceArtifactId}:${idNamespace}`).digest('hex');
  const nsPrefix = BigInt('0x' + nsHash.slice(0, 10)).toString(10);
  const nextEv = () => `EV-${nsPrefix}${String(evidenceSeq++).padStart(4, '0')}`;
  const nextFi = () => `F-${nsPrefix}${String(findingSeq++).padStart(4, '0')}`;

  function mkEv(opts: MakeEvidenceOptions): EvidenceRecord {
    const evId = nextEv();
    const rawSnippet = opts.dataSnippet || '{}';
    const dataSnippet = rawSnippet.length > 50000 ? rawSnippet.slice(0, 49990) + '...[truncated]' : rawSnippet;
    const digest = opts.digest && /^[a-f0-9]{64}$/.test(opts.digest)
      ? opts.digest
      : crypto.createHash('sha256').update(dataSnippet).digest('hex');

    const ev = EvidenceRecordSchema.parse({
      evidenceId: evId,
      sourceArtifactId,
      sourceLocator: {
        filePath: opts.filePath || 'unknown',
        symbol: opts.symbol,
        startOffset: typeof opts.startOffset === 'number' && opts.startOffset >= 0 ? opts.startOffset : undefined,
        endOffset: typeof opts.endOffset === 'number' && opts.endOffset >= 0 ? opts.endOffset : undefined
      },
      observationType: opts.observationType || 'ast_export',
      tool: opts.tool || 'REA',
      toolVersion: opts.toolVersion || '6.9.0',
      digest,
      dataSnippet,
      limitations: opts.limitations || []
    });

    evidenceRecords.push(ev);
    return ev;
  }

  function mkFi(opts: MakeFindingOptions): Finding {
    const fiId = nextFi();
    const epistemicStatus = opts.epistemicStatus || 'observed';
    const confidence = typeof opts.confidence === 'number'
      ? opts.confidence
      : (epistemicStatus === 'observed' ? 1.0 : (epistemicStatus === 'unknown' ? 0.0 : 0.85));

    const fi = FindingSchema.parse({
      findingId: fiId,
      category: opts.category,
      title: opts.title.slice(0, 200),
      statement: opts.statement,
      epistemicStatus,
      confidence,
      confidenceBasis: opts.confidenceBasis,
      evidenceIds: opts.evidenceIds || [],
      limitations: opts.limitations || []
    });

    findings.push(fi);
    return fi;
  }

  const records = rawBundle?.records || [];
  if (records.length === 0) {
    warnings.push('Raw evidence bundle contains no inspection records.');
  }

  const ipcChannelsSet = new Set<string>();
  const contextBridgeSet = new Set<string>();
  const entrypointsSet = new Set<string>();

  for (const record of records) {
    if (Array.isArray(record?.limitations)) {
      warnings.push(...record.limitations);
    }

    // Ingest native REA JADX findings when permissions or components are present
    const normalizedResult = record?.normalized_result;
    const hasJadxPermissions = Array.isArray(normalizedResult?.permissions) && normalizedResult.permissions.length > 0;
    const hasJadxComponents = Array.isArray(normalizedResult?.components?.items) && normalizedResult.components.items.length > 0;

    if (hasJadxPermissions || hasJadxComponents) {
      if (hasJadxPermissions) {
        for (const perm of normalizedResult.permissions) {
          const permStr = String(perm || '').trim();
          if (!permStr) continue;

          const ev = mkEv({
            filePath: 'AndroidManifest.xml',
            symbol: permStr,
            observationType: 'android_permission',
            dataSnippet: JSON.stringify({ permission: permStr }, null, 2),
            tool: 'REA',
            toolVersion: '6.9.0'
          });

          mkFi({
            category: 'security',
            title: `Permission: ${permStr}`,
            statement: `Android application declares permission "${permStr}".`,
            epistemicStatus: 'observed',
            confidence: 1.0,
            confidenceBasis: 'Observed declared permission in AndroidManifest.xml via REA JADX analysis',
            evidenceIds: [ev.evidenceId]
          });
        }
      }

      if (hasJadxComponents) {
        for (const comp of normalizedResult.components.items) {
          const declaredName = comp?.declared_name || comp?.name || 'unknown-component';
          const kind = (comp?.kind || 'component').toLowerCase();
          const exported = comp?.exported;
          const actions: string[] = Array.isArray(comp?.actions) ? comp.actions : [];
          const location = comp?.location || {};
          const startLine = typeof location.line === 'number' && location.line >= 0 ? location.line : undefined;
          const offset = typeof location.offset === 'number' && location.offset >= 0 ? location.offset : undefined;

          if (actions.includes('android.intent.action.MAIN')) {
            entrypointsSet.add(declaredName);
          }

          const ev = mkEv({
            filePath: 'AndroidManifest.xml',
            symbol: declaredName,
            startOffset: startLine ?? offset,
            observationType: `android_${kind}`,
            dataSnippet: JSON.stringify(comp, null, 2),
            tool: 'REA',
            toolVersion: '6.9.0'
          });

          const category: FindingCategory = kind === 'activity' ? 'screen' : 'feature';
          const exportStr = exported !== undefined && exported !== null ? ` (exported: ${exported})` : '';

          mkFi({
            category,
            title: `Android ${kind}: ${declaredName}`,
            statement: `Android ${kind} "${declaredName}" declared${exportStr}.`,
            epistemicStatus: 'observed',
            confidence: 1.0,
            confidenceBasis: `Observed declared ${kind} in AndroidManifest.xml via REA JADX analysis`,
            evidenceIds: [ev.evidenceId]
          });

          for (const action of actions) {
            const actionStr = String(action || '').trim();
            if (!actionStr) continue;

            mkFi({
              category: 'api',
              title: `Intent Action: ${actionStr}`,
              statement: `Intent action filter "${actionStr}" registered for Android component "${declaredName}".`,
              epistemicStatus: 'observed',
              confidence: 1.0,
              confidenceBasis: `Observed intent-filter action in AndroidManifest.xml for ${declaredName}`,
              evidenceIds: [ev.evidenceId]
            });
          }
        }
      }
    }

    if (record?.rizin_result) {
      const rz = record.rizin_result;
      const dataSnippet = JSON.stringify({
        arch: rz.arch,
        bits: rz.bits,
        compiler: rz.compiler,
        isAslrEnabled: rz.isAslrEnabled,
        isDepEnabled: rz.isDepEnabled
      }, null, 2);
      const ev = mkEv({
        filePath: record.source_artifact?.path || 'binary_header',
        symbol: `${rz.arch}_${rz.bits}`,
        observationType: 'config_manifest',
        digest: crypto.createHash('sha256').update(dataSnippet).digest('hex'),
        dataSnippet
      });

      mkFi({
        category: 'feature',
        title: `Architecture: ${rz.arch}_${rz.bits} (${rz.compiler})`,
        statement: `Target binary compiled with ${rz.compiler} for ${rz.arch} ${rz.bits}-bit architecture with ASLR=${rz.isAslrEnabled}, DEP=${rz.isDepEnabled}.`,
        epistemicStatus: 'inferred',
        confidence: 0.95,
        confidenceBasis: 'Inferred architecture and security mitigations from binary header inspection via rz-bin',
        evidenceIds: [ev.evidenceId]
      });
    }

    const graph = record?.normalized_result?.graph;
    if (!graph || !Array.isArray(graph.nodes)) {
      continue;
    }

    for (const node of graph.nodes) {
      const kind = node?.kind;
      const obs = node?.observations?.[0];
      if (!obs) continue;

      const location = obs?.evidence?.location?.value || {};
      const filePath = location.source || location.path || 'unknown';
      const startLine = typeof location.start?.line === 'number' && location.start.line >= 0 ? location.start.line : undefined;
      const endLine = typeof location.end?.line === 'number' && location.end.line >= 0 ? location.end.line : undefined;
      const sha256 =
        obs?.evidence?.artifact?.sha256 ||
        crypto.createHash('sha256').update(JSON.stringify(obs)).digest('hex');
      const limitations: string[] = Array.isArray(obs?.limitations) ? obs.limitations : [];
      const dataSnippet = JSON.stringify(obs.properties || {}, null, 2);

      // ==========================================
      // 1. JavaScript / Electron Formats
      // ==========================================
      if (kind === 'ipc-channel') {
        const channelName = obs.properties?.channel || obs.label || 'unknown:channel';
        ipcChannelsSet.add(channelName);

        const ev = mkEv({
          filePath,
          symbol: channelName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ipc_channel',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `IPC Channel: ${channelName}`,
          statement: `Electron IPC channel "${channelName}" observed in ${filePath} (mode: ${obs.properties?.mode || 'handle'}, side: ${obs.properties?.side || 'main'}).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed IPC channel registration via REA AST analysis',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'context-bridge-api') {
        const apiKey = obs.properties?.api_key || obs.label || 'api';
        contextBridgeSet.add(apiKey);
        const members: string[] = Array.isArray(obs.properties?.members) ? obs.properties.members : [];

        const ev = mkEv({
          filePath,
          symbol: apiKey,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `ContextBridge API: ${apiKey}`,
          statement: `ContextBridge exposed API "${apiKey}" in ${filePath} exposing member functions: ${members.join(', ') || 'none'}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed contextBridge.exposeInMainWorld in preload script',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'package') {
        const pkgName = obs.properties?.name || obs.label || 'unknown-package';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'package.json',
          symbol: pkgName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Package Manifest: ${pkgName}`,
          statement: `Application package declaration: name="${pkgName}", version="${obs.properties?.version || '0.0.0'}", main="${obs.properties?.main || 'unknown'}".`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared package.json manifest bytes',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'electron-main' || kind === 'electron-preload' || kind === 'electron-renderer') {
        const targetPath = obs.properties?.resolved_path || obs.label || filePath;
        entrypointsSet.add(targetPath);
        const isObserved = obs.evidence?.state === 'observed';

        const ev = mkEv({
          filePath,
          symbol: targetPath,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Entrypoint: ${kind} (${targetPath})`,
          statement: `Identified ${kind} process entrypoint mapped to "${targetPath}".`,
          epistemicStatus: isObserved ? 'observed' : 'inferred',
          confidence: isObserved ? 1.0 : 0.85,
          confidenceBasis: isObserved
            ? 'Observed direct component declaration'
            : 'Inferred entrypoint from package manifest and static imports',
          evidenceIds: isObserved ? [ev.evidenceId] : [],
          limitations
        });
      }

      else if (kind === 'api_endpoint' || kind === 'api-endpoint' || kind === 'network-call') {
        const endpoint = obs.properties?.endpoint || obs.properties?.url || obs.label || 'unknown:endpoint';
        const method = obs.properties?.method || 'GET';

        const ev = mkEv({
          filePath,
          symbol: endpoint,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'network_call',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `API Endpoint: ${method} ${endpoint}`,
          statement: `API endpoint ${method} "${endpoint}" observed in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed HTTP network call registration via AST analysis',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'module_dependency' || kind === 'module-dependency') {
        const moduleName = obs.properties?.specifier || obs.properties?.module || obs.label || 'unknown-module';
        const ev = mkEv({
          filePath,
          symbol: moduleName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Module Dependency: ${moduleName}`,
          statement: `Module dependency "${moduleName}" declared in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed module dependency in package manifest / import AST',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'security_config' || kind === 'security-config') {
        const secKey = obs.properties?.setting || obs.label || 'security-config';
        const ev = mkEv({
          filePath,
          symbol: secKey,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Security Config: ${secKey}`,
          statement: `Security configuration "${secKey}" observed in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed security setting in application configuration',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 2. Android APK Format
      // ==========================================
      else if (kind === 'android-permission' || kind === 'permission' || kind === 'uses-permission') {
        const permName = obs.properties?.name || obs.label || 'unknown.permission';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: permName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Permission: ${permName}`,
          statement: `Android application declares permission "${permName}"${obs.properties?.protectionLevel ? ` (protection level: ${obs.properties.protectionLevel})` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared permission in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'android-activity' || kind === 'activity') {
        const activityName = obs.properties?.name || obs.label || 'unknown-activity';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: activityName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'screen',
          title: `Activity: ${activityName}`,
          statement: `Android Activity "${activityName}" declared${obs.properties?.exported ? ' (exported)' : ''}${obs.properties?.launchMode ? `, launchMode: ${obs.properties.launchMode}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared Activity in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'android-service' || kind === 'service') {
        const serviceName = obs.properties?.name || obs.label || 'unknown-service';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: serviceName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Service: ${serviceName}`,
          statement: `Android Service "${serviceName}" declared${obs.properties?.exported ? ' (exported)' : ''}${obs.properties?.permission ? `, permission: ${obs.properties.permission}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared Service in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'android-receiver' || kind === 'receiver' || kind === 'broadcast-receiver') {
        const receiverName = obs.properties?.name || obs.label || 'unknown-receiver';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: receiverName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `BroadcastReceiver: ${receiverName}`,
          statement: `Android BroadcastReceiver "${receiverName}" declared${obs.properties?.exported ? ' (exported)' : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared BroadcastReceiver in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'android-intent-action' || kind === 'android-intent-filter' || kind === 'intent-action' || kind === 'intent-filter') {
        const actionName = obs.properties?.action || obs.properties?.name || obs.label || 'unknown-action';
        const component = obs.properties?.component || filePath;
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: actionName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'workflow',
          title: `Intent Action: ${actionName}`,
          statement: `Android Intent action "${actionName}" registered for component "${component}".`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared Intent action in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'android-provider' || kind === 'content-provider') {
        const providerName = obs.properties?.name || obs.label || 'unknown-provider';
        const authorities = obs.properties?.authorities || 'unknown';
        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'AndroidManifest.xml',
          symbol: providerName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `ContentProvider: ${providerName}`,
          statement: `Android ContentProvider "${providerName}" with authorities "${authorities}" declared${obs.properties?.exported ? ' (exported)' : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed declared ContentProvider in AndroidManifest.xml',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'dex-class') {
        const className = obs.properties?.name || obs.label || 'unknown-class';
        const ev = mkEv({
          filePath: obs.properties?.source_file || (filePath !== 'unknown' ? filePath : 'classes.dex'),
          symbol: className,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Class: ${className}`,
          statement: `DEX class "${className}"${obs.properties?.access_flags ? ` (access: ${obs.properties.access_flags})` : ''}${obs.properties?.super_class ? ` extends ${obs.properties.super_class}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 0.95,
          confidenceBasis: 'Observed DEX class structure via REA dex analysis',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 3. Java JAR Format
      // ==========================================
      else if (
        kind === 'java-rest-endpoint' ||
        kind === 'spring-rest-endpoint' ||
        kind === 'jaxrs-endpoint' ||
        kind === 'rest-endpoint'
      ) {
        const method = obs.properties?.http_method || obs.properties?.method || 'GET';
        const routePath = obs.properties?.path || obs.properties?.route || '/unknown';
        const endpointKey = `${method} ${routePath}`;

        const ev = mkEv({
          filePath,
          symbol: endpointKey,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'network_call',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `REST Endpoint: ${method} ${routePath}`,
          statement: `REST endpoint ${method} ${routePath} in ${filePath}${obs.properties?.controller ? ` (controller: ${obs.properties.controller})` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed REST endpoint annotation (@GetMapping, @PostMapping, @Path, etc.)',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'jpa-entity' || kind === 'hibernate-entity') {
        const entityName = obs.properties?.name || obs.label || 'unknown-entity';
        const tableName = obs.properties?.table || entityName;
        const idFields = Array.isArray(obs.properties?.id_fields)
          ? obs.properties.id_fields.join(', ')
          : (obs.properties?.id_field || '');

        const ev = mkEv({
          filePath,
          symbol: entityName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'data_entity',
          title: `JPA Entity: ${entityName}`,
          statement: `JPA entity "${entityName}" mapped to table "${tableName}"${idFields ? ` with ID fields: ${idFields}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed @Entity annotation and @Table mapping',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'spring-bean' || kind === 'spring-service' || kind === 'spring-component') {
        const beanName = obs.properties?.name || obs.label || 'unknown-bean';
        const beanType = obs.properties?.type || 'unknown';

        const ev = mkEv({
          filePath,
          symbol: beanName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Spring Bean: ${beanName}`,
          statement: `Spring bean "${beanName}" of type "${beanType}"${obs.properties?.scope ? ` (scope: ${obs.properties.scope})` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed @Component/@Service/@Repository annotation',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'java-class' || kind === 'java-interface') {
        const className = obs.properties?.name || obs.label || 'unknown-class';
        const modifiers: string[] = Array.isArray(obs.properties?.modifiers) ? obs.properties.modifiers : [];
        const superClass = obs.properties?.super_class;
        const interfaces: string[] = Array.isArray(obs.properties?.interfaces) ? obs.properties.interfaces : [];
        const extendsClause = superClass ? ` extends ${superClass}` : '';
        const implementsClause = interfaces.length > 0 ? ` implements ${interfaces.join(', ')}` : '';
        const modStr = modifiers.length > 0 ? `${modifiers.join(' ')} ` : '';
        const isInterface = kind === 'java-interface' || obs.properties?.is_interface;

        const ev = mkEv({
          filePath,
          symbol: className,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `${isInterface ? 'Interface' : 'Class'}: ${className}`,
          statement: `Java ${modStr}${isInterface ? 'interface' : 'class'} ${className}${extendsClause}${implementsClause}.`,
          epistemicStatus: 'observed',
          confidence: 0.95,
          confidenceBasis: 'Observed class/interface declaration in bytecode',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 4. Windows PE (.exe) Format
      // ==========================================
      else if (kind === 'pe-export') {
        const exportName = obs.properties?.name || obs.label || 'unknown-export';
        const ordinal = obs.properties?.ordinal;

        const ev = mkEv({
          filePath,
          symbol: exportName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `Export: ${exportName}${ordinal !== undefined ? ` (ordinal: ${ordinal})` : ''}`,
          statement: `PE export "${exportName}"${ordinal !== undefined ? ` at ordinal ${ordinal}` : ''} in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed PE export directory entry',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'pe-import') {
        const dllName = obs.properties?.dll || 'unknown.dll';
        const importName = obs.properties?.name || obs.label || 'unknown-import';
        const importKey = `${dllName}:${importName}`;

        const ev = mkEv({
          filePath,
          symbol: importKey,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `Import: ${dllName} -> ${importName}`,
          statement: `PE import "${importName}" from "${dllName}" in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed PE import directory entry',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'pe-section' || kind === 'elf-section') {
        const isElf = kind === 'elf-section';
        const sectionName = obs.properties?.name || obs.label || 'unknown-section';
        const characteristics: string[] = Array.isArray(obs.properties?.characteristics) ? obs.properties.characteristics : [];
        const secType = obs.properties?.type || '';

        const ev = mkEv({
          filePath,
          symbol: sectionName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `${isElf ? 'ELF' : 'PE'} Section: ${sectionName}`,
          statement: isElf
            ? `ELF section "${sectionName}" of type ${secType || 'PROGBITS'}.`
            : `PE section "${sectionName}" with characteristics: ${characteristics.join(', ') || 'none'}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: isElf ? 'Observed ELF section header' : 'Observed PE section header',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'elf-header') {
        const arch = obs.properties?.architecture || 'x86_64';
        const endianness = obs.properties?.endianness || 'little';
        const fileName = obs.properties?.fileName || filePath || 'binary';

        const ev = mkEv({
          filePath,
          symbol: String(fileName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Application Identity: ${fileName}`,
          statement: `Identified Linux ELF executable "${fileName}" (${arch}, ${endianness}-endian).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed ELF header verification',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'elf-dependency') {
        const libName = obs.properties?.name || obs.label || 'unknown-library';

        const ev = mkEv({
          filePath,
          symbol: String(libName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `Shared Library: ${libName}`,
          statement: `ELF binary links dynamic shared library "${libName}".`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed ELF dynamic NEEDED entry via readelf',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'demangled-symbol') {
        const symName = obs.properties?.name || obs.label || 'unknown-symbol';
        const symType = obs.properties?.type || 'function';

        const ev = mkEv({
          filePath,
          symbol: String(symName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Demangled Symbol: ${symName.length > 60 ? symName.slice(0, 57) + '...' : symName}`,
          statement: `Demangled C++ symbol "${symName}" (type ${symType}) observed in dynamic symbol table.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed demangled dynamic symbol via nm',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'pe-metadata' || kind === 'pe-info') {
        const prodName = obs.properties?.productName || obs.properties?.fileDescription || obs.label || 'Windows Application';
        const company = obs.properties?.companyName || 'Unknown Vendor';
        const ver = obs.properties?.productVersion || '1.0.0';
        const desc = obs.properties?.fileDescription || obs.properties?.manifestDescription || '';
        const keywords = Array.isArray(obs.properties?.keywords) ? obs.properties.keywords : [];

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'VS_VERSION_INFO',
          symbol: String(prodName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Application Identity: ${prodName}`,
          statement: `Identified Windows application "${prodName}"${desc ? ` (${desc})` : ''} by ${company} version ${ver}.${keywords.length ? ` Detected capabilities: ${keywords.join(', ')}.` : ''}`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed PE version info and manifest resources',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'dotnet-type' || kind === 'dotnet-method' || kind === 'clr-type') {
        const typeName = obs.properties?.name || obs.label || 'unknown-type';
        const namespace = obs.properties?.namespace;
        const typeKind = obs.properties?.kind || 'class';
        const fullName = namespace ? `${namespace}.${typeName}` : typeName;

        const ev = mkEv({
          filePath,
          symbol: fullName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `.NET ${typeKind}: ${fullName}`,
          statement: `.NET ${typeKind} "${fullName}"${obs.properties?.base_type ? ` extends ${obs.properties.base_type}` : ''}${obs.properties?.interfaces?.length ? ` implements ${obs.properties.interfaces.join(', ')}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 0.95,
          confidenceBasis: 'Observed .NET type metadata in PE',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'demangled_class' || kind === 'demangled-class') {
        const className = obs.properties?.className || obs.properties?.name || obs.label || 'unknown-class';
        const methods: string[] = Array.isArray(obs.properties?.methods) ? obs.properties.methods : [];
        const namespace = obs.properties?.namespace;
        const fullClassName = namespace ? `${namespace}.${className}` : className;

        const ev = mkEv({
          filePath,
          symbol: fullClassName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Demangled Class: ${fullClassName}`,
          statement: `Demangled native C++ class "${fullClassName}" observed with ${methods.length} methods: ${methods.join(', ') || 'none'}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed demangled C++ symbol hierarchy via rz-bin / managed decompiler',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'native_export' || kind === 'native-export') {
        const exportName = obs.properties?.name || obs.label || 'unknown-export';
        const demangled = obs.properties?.demangled;
        const vaddr = obs.properties?.vaddr;
        const displaySymbol = demangled || exportName;

        const ev = mkEv({
          filePath,
          symbol: displaySymbol,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `Native Export: ${displaySymbol}`,
          statement: `Exported function "${exportName}"${demangled ? ` (demangled: "${demangled}")` : ''}${vaddr ? ` at vaddr ${vaddr}` : ''} in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed native export table via rz-bin',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'library_binding' || kind === 'library-binding') {
        const category = obs.properties?.category || 'system';
        const libs: string[] = Array.isArray(obs.properties?.libraries) ? obs.properties.libraries : [];

        const ev = mkEv({
          filePath,
          symbol: `${category}_binding`,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Library Binding: ${category} (${libs.join(', ')})`,
          statement: `Inferred ${category} subsystem integration via imported library bindings: ${libs.join(', ')}.`,
          epistemicStatus: 'inferred',
          confidence: 0.90,
          confidenceBasis: 'Inferred subsystem capabilities from linked native dynamic libraries',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'string_literal' || kind === 'string-literal') {
        const stringVal = String(obs.properties?.value || obs.label || '');
        const isEndpoint = Boolean(
          obs.properties?.isEndpoint ||
          stringVal.startsWith('/') ||
          stringVal.startsWith('http://') ||
          stringVal.startsWith('https://')
        );

        const ev = mkEv({
          filePath,
          symbol: stringVal,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'string_literal',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: isEndpoint ? 'api' : 'feature',
          title: isEndpoint ? `Endpoint Literal: ${stringVal}` : `String Literal: ${stringVal.slice(0, 50)}`,
          statement: `Observed string literal "${stringVal}" in binary section.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed string literal in binary data section',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 5. Linux Debian (.deb) Format
      // ==========================================
      else if (kind === 'dpkg-package' || kind === 'deb-package') {
        const pkgName = obs.properties?.name || obs.label || 'unknown-package';
        const version = obs.properties?.version || '0.0.0';
        const architecture = obs.properties?.architecture || 'all';

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'control.tar.gz',
          symbol: pkgName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Debian Package: ${pkgName}`,
          statement: `Debian package "${pkgName}" version ${version} for architecture ${architecture}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed Debian control file metadata',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'dpkg-dependency' || kind === 'deb-dependency' || kind === 'package-dependency') {
        const depName = obs.properties?.name || obs.properties?.package || obs.label || 'unknown-dep';
        const depVersion = obs.properties?.version || 'any';

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'control.tar.gz',
          symbol: depName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Dependency: ${depName}`,
          statement: `Debian package dependency on "${depName}" (version: ${depVersion}).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed Depends/Pre-Depends entry in Debian control metadata',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'dpkg-maintainer-script' || kind === 'maintainer-script') {
        const scriptName = obs.properties?.script || obs.properties?.name || obs.label || 'postinst';

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : `control.tar.gz/${scriptName}`,
          symbol: scriptName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'workflow',
          title: `Maintainer Script: ${scriptName}`,
          statement: `Debian maintainer script "${scriptName}" declared for package lifecycle management.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed package maintainer script in control archive',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'elf-symbol') {
        const symbolName = obs.properties?.name || obs.label || 'unknown-symbol';
        const binding = obs.properties?.binding || 'GLOBAL';
        const visibility = obs.properties?.visibility || 'DEFAULT';

        const ev = mkEv({
          filePath,
          symbol: symbolName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `ELF Symbol: ${symbolName}`,
          statement: `ELF symbol "${symbolName}" (binding: ${binding}, visibility: ${visibility}) in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed ELF symbol table entry',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'elf-section') {
        const sectionName = obs.properties?.name || obs.label || 'unknown-section';
        const type = obs.properties?.type || 'unknown';
        const flags: string[] = Array.isArray(obs.properties?.flags) ? obs.properties.flags : [];

        const ev = mkEv({
          filePath,
          symbol: sectionName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `ELF Section: ${sectionName}`,
          statement: `ELF section "${sectionName}" (type: ${type}, flags: ${flags.join(', ') || 'none'}).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed ELF section header',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 6. macOS DMG / .app Format
      // ==========================================
      else if (kind === 'bundle-metadata' || kind === 'plist-metadata' || kind === 'info-plist') {
        const bundleId = obs.properties?.bundle_id || obs.properties?.CFBundleIdentifier || obs.label || 'unknown-bundle';
        const version = obs.properties?.version || obs.properties?.CFBundleShortVersionString || '1.0.0';
        const executable = obs.properties?.executable || obs.properties?.CFBundleExecutable || 'unknown';
        const appName = obs.properties?.name || obs.properties?.CFBundleDisplayName || '';
        const category = obs.properties?.category || '';

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'Info.plist',
          symbol: String(appName || bundleId),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: appName ? `Application Identity: ${appName}` : `Bundle Metadata: ${bundleId}`,
          statement: `macOS application ${appName ? `"${appName}" ` : ''}bundle identifier "${bundleId}" version ${version}${category ? ` category: ${category}` : ''} (executable: ${executable}).`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed Info.plist bundle metadata declaration',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'entitlement' || kind === 'apple-permission') {
        const entitlementKey = obs.properties?.key || obs.label || 'unknown-entitlement';
        const value = obs.properties?.value;

        const ev = mkEv({
          filePath: filePath !== 'unknown' ? filePath : 'Entitlements.plist',
          symbol: entitlementKey,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Entitlement: ${entitlementKey}`,
          statement: `macOS entitlement "${entitlementKey}"${value !== undefined ? ` = ${JSON.stringify(value)}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed code signing entitlement / permission in bundle',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'objc-class') {
        const className = obs.properties?.name || obs.label || 'unknown-class';
        const superClass = obs.properties?.super_class;
        const protocols: string[] = Array.isArray(obs.properties?.protocols) ? obs.properties.protocols : [];
        const extendsClause = superClass ? ` : ${superClass}` : '';
        const protocolClause = protocols.length > 0 ? ` <${protocols.join(', ')}>` : '';

        const ev = mkEv({
          filePath,
          symbol: className,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `ObjC Class: ${className}`,
          statement: `Objective-C class "${className}"${extendsClause}${protocolClause}.`,
          epistemicStatus: 'observed',
          confidence: 0.95,
          confidenceBasis: 'Observed Objective-C class metadata in Mach-O',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'swift-type') {
        const typeName = obs.properties?.name || obs.label || 'unknown-type';
        const typeKind = obs.properties?.kind || 'class';

        const ev = mkEv({
          filePath,
          symbol: typeName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Swift ${typeKind}: ${typeName}`,
          statement: `Swift ${typeKind} "${typeName}"${obs.properties?.inheritance ? ` : ${obs.properties.inheritance.join(', ')}` : ''}.`,
          epistemicStatus: 'observed',
          confidence: 0.95,
          confidenceBasis: 'Observed Swift type metadata in Mach-O',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'macho-section') {
        const sectionName = obs.properties?.name || obs.label || 'unknown-section';
        const segment = obs.properties?.segment || 'unknown';

        const ev = mkEv({
          filePath,
          symbol: sectionName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Mach-O Section: ${sectionName}`,
          statement: `Mach-O section "${sectionName}" in segment "${segment}".`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed Mach-O section header',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'macho-symbol') {
        const symbolName = obs.properties?.name || obs.label || 'unknown-symbol';

        const ev = mkEv({
          filePath,
          symbol: symbolName,
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `Mach-O Symbol: ${symbolName}`,
          statement: `Exported Mach-O symbol "${symbolName}" in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: 'Observed exported framework symbol in Mach-O symbol table',
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      // ==========================================
      // 7. Polyglot Source Code & CLI/Media Pipeline
      // ==========================================
      else if (kind === 'cli_command' || kind === 'cli-command') {
        const command = obs.properties?.command || obs.label || 'unknown-cmd';
        const framework = obs.properties?.framework || 'cli';
        const help = obs.properties?.help;
        entrypointsSet.add(String(command));

        const ev = mkEv({
          filePath,
          symbol: String(command),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `CLI Command: ${command}`,
          statement: `CLI command "${command}" declared via ${framework} in ${filePath}${help ? `: ${help}` : '.'}`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed declared CLI command in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });

        if (/generate|render|process|run|build|start|exec/i.test(String(command))) {
          mkFi({
            category: 'workflow',
            title: `Workflow: ${command}`,
            statement: `Execution workflow pipeline triggered by command "${command}" in ${filePath}.`,
            epistemicStatus: 'observed',
            confidence: 1.0,
            confidenceBasis: `Observed CLI execution workflow entrypoint in ${filePath}`,
            evidenceIds: [ev.evidenceId],
            limitations
          });
        }
      }

      else if (kind === 'cli_option' || kind === 'cli-option') {
        const flag = obs.properties?.flag || obs.label || 'unknown-flag';
        const help = obs.properties?.help;

        const ev = mkEv({
          filePath,
          symbol: String(flag),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'api',
          title: `CLI Option: ${flag}`,
          statement: `CLI argument flag "${flag}" declared in ${filePath}${help ? `: ${help}` : '.'}`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed CLI argument flag in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'pipeline_stage' || kind === 'pipeline-stage') {
        const stage = obs.properties?.stage || obs.properties?.name || obs.label || 'unknown-stage';

        const ev = mkEv({
          filePath,
          symbol: String(stage),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `Pipeline Stage: ${stage}`,
          statement: `Processing pipeline stage "${stage}" declared in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed processing pipeline function in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });

        mkFi({
          category: 'workflow',
          title: `Pipeline Workflow: ${stage}`,
          statement: `Pipeline transformation workflow stage "${stage}" in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed pipeline workflow logic in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'manifest_dependency' || kind === 'source_dependency') {
        const depName = obs.properties?.name || obs.label || 'unknown-dep';
        const ver = obs.properties?.version || 'latest';
        const manifest = obs.properties?.manifest || filePath;

        const ev = mkEv({
          filePath,
          symbol: String(depName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_manifest',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Dependency Manifest: ${depName}`,
          statement: `Package dependency "${depName}" (version: ${ver}) declared in ${manifest}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed dependency in ${manifest}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'external_integration' || kind === 'api_client' || kind === 'subprocess_call') {
        const service = obs.properties?.service || obs.properties?.sdk || obs.properties?.command || obs.label || 'unknown-service';
        const desc = obs.properties?.description || 'External SDK or subprocess integration';

        const ev = mkEv({
          filePath,
          symbol: String(service),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'network_call',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `External Integration: ${service}`,
          statement: `${desc} ("${service}") observed in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed third-party SDK or process boundary in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'config_env_var') {
        const varName = obs.properties?.varName || obs.label || 'ENV_VAR';

        const ev = mkEv({
          filePath,
          symbol: String(varName),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'config_env_var',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'security',
          title: `Config Environment Variable: ${varName}`,
          statement: `Application reads environment variable "${varName}" in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed environment variable access in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }

      else if (kind === 'function_definition' || kind === 'class_definition') {
        const name = obs.properties?.name || obs.label || 'unknown';
        const isClass = kind === 'class_definition';

        const ev = mkEv({
          filePath,
          symbol: String(name),
          startOffset: startLine,
          endOffset: endLine,
          observationType: 'ast_export',
          digest: sha256,
          dataSnippet,
          limitations
        });

        mkFi({
          category: 'feature',
          title: `${isClass ? 'Class' : 'Function'}: ${name}`,
          statement: `Source code ${isClass ? 'class' : 'function'} "${name}" defined in ${filePath}.`,
          epistemicStatus: 'observed',
          confidence: 1.0,
          confidenceBasis: `Observed ${isClass ? 'class' : 'function'} declaration in ${filePath}`,
          evidenceIds: [ev.evidenceId],
          limitations
        });
      }
    }
  }

  // ==========================================
  // Epistemic Boundary Invariant (Unknown)
  // ==========================================
  // Systematic boundary finding: static analysis cannot prove dynamic runtime execution
  mkFi({
    category: 'security',
    title: 'Runtime Reachability & Dynamic Behaviors',
    statement: 'Static analysis proves syntax declarations, manifest entries, and binary structures but cannot verify dynamic runtime execution, runtime reflection, or private server endpoints.',
    epistemicStatus: 'unknown',
    confidence: 0.0,
    confidenceBasis: 'Epistemic boundary of static AST and binary reconstruction without dynamic sandbox execution',
    evidenceIds: [],
    limitations: [
      'Untrusted binaries are never executed dynamically on the host.',
      'Dynamic reachability requires future verified microVM sandboxing.'
    ]
  });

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
