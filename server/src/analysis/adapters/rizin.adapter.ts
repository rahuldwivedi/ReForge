import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { AnalysisAdapter } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import { executeIsolatedWorker } from './worker-isolation.js';
import {
  extractPeFallback,
  buildFallbackNode,
  StaticFallbackNode
} from './static-fallback-extractor.js';

export interface DemangledClassItem {
  className: string;
  methods: string[];
  fullSignatures: string[];
}

export interface LibraryBindings {
  audio: string[];
  graphics: string[];
  db: string[];
  network: string[];
  crypto: string[];
  system: string[];
  other: string[];
}

export interface RizinAnalysisResult {
  arch: string;
  bits: number;
  os: string;
  compiler: string;
  subsystem: string;
  isAslrEnabled: boolean;
  isDepEnabled: boolean;
  exports: Array<{ name: string; demangled?: string; vaddr?: number }>;
  classes: DemangledClassItem[];
  imports: Array<{ name: string; lib?: string }>;
  libraryBindings: LibraryBindings;
  strings: string[];
}

const AUDIO_LIBS = ['mmdevapi', 'dsound', 'wasapi', 'winmm', 'xaudio', 'coreaudio', 'pulseaudio', 'alsa', 'jack', 'sndfile', 'portaudio'];
const GRAPHICS_LIBS = ['d3d', 'directx', 'dxgi', 'vulkan', 'opengl', 'gdi32', 'user32', 'metal', 'cairo'];
const DB_LIBS = ['sqlite', 'sqlite3', 'mysql', 'pq', 'leveldb', 'rocksdb', 'lmdb'];
const NETWORK_LIBS = ['ws2_32', 'winsock', 'curl', 'wininet', 'winhttp', 'openssl', 'libssl', 'http'];
const CRYPTO_LIBS = ['crypt32', 'bcrypt', 'openssl', 'crypto', 'sodium', 'botan'];
const SYSTEM_LIBS = ['kernel32', 'ntdll', 'libc', 'libpthread', 'libm', 'advapi32'];

