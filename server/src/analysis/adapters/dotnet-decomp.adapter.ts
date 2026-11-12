import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { AnalysisAdapter } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import {
  executeIsolatedWorker,
  createJobScratchDir,
  removeJobScratchDir
} from './worker-isolation.js';
import {
  extractPeFallback,
  buildFallbackNode,
  StaticFallbackNode
} from './static-fallback-extractor.js';

export interface DotNetTypeItem {
  namespace: string;
  name: string;
  kind: 'class' | 'interface' | 'struct' | 'enum';
  properties: string[];
  methods: string[];
}

export interface DotNetDecompResult {
  isDotNet: boolean;
  assemblyName?: string;
  clrVersion?: string;
  types: DotNetTypeItem[];
  namespaces: string[];
  warnings: string[];
}

@Injectable()
export class DotNetDecompAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(DotNetDecompAdapter.name);
  readonly id = 'dotnet-decomp-adapter';
  readonly name = '.NET CLR Managed Decompilation Adapter (ilspycmd)';

  private readonly scratchRoot: string;
  private readonly evidenceRoot: string;

  constructor() {
    const root = getProjectRoot();
    this.scratchRoot = path.resolve(root, 'storage', 'scratch');
    this.evidenceRoot = path.resolve(root, 'storage', 'evidence');
    try {
      fs.mkdirSync(this.scratchRoot, { recursive: true });
      fs.mkdirSync(this.evidenceRoot, { recursive: true });
    } catch {}
  }

  async preflight(): Promise<{ ready: boolean; diagnostics: string[]; version: string }> {
    const diagnostics: string[] = [];
    let version = 'unavailable';

    try {
      const res = await executeIsolatedWorker({
        command: 'ilspycmd',
        args: ['--version'],
        timeoutMs: 5000
      });
      const match = res.stdout.trim().match(/ilspycmd:\s*(\d+\.\d+\.\d+(?:\.\d+)?)/i) || res.stdout.trim().match(/(\d+\.\d+\.\d+)/);
      if (match) {
        version = match[1];
        diagnostics.push(`Detected ilspycmd version: ${version}`);
        return { ready: true, diagnostics, version };
      }
      diagnostics.push(`Unexpected ilspycmd version output: ${res.stdout.trim()}`);
    } catch (err: any) {
      diagnostics.push(`ilspycmd CLI unavailable: ${err.message}`);
    }

    return { ready: false, diagnostics, version };
  }

  /**
   * Inspects PE Optional Header Data Directory index 14 (IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR)
   * to determine if binary contains .NET CLR metadata.
   */
  isDotNetAssembly(target: Buffer | string): boolean {
    let buf: Buffer;
    if (typeof target === 'string') {
      if (!fs.existsSync(target)) return false;
      const stats = fs.statSync(target);
      const readLen = Math.min(stats.size, 65536);
      const fd = fs.openSync(target, 'r');
      buf = Buffer.alloc(readLen);
      try {
        fs.readSync(fd, buf, 0, readLen, 0);
      } finally {
        fs.closeSync(fd);
      }
    } else {
      buf = target;
    }

    if (buf.length < 64 || buf[0] !== 0x4d || buf[1] !== 0x5a) {
      return false; // Not DOS/MZ
    }

    const peOffset = buf.readUInt32LE(0x3c);
    if (peOffset <= 0 || peOffset + 24 > buf.length) {
      return false;
    }

    if (buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') {
      return false;
    }

    const optHdrOffset = peOffset + 24;
    if (optHdrOffset + 2 > buf.length) return false;
    const magic = buf.readUInt16LE(optHdrOffset);

    const isPe32 = magic === 0x10b;
    const isPe32Plus = magic === 0x20b;
    if (!isPe32 && !isPe32Plus) return false;

    // Optional Header Data Directory offset: +96 for PE32, +112 for PE32+
    const dataDirStart = optHdrOffset + (isPe32Plus ? 112 : 96);

    // Entry 14 is COM Descriptor: offset dataDirStart + 14 * 8 = dataDirStart + 112
    const comEntryOffset = dataDirStart + 112;
    if (comEntryOffset + 8 > buf.length) return false;

    const clrRva = buf.readUInt32LE(comEntryOffset);
    const clrSize = buf.readUInt32LE(comEntryOffset + 4);

    return clrRva > 0 && clrSize > 0;
  }

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return type === 'windows_pe' || type === 'dotnet_assembly';
  }

  async analyze(input: {
    safePath: string;
    jobId: string;
    profile?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<{
    rawEvidenceFile: string;
    summary?: Record<string, unknown>;
    coverage: Record<string, unknown>;
    warnings: string[];
  }> {
    const { safePath, jobId, signal, timeoutMs = 15000 } = input;
    const warnings: string[] = [];

    if (!fs.existsSync(safePath)) {
      throw new Error(`Target path does not exist: ${safePath}`);
    }

    fs.mkdirSync(this.evidenceRoot, { recursive: true });
    const evidenceOutputFile = path.join(this.evidenceRoot, `${jobId}.json`);

    const fileBuf = fs.readFileSync(safePath);
    const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
    const sourceFilename = path.basename(safePath);

    const isDotNet = this.isDotNetAssembly(fileBuf);
    if (!isDotNet) {
      warnings.push(`Binary is native PE without .NET CLR header; delegating to static PE extractor`);
      const fallbackBundle = await extractPeFallback(safePath, sha256, sourceFilename);
      fs.writeFileSync(evidenceOutputFile, JSON.stringify(fallbackBundle, null, 2));
      return {
        rawEvidenceFile: evidenceOutputFile,
        summary: { isDotNet: false, mode: 'static-pe' },
        coverage: { nodesCount: fallbackBundle.records?.[0]?.normalized_result?.graph?.nodes?.length || 0 },
        warnings
      };
    }

    const scratchDir = createJobScratchDir(this.scratchRoot, jobId);

    try {
      // Decompile project via ilspycmd into ephemeral scratch directory
      await executeIsolatedWorker({
        command: 'ilspycmd',
        args: ['-p', '-o', scratchDir, safePath],
        timeoutMs,
        signal
      });

      // Parse C# source files from scratchDir
      const { types, namespaces } = this.parseDecompiledCSharpSources(scratchDir);

      const dotnetResult: DotNetDecompResult = {
        isDotNet: true,
        assemblyName: sourceFilename,
        types,
        namespaces,
        warnings
      };

      const nodes = this.buildNodesFromDotNet(dotnetResult, sourceFilename, sha256);

      const rawBundle = {
        records: [
          {
            format: 'rea-application-graph',
            version: '6.9.0',
            analysis_profile: 'dotnet-managed-decomp',
            authority: 'reforge-ilspy-engine',
            source_artifact: {
              path: sourceFilename,
              format: 'windows_pe'
            },
            dotnet_result: dotnetResult,
            graph: {
              nodes,
              edges: []
            },
            normalized_result: {
              graph: {
                nodes,
                edges: []
              },
              nodes
            }
          }
        ]
      };

      fs.writeFileSync(evidenceOutputFile, JSON.stringify(rawBundle, null, 2));

      return {
        rawEvidenceFile: evidenceOutputFile,
        summary: {
          isDotNet: true,
          typesCount: types.length,
          namespacesCount: namespaces.length
        },
        coverage: {
          nodesCount: nodes.length,
          typesIdentified: types.map((t) => `${t.namespace}.${t.name}`)
        },
        warnings
      };
    } catch (err: any) {
      warnings.push(`Managed .NET decompilation failed: ${err.message}`);
      this.logger.warn(`ilspycmd failed or unavailable, falling back to static PE extractor: ${err.message}`);

      const fallbackBundle = await extractPeFallback(safePath, sha256, sourceFilename);
      fs.writeFileSync(evidenceOutputFile, JSON.stringify(fallbackBundle, null, 2));

      return {
        rawEvidenceFile: evidenceOutputFile,
        summary: { isDotNet: true, mode: 'static-pe-fallback' },
        coverage: { nodesCount: fallbackBundle.records?.[0]?.normalized_result?.graph?.nodes?.length || 0 },
        warnings
      };
    } finally {
      // Ephemeral zero-retention scratch purge
      removeJobScratchDir(scratchDir);
    }
  }

  /**
   * Scans decompiled .cs source files to extract namespaces, classes, interfaces, and properties.
   */
  private parseDecompiledCSharpSources(scratchDir: string): {
    types: DotNetTypeItem[];
    namespaces: string[];
  } {
    const types: DotNetTypeItem[] = [];
    const namespacesSet = new Set<string>();

    const walk = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && entry.name.endsWith('.cs')) {
          const content = fs.readFileSync(full, 'utf8');
          const parsed = this.parseCSharpCode(content);
          for (const t of parsed) {
            types.push(t);
            if (t.namespace) namespacesSet.add(t.namespace);
          }
        }
      }
    };

    if (fs.existsSync(scratchDir)) {
      walk(scratchDir);
    }

    return {
      types,
      namespaces: Array.from(namespacesSet)
    };
  }

  /**
   * Robust regex/syntax extractor for C# classes, interfaces, methods, and properties.
   */
  private parseCSharpCode(code: string): DotNetTypeItem[] {
    const results: DotNetTypeItem[] = [];

    // Extract namespace
    const nsMatch = code.match(/namespace\s+([\w.]+)/);
    const namespace = nsMatch ? nsMatch[1] : '';

    // Match type declarations: (public|internal|protected)?\s*(class|interface|struct|enum)\s+(\w+)
    const typeRegex = /(?:public|internal|protected|private)?\s*(?:static|abstract|sealed)?\s*(class|interface|struct|enum)\s+(\w+)(?:\s*:\s*([\w\s,<>]+))?/g;
    let match: RegExpExecArray | null;

    while ((match = typeRegex.exec(code)) !== null) {
      const kind = match[1] as 'class' | 'interface' | 'struct' | 'enum';
      const name = match[2];

      // Extract properties: public (string|int|...) PropertyName { get; set; }
      const propRegex = /public\s+[\w<>[\]?]+\s+(\w+)\s*\{\s*get/g;
      const properties: string[] = [];
      let propMatch: RegExpExecArray | null;
      while ((propMatch = propRegex.exec(code)) !== null) {
        properties.push(propMatch[1]);
      }

      // Extract methods: public (void|string|...) MethodName(...)
      const methodRegex = /(?:public|protected|internal)\s+(?:async\s+)?[\w<>[\]?]+\s+(\w+)\s*\([^)]*\)\s*(?:\{|;)/g;
      const methods: string[] = [];
      let methodMatch: RegExpExecArray | null;
      while ((methodMatch = methodRegex.exec(code)) !== null) {
        const mName = methodMatch[1];
        if (mName !== name && !properties.includes(mName)) {
          methods.push(mName);
        }
      }

      results.push({
        namespace,
        name,
        kind,
        properties: Array.from(new Set(properties)),
        methods: Array.from(new Set(methods))
      });
    }

    return results;
  }

  private buildNodesFromDotNet(
    dotnetResult: DotNetDecompResult,
    sourceFilename: string,
    sha256: string
  ): StaticFallbackNode[] {
    const nodes: StaticFallbackNode[] = [];

    for (const t of dotnetResult.types) {
      // 1. Demangled Class / Managed Type Node
      nodes.push(
        buildFallbackNode({
          kind: 'demangled_class',
          label: `${t.namespace ? t.namespace + '.' : ''}${t.name}`,
          properties: {
            className: t.name,
            namespace: t.namespace,
            kind: t.kind,
            methods: t.methods,
            properties: t.properties
          },
          filePath: sourceFilename,
          sha256
        })
      );

      // 2. If it has properties or is a DTO/Model, emit data_entity node
      if (t.properties.length > 0 || t.namespace.toLowerCase().includes('model')) {
        nodes.push(
          buildFallbackNode({
            kind: 'data_entity',
            label: t.name,
            properties: {
              name: t.name,
              fields: t.properties,
              namespace: t.namespace
            },
            filePath: sourceFilename,
            sha256
          })
        );
      }
    }

    return nodes;
  }
}