@Injectable()
export class RizinAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(RizinAdapter.name);
  readonly id = 'rizin-analysis-adapter';
  readonly name = 'Rizin Fast Native Binary Triage Adapter (rz-bin)';

  private readonly evidenceRoot: string;

  constructor() {
    const root = getProjectRoot();
    this.evidenceRoot = path.resolve(root, 'storage', 'evidence');
    try {
      fs.mkdirSync(this.evidenceRoot, { recursive: true });
    } catch {}
  }

  async preflight(): Promise<{ ready: boolean; diagnostics: string[]; version: string }> {
    const diagnostics: string[] = [];
    let version = 'unavailable';

    try {
      const res = await executeIsolatedWorker({
        command: 'rz-bin',
        args: ['-v'],
        timeoutMs: 5000
      });
      const match = res.stdout.trim().match(/rizin\s+(\d+\.\d+\.\d+)/i) || res.stdout.trim().match(/(\d+\.\d+\.\d+)/);
      if (match) {
        version = match[1];
        diagnostics.push(`Detected rz-bin version: ${version}`);
        return { ready: true, diagnostics, version };
      }
      diagnostics.push(`Unexpected rz-bin version output: ${res.stdout.trim()}`);
    } catch (err: any) {
      diagnostics.push(`rz-bin CLI unavailable: ${err.message}`);
    }

    return { ready: false, diagnostics, version };
  }

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return (
      type === 'windows_pe' ||
      type === 'debian_package' ||
      type === 'macos_dmg' ||
      type === 'linux_elf' ||
      type === 'mach_o'
    );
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

    try {
      // 1. Binary Info (-I -j)
      const infoExec = await executeIsolatedWorker({
        command: 'rz-bin',
        args: ['-I', '-j', safePath],
        timeoutMs,
        signal
      });
      const infoRaw = this.safeParseJson(infoExec.stdout);
      const binInfo = infoRaw.bin || infoRaw.info || infoRaw.core || infoRaw;

      // 2. Exported Functions with Demangled C++ Symbols (-E -j)
      const exportsExec = await executeIsolatedWorker({
        command: 'rz-bin',
        args: ['-E', '-j', safePath],
        timeoutMs,
        signal
      });
      const parsedExports = this.safeParseJson(exportsExec.stdout || '[]');
      const exportsRaw: any[] = Array.isArray(parsedExports)
        ? parsedExports
        : parsedExports?.exports || [];

      // 3. Imported Libraries (-i -j)
      const importsExec = await executeIsolatedWorker({
        command: 'rz-bin',
        args: ['-i', '-j', safePath],
        timeoutMs,
        signal
      });
      const parsedImports = this.safeParseJson(importsExec.stdout || '[]');
      const importsRaw: any[] = Array.isArray(parsedImports)
        ? parsedImports
        : parsedImports?.imports || [];

      // 4. Extracted Strings (-z -j)
      const stringsExec = await executeIsolatedWorker({
        command: 'rz-bin',
        args: ['-z', '-j', safePath],
        timeoutMs,
        signal
      });
      const parsedStrings = this.safeParseJson(stringsExec.stdout || '[]');
      const stringsRaw: any[] = Array.isArray(parsedStrings)
        ? parsedStrings
        : parsedStrings?.strings || [];

      // Assemble structured triage
      const rzResult = this.processRizinOutputs(binInfo, exportsRaw, importsRaw, stringsRaw);

      // Convert to normalized graph nodes
      const nodes = this.buildNodesFromRizin(rzResult, sourceFilename, sha256);

      const rawBundle = {
        records: [
          {
            format: 'rea-application-graph',
            version: '6.9.0',
            analysis_profile: 'rizin-native-triage',
            authority: 'reforge-rizin-engine',
            source_artifact: {
              path: sourceFilename,
              format: 'windows_pe'
            },
            rizin_result: rzResult,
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
          totalClasses: rzResult.classes.length,
          totalExports: rzResult.exports.length,
          totalImports: rzResult.imports.length,
          totalStrings: rzResult.strings.length,
          compiler: rzResult.compiler,
          architecture: `${rzResult.arch}_${rzResult.bits}`
        },
        coverage: {
          nodesCount: nodes.length,
          classesIdentified: rzResult.classes.map((c) => c.className)
        },
        warnings
      };
    } catch (err: any) {
      warnings.push(`Rizin CLI unavailable; degraded to static fallback: ${err.message}`);
      this.logger.warn(`Rizin analysis failed, falling back to static PE extractor: ${err.message}`);

      const fallbackBundle = await extractPeFallback(safePath, sha256, sourceFilename);
      fs.writeFileSync(evidenceOutputFile, JSON.stringify(fallbackBundle, null, 2));

      return {
        rawEvidenceFile: evidenceOutputFile,
        summary: { mode: 'static-pe-fallback' },
        coverage: { nodesCount: fallbackBundle.records?.[0]?.normalized_result?.graph?.nodes?.length || 0 },
        warnings
      };
    }
  }

  private processRizinOutputs(
    binInfo: any,
    exportsRaw: any[],
    importsRaw: any[],
    stringsRaw: any[]
  ): RizinAnalysisResult {
    const arch = String(binInfo.arch || 'x86');
    const bits = Number(binInfo.bits || 64);
    const os = String(binInfo.os || 'windows');
    const compiler = String(binInfo.compiler || 'unknown').toLowerCase();
    const subsystem = String(binInfo.subsys || 'unknown');
    const isAslrEnabled = Boolean(binInfo.pic ?? binInfo.aslr);
    const isDepEnabled = Boolean(binInfo.nx ?? binInfo.dep);

    // Group demangled exports by class
    const classMap = new Map<string, { methods: Set<string>; fullSignatures: Set<string> }>();
    const exports: Array<{ name: string; demangled?: string; vaddr?: number }> = [];

    for (const exp of exportsRaw) {
      const name = exp.name || '';
      const demangled = exp.demangled || '';
      const vaddr = exp.vaddr;
      exports.push({ name, demangled, vaddr });

      if (demangled && demangled.includes('::')) {
        // e.g. "AudioDSP::InitAudioEngine(void)"
        // or "namespace::AudioDSP::InitAudioEngine(void)"
        const parenIdx = demangled.indexOf('(');
        const namePart = parenIdx !== -1 ? demangled.slice(0, parenIdx).trim() : demangled.trim();
        const parts = namePart.split('::');

        if (parts.length >= 2) {
          const methodName = parts[parts.length - 1];
          const className = parts[parts.length - 2];

          if (className && methodName && !className.startsWith('std')) {
            if (!classMap.has(className)) {
              classMap.set(className, { methods: new Set(), fullSignatures: new Set() });
            }
            const entry = classMap.get(className)!;
            entry.methods.add(methodName);
            entry.fullSignatures.add(demangled);
          }
        }
      }
    }

    const classes: DemangledClassItem[] = Array.from(classMap.entries()).map(([className, data]) => ({
      className,
      methods: Array.from(data.methods),
      fullSignatures: Array.from(data.fullSignatures)
    }));

    // Process and categorize imports
    const libraryBindings: LibraryBindings = {
      audio: [],
      graphics: [],
      db: [],
      network: [],
      crypto: [],
      system: [],
      other: []
    };

    const imports: Array<{ name: string; lib?: string }> = [];
    const seenLibs = new Set<string>();

    for (const imp of importsRaw) {
      const name = imp.name || '';
      const lib = (imp.lib || '').toLowerCase();
      imports.push({ name, lib: imp.lib });

      if (!lib || seenLibs.has(lib)) continue;
      seenLibs.add(lib);

      const checkMatch = (candidates: string[]) => candidates.some((c) => lib.includes(c));

      if (checkMatch(AUDIO_LIBS)) {
        libraryBindings.audio.push(imp.lib);
      } else if (checkMatch(GRAPHICS_LIBS)) {
        libraryBindings.graphics.push(imp.lib);
      } else if (checkMatch(DB_LIBS)) {
        libraryBindings.db.push(imp.lib);
      } else if (checkMatch(NETWORK_LIBS)) {
        libraryBindings.network.push(imp.lib);
      } else if (checkMatch(CRYPTO_LIBS)) {
        libraryBindings.crypto.push(imp.lib);
      } else if (checkMatch(SYSTEM_LIBS)) {
        libraryBindings.system.push(imp.lib);
      } else {
        libraryBindings.other.push(imp.lib);
      }
    }

    // Process and filter strings
    const strings: string[] = [];
    for (const s of stringsRaw) {
      const str = typeof s === 'string' ? s : s.string;
      if (!str || typeof str !== 'string') continue;
      const clean = str.trim();
      if (!this.isBoilerplateString(clean)) {
        strings.push(clean);
      }
    }

    return {
      arch,
      bits,
      os,
      compiler,
      subsystem,
      isAslrEnabled,
      isDepEnabled,
      exports,
      classes,
      imports,
      libraryBindings,
      strings
    };
  }

  private safeParseJson(str: string): any {
    const trimmed = (str || '').trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      const firstBrace = trimmed.indexOf('{');
      const firstBracket = trimmed.indexOf('[');
      let startIdx = -1;
      if (firstBrace !== -1 && firstBracket !== -1) {
        startIdx = Math.min(firstBrace, firstBracket);
      } else if (firstBrace !== -1) {
        startIdx = firstBrace;
      } else if (firstBracket !== -1) {
        startIdx = firstBracket;
      }
      if (startIdx !== -1) {
        const lastBrace = trimmed.lastIndexOf('}');
        const lastBracket = trimmed.lastIndexOf(']');
        const endIdx = Math.max(lastBrace, lastBracket);
        if (endIdx > startIdx) {
          return JSON.parse(trimmed.slice(startIdx, endIdx + 1));
        }
      }
      throw new Error(`Failed to parse JSON from output: ${trimmed.slice(0, 100)}`);
    }
  }

  private isBoilerplateString(str: string): boolean {
    if (str.length < 4) return true;
    const lower = str.toLowerCase();
    return (
      lower.includes('microsoft visual c++') ||
      lower.includes('runtime error') ||
      lower.includes('std::exception') ||
      lower.includes('bad allocation') ||
      lower.includes('corrupted double-linked list') ||
      lower.includes('pure virtual function call') ||
      lower.includes('r60') ||
      lower.includes('__cdecl') ||
      lower.includes('__stdcall') ||
      str.startsWith('<?xml version=')
    );
  }

  private buildNodesFromRizin(
    rzResult: RizinAnalysisResult,
    sourceFilename: string,
    sha256: string
  ): StaticFallbackNode[] {
    const nodes: StaticFallbackNode[] = [];

    // 1. Demangled Class Nodes
    for (const cls of rzResult.classes) {
      nodes.push(
        buildFallbackNode({
          kind: 'demangled_class',
          label: cls.className,
          properties: {
            className: cls.className,
            methods: cls.methods,
            signatures: cls.fullSignatures
          },
          filePath: sourceFilename,
          sha256
        })
      );
    }

    // 2. Library Binding Nodes
    for (const [category, libs] of Object.entries(rzResult.libraryBindings)) {
      if (libs.length > 0) {
        nodes.push(
          buildFallbackNode({
            kind: 'library_binding',
            label: `${category}_binding`,
            properties: {
              category,
              libraries: libs
            },
            filePath: sourceFilename,
            sha256
          })
        );
      }
    }

    // 3. String Literal Nodes (API endpoints, configs)
    for (const s of rzResult.strings) {
      if (s.startsWith('/') || s.startsWith('http://') || s.startsWith('https://')) {
        nodes.push(
          buildFallbackNode({
            kind: 'string_literal',
            label: s,
            properties: {
              value: s,
              isEndpoint: true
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
