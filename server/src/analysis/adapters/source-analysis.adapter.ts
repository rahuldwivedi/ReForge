import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { AnalysisAdapter, AnalysisPreflightResult, AnalysisResult } from './analysis-adapter.interface.js';
import { getProjectRoot } from '../../jobs/redis-connection.js';
import { ArchiveInspector } from '../../sources/archive-inspector.js';
import { createJobScratchDir, removeJobScratchDir } from './worker-isolation.js';
import { buildRawEvidenceBundle, StaticFallbackNode } from './static-fallback-extractor.js';

export function buildSourceNode(opts: {
  id?: string;
  kind: string;
  label?: string;
  properties: Record<string, unknown>;
  filePath: string;
  startLine: number;
  endLine?: number;
  snippet?: string;
  sha256: string;
  limitations?: string[];
}): StaticFallbackNode {
  const symbol = String(opts.properties.name || opts.properties.command || opts.properties.flag || opts.label || opts.kind);
  const id = opts.id || `${opts.kind}:${opts.filePath}:${opts.startLine}:${symbol}`;
  return {
    id,
    kind: opts.kind,
    observations: [
      {
        label: opts.label || symbol,
        properties: {
          ...opts.properties,
          snippet: opts.snippet || ''
        },
        limitations: opts.limitations || [],
        evidence: {
          state: 'observed',
          location: {
            value: {
              source: opts.filePath,
              start: { line: opts.startLine, column: 0 },
              end: { line: opts.endLine || opts.startLine, column: 0 }
            }
          },
          artifact: {
            sha256: opts.sha256
          }
        }
      }
    ]
  };
}

@Injectable()
export class SourceAnalysisAdapter implements AnalysisAdapter {
  private readonly logger = new Logger(SourceAnalysisAdapter.name);
  readonly id = 'source-analysis-adapter';
  readonly name = 'Polyglot Source Code Static Analysis Adapter';

  private readonly scratchRoot: string;
  private readonly evidenceRoot: string;

  constructor() {
    const root = getProjectRoot();
    this.scratchRoot = path.resolve(root, 'storage', 'scratch');
    this.evidenceRoot = path.resolve(root, 'storage', 'evidence');
    fs.mkdirSync(this.scratchRoot, { recursive: true });
    fs.mkdirSync(this.evidenceRoot, { recursive: true });
  }

  async preflight(): Promise<AnalysisPreflightResult> {
    return {
      ready: true,
      diagnostics: ['Polyglot static source analysis engine ready (Python, Go, Rust, Node, C/C++, Shell)'],
      version: '1.0.0'
    };
  }

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return [
      'source_archive',
      'python',
      'go',
      'rust',
      'node',
      'c_cpp',
      'shell',
      'zip_archive',
      'tar_archive'
    ].includes(type);
  }

  /**
   * Checks whether a directory is a polyglot source project rather than a packaged Electron/JS bundle.
   */
  static isPolyglotSourceDirectory(dirPath: string): boolean {
    if (!fs.existsSync(dirPath)) return false;

    const sourceManifests = [
      'requirements.txt',
      'pyproject.toml',
      'setup.py',
      'pipfile',
      'go.mod',
      'cargo.toml',
      'cmakelists.txt',
      'makefile'
    ];

    try {
      const files = fs.readdirSync(dirPath);
      for (const f of files) {
        const lower = f.toLowerCase();
        if (sourceManifests.includes(lower)) return true;
        if (lower.endsWith('.py') || lower.endsWith('.go') || lower.endsWith('.rs')) return true;
      }

      // Check one level deep in subdirectories
      for (const f of files) {
        const full = path.join(dirPath, f);
        try {
          if (fs.statSync(full).isDirectory() && !f.startsWith('.') && f !== 'node_modules') {
            const subFiles = fs.readdirSync(full);
            for (const sf of subFiles) {
              const subLower = sf.toLowerCase();
              if (sourceManifests.includes(subLower)) return true;
              if (subLower.endsWith('.py') || subLower.endsWith('.go') || subLower.endsWith('.rs')) return true;
            }
          }
        } catch {
          // Ignore read errors
        }
      }
    } catch {
      return false;
    }

    return false;
  }

  async analyze(input: {
    safePath: string;
    jobId: string;
    profile?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<AnalysisResult> {
    const { safePath, jobId } = input;
    const warnings: string[] = [];

    if (!fs.existsSync(safePath)) {
      throw new Error(`Target path does not exist: ${safePath}`);
    }

    const scratchDir = createJobScratchDir(this.scratchRoot, jobId);
    const evidenceOutputFile = path.join(this.evidenceRoot, `${jobId}.json`);

    try {
      let targetDir = safePath;
      const stats = fs.statSync(safePath);

      if (stats.isFile()) {
        const ext = path.extname(safePath).toLowerCase();
        if (ext === '.zip' || ext === '.tar' || ext === '.gz' || ext === '.tgz' || ext === '') {
          this.logger.log(`Extracting source archive to scratch: ${safePath}`);
          this.safeExtractArchive(safePath, scratchDir);
          targetDir = scratchDir;
        } else {
          // Single source file
          const dest = path.join(scratchDir, path.basename(safePath));
          fs.copyFileSync(safePath, dest);
          targetDir = scratchDir;
        }
      }

      return SourceAnalysisAdapter.analyzeDirectory(targetDir, evidenceOutputFile, safePath, jobId);
    } finally {
      removeJobScratchDir(scratchDir);
    }
  }

  /**
   * Static analysis of a source directory tree without executing untrusted code on the host.
   */
  static analyzeDirectory(
    targetDir: string,
    evidenceOutputFile: string,
    originalSafePath: string,
    jobId: string
  ): AnalysisResult {
    const nodes: StaticFallbackNode[] = [];
    const warnings: string[] = [];
    const fileList: string[] = [];

    // Recursively discover files, respecting security and resource limits
    const collectFiles = (dir: string, depth = 0) => {
      if (depth > 10 || fileList.length > 500) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const name = entry.name;
        if (name.startsWith('.') || name === 'node_modules' || name === '__pycache__' || name === 'venv' || name === '.venv' || name === 'dist' || name === 'build') {
          continue;
        }
        if (entry.isDirectory()) {
          collectFiles(full, depth + 1);
        } else if (entry.isFile()) {
          fileList.push(full);
        }
      }
    };

    collectFiles(targetDir);

    for (const filePath of fileList) {
      const relPath = path.relative(targetDir, filePath).replace(/\\/g, '/');
      const baseName = path.basename(filePath).toLowerCase();
      const ext = path.extname(filePath).toLowerCase();

      let content = '';
      try {
        const stat = fs.statSync(filePath);
        if (stat.size > 2 * 1024 * 1024) continue; // Skip files > 2MB
        content = fs.readFileSync(filePath, 'utf8');
      } catch {
        continue;
      }

      const fileSha256 = crypto.createHash('sha256').update(content).digest('hex');
      const lines = content.split('\n');

      // 1. Manifest Parsing
      if (baseName === 'requirements.txt') {
        lines.forEach((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) return;
          // Match package name and version
          const match = trimmed.match(/^([a-zA-Z0-9_\-\.]+)(?:([=><~!^]+)(.*))?$/);
          if (match) {
            const pkgName = match[1];
            const version = match[3] ? match[3].trim() : 'latest';
            nodes.push(
              buildSourceNode({
                kind: 'manifest_dependency',
                label: `Dependency: ${pkgName}`,
                properties: {
                  name: pkgName,
                  version,
                  manifest: 'requirements.txt',
                  ecosystem: 'python'
                },
                filePath: relPath,
                startLine: idx + 1,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }
        });
      } else if (baseName === 'pyproject.toml') {
        let inDependencies = false;
        lines.forEach((line, idx) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('[') && trimmed.includes('dependencies')) {
            inDependencies = true;
            return;
          } else if (trimmed.startsWith('[') && !trimmed.includes('dependencies')) {
            inDependencies = false;
          }
          if (inDependencies && trimmed.includes('=')) {
            const parts = trimmed.split('=');
            const pkgName = parts[0].trim().replace(/['"]/g, '');
            const version = parts[1].trim().replace(/['"]/g, '');
            if (pkgName && /^[a-zA-Z0-9_\-\.]+$/.test(pkgName)) {
              nodes.push(
                buildSourceNode({
                  kind: 'manifest_dependency',
                  label: `Dependency: ${pkgName}`,
                  properties: { name: pkgName, version, manifest: 'pyproject.toml', ecosystem: 'python' },
                  filePath: relPath,
                  startLine: idx + 1,
                  snippet: trimmed,
                  sha256: fileSha256
                })
              );
            }
          }
        });
      } else if (baseName === 'go.mod') {
        lines.forEach((line, idx) => {
          const trimmed = line.trim();
          const match = trimmed.match(/^(?:require\s+)?([a-zA-Z0-9.\-_\/]+)\s+v?([a-zA-Z0-9.\-_+]+)$/);
          if (match && !trimmed.startsWith('module') && !trimmed.startsWith('go ')) {
            nodes.push(
              buildSourceNode({
                kind: 'manifest_dependency',
                label: `Go Module: ${match[1]}`,
                properties: { name: match[1], version: match[2], manifest: 'go.mod', ecosystem: 'go' },
                filePath: relPath,
                startLine: idx + 1,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }
        });
      } else if (baseName === 'cargo.toml') {
        let inDeps = false;
        lines.forEach((line, idx) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('[dependencies]') || trimmed.startsWith('[dev-dependencies]')) {
            inDeps = true;
            return;
          } else if (trimmed.startsWith('[')) {
            inDeps = false;
          }
          if (inDeps && trimmed.includes('=')) {
            const pkgName = trimmed.split('=')[0].trim();
            if (pkgName) {
              nodes.push(
                buildSourceNode({
                  kind: 'manifest_dependency',
                  label: `Crate: ${pkgName}`,
                  properties: { name: pkgName, manifest: 'Cargo.toml', ecosystem: 'rust' },
                  filePath: relPath,
                  startLine: idx + 1,
                  snippet: trimmed,
                  sha256: fileSha256
                })
              );
            }
          }
        });
      } else if (baseName === 'package.json') {
        try {
          const pkgJson = JSON.parse(content);
          const allDeps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
          for (const [depName, ver] of Object.entries(allDeps)) {
            nodes.push(
              buildSourceNode({
                kind: 'manifest_dependency',
                label: `Node Package: ${depName}`,
                properties: { name: depName, version: String(ver), manifest: 'package.json', ecosystem: 'node' },
                filePath: relPath,
                startLine: 1,
                snippet: `"${depName}": "${ver}"`,
                sha256: fileSha256
              })
            );
          }
        } catch {
          // Ignore JSON parse error
        }
      }

      // 2. Source Code Pattern Matching (.py, .go, .rs, .js, .ts)
      if (['.py', '.go', '.rs', '.js', '.ts', '.mjs', '.cjs'].includes(ext)) {
        lines.forEach((line, idx) => {
          const lineNum = idx + 1;
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) return;

          // CLI Commands & Arguments
          // Python: argparse
          const argMatch = trimmed.match(/add_argument\(\s*['"](-+[a-zA-Z0-9_\-]+)['"](?:\s*,\s*['"](-+[a-zA-Z0-9_\-]+)['"])?(?:.*?help\s*=\s*['"]([^'"]+)['"])?/);
          if (argMatch) {
            const flag = argMatch[2] || argMatch[1];
            const help = argMatch[3] || 'CLI argument option';
            nodes.push(
              buildSourceNode({
                kind: 'cli_option',
                label: `CLI Option: ${flag}`,
                properties: { flag, help, framework: 'argparse' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          const subparserMatch = trimmed.match(/add_parser\(\s*['"]([a-zA-Z0-9_\-]+)['"](?:.*?help\s*=\s*['"]([^'"]+)['"])?/);
          if (subparserMatch) {
            const subcmd = subparserMatch[1];
            const help = subparserMatch[2] || `Execute subcommand ${subcmd}`;
            nodes.push(
              buildSourceNode({
                kind: 'cli_command',
                label: `CLI Subcommand: ${subcmd}`,
                properties: { command: subcmd, help, framework: 'argparse' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          // Python: click
          const clickCmd = trimmed.match(/@click\.(?:command|group)\((?:name\s*=\s*)?['"]?([a-zA-Z0-9_\-]+)?['"]?\)/);
          if (clickCmd) {
            const cmdName = clickCmd[1] || 'command';
            nodes.push(
              buildSourceNode({
                kind: 'cli_command',
                label: `Click Command: ${cmdName}`,
                properties: { command: cmdName, framework: 'click' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          const clickOpt = trimmed.match(/@click\.option\(\s*['"](-+[a-zA-Z0-9_\-]+)['"](?:\s*,\s*['"](-+[a-zA-Z0-9_\-]+)['"])?(?:.*?help\s*=\s*['"]([^'"]+)['"])?/);
          if (clickOpt) {
            const flag = clickOpt[2] || clickOpt[1];
            const help = clickOpt[3] || 'Click CLI option';
            nodes.push(
              buildSourceNode({
                kind: 'cli_option',
                label: `Click Option: ${flag}`,
                properties: { flag, help, framework: 'click' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          // Go: cobra
          const cobraCmd = trimmed.match(/Use:\s*["']([a-zA-Z0-9_\-]+)["']/);
          if (cobraCmd) {
            nodes.push(
              buildSourceNode({
                kind: 'cli_command',
                label: `Cobra Command: ${cobraCmd[1]}`,
                properties: { command: cobraCmd[1], framework: 'cobra' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          // 3. Processing Pipelines & Core Functions
          const pyFunc = trimmed.match(/^(?:async\s+)?def\s+([a-zA-Z0-9_]+)\s*\((.*?)\)/);
          if (pyFunc) {
            const funcName = pyFunc[1];
            const isPipeline = /generate|render|process|stitch|synthesize|transcribe|compose|audio|video|clip|subtitle|tts|align|download|upload|convert|export|encode|mux/i.test(funcName);
            nodes.push(
              buildSourceNode({
                kind: isPipeline ? 'pipeline_stage' : 'function_definition',
                label: `${isPipeline ? 'Pipeline Stage' : 'Function'}: ${funcName}`,
                properties: {
                  name: funcName,
                  params: pyFunc[2] || '',
                  type: isPipeline ? 'media_pipeline_stage' : 'core_function'
                },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          const pyClass = trimmed.match(/^class\s+([a-zA-Z0-9_]+)(?:\((.*?)\))?\s*:/);
          if (pyClass) {
            nodes.push(
              buildSourceNode({
                kind: 'class_definition',
                label: `Class: ${pyClass[1]}`,
                properties: { name: pyClass[1], bases: pyClass[2] || '' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          // 4. External Integrations & APIs
          if (/OpenAI\(|openai\.|client\.chat\.completions/.test(trimmed)) {
            nodes.push(
              buildSourceNode({
                kind: 'external_integration',
                label: 'Integration: OpenAI API',
                properties: { service: 'OpenAI API', sdk: 'openai', description: 'OpenAI LLM & text generation' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          if (/ElevenLabs\(|elevenlabs\.|text_to_speech/.test(trimmed)) {
            nodes.push(
              buildSourceNode({
                kind: 'external_integration',
                label: 'Integration: ElevenLabs TTS',
                properties: { service: 'ElevenLabs API', sdk: 'elevenlabs', description: 'ElevenLabs text-to-speech synthesis' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          if (/whisper\.load_model|transcribe/.test(trimmed)) {
            nodes.push(
              buildSourceNode({
                kind: 'external_integration',
                label: 'Integration: Whisper AI',
                properties: { service: 'Whisper AI', sdk: 'whisper', description: 'Speech-to-text audio subtitle transcription' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          if (/ffmpeg\.(?:input|output|run)|subprocess\.(?:run|Popen|call)\(.*ffmpeg/i.test(trimmed)) {
            nodes.push(
              buildSourceNode({
                kind: 'subprocess_call',
                label: 'Pipeline Tool: FFmpeg',
                properties: { service: 'FFmpeg Processing Engine', command: 'ffmpeg', description: 'FFmpeg audio/video muxing and rendering' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }

          // 5. Environment Variables & Configuration
          const envMatch = trimmed.match(/(?:os\.(?:environ\.get|getenv)\(['"]([a-zA-Z0-9_]+)['"]\)|os\.environ\[['"]([a-zA-Z0-9_]+)['"]\]|process\.env\.([a-zA-Z0-9_]+)|os\.Getenv\(["']([a-zA-Z0-9_]+)["']\))/);
          if (envMatch) {
            const varName = envMatch[1] || envMatch[2] || envMatch[3] || envMatch[4];
            nodes.push(
              buildSourceNode({
                kind: 'config_env_var',
                label: `Config: ${varName}`,
                properties: { varName, description: 'Runtime configuration parameter' },
                filePath: relPath,
                startLine: lineNum,
                snippet: trimmed,
                sha256: fileSha256
              })
            );
          }
        });
      }
    }

    // Deduplicate nodes by id
    const uniqueMap = new Map<string, StaticFallbackNode>();
    for (const n of nodes) {
      if (!uniqueMap.has(n.id)) {
        uniqueMap.set(n.id, n);
      }
    }
    const deduplicatedNodes = Array.from(uniqueMap.values());

    const bundle = buildRawEvidenceBundle(
      deduplicatedNodes,
      { path: originalSafePath, format: 'source_archive' },
      ['Polyglot static analysis performed over source repository']
    );

    fs.mkdirSync(path.dirname(evidenceOutputFile), { recursive: true });
    fs.writeFileSync(evidenceOutputFile, JSON.stringify(bundle, null, 2), 'utf8');

    return {
      rawEvidenceFile: evidenceOutputFile,
      summary: {
        engine: 'PolyglotSourceStaticAnalyzer',
        nodesExtracted: deduplicatedNodes.length,
        filesAnalyzed: fileList.length
      },
      coverage: {
        nodes: deduplicatedNodes.length,
        files: fileList.length
      },
      warnings
    };
  }

  private safeExtractArchive(archivePath: string, destDir: string): void {
    const fd = fs.openSync(archivePath, 'r');
    try {
      const stats = fs.statSync(archivePath);
      const fileSize = stats.size;

      // Find EOCD for ZIP
      const searchLen = Math.min(fileSize, 65557);
      const eocdBuf = Buffer.alloc(searchLen);
      fs.readSync(fd, eocdBuf, 0, searchLen, fileSize - searchLen);

      let eocdOffset = -1;
      for (let i = searchLen - 22; i >= 0; i--) {
        if (eocdBuf.readUInt32LE(i) === 0x06054b50) {
          eocdOffset = fileSize - searchLen + i;
          break;
        }
      }

      if (eocdOffset !== -1) {
        // Safe extraction of ZIP
        const eocdData = Buffer.alloc(22);
        fs.readSync(fd, eocdData, 0, 22, eocdOffset);
        const totalEntries = eocdData.readUInt16LE(10);
        const centralDirSize = eocdData.readUInt32LE(12);
        const centralDirOffset = eocdData.readUInt32LE(16);

        const cdBuf = Buffer.alloc(centralDirSize);
        fs.readSync(fd, cdBuf, 0, centralDirSize, centralDirOffset);

        let offset = 0;
        for (let i = 0; i < totalEntries; i++) {
          if (offset + 46 > centralDirSize) break;
          if (cdBuf.readUInt32LE(offset) !== 0x02014b50) break;

          const method = cdBuf.readUInt16LE(offset + 10);
          const compSize = cdBuf.readUInt32LE(offset + 20);
          const uncompSize = cdBuf.readUInt32LE(offset + 24);
          const nameLen = cdBuf.readUInt16LE(offset + 28);
          const extraLen = cdBuf.readUInt16LE(offset + 30);
          const commentLen = cdBuf.readUInt16LE(offset + 32);
          const localHeaderOffset = cdBuf.readUInt32LE(offset + 42);

          const fileName = cdBuf.toString('utf8', offset + 46, offset + 46 + nameLen);
          offset += 46 + nameLen + extraLen + commentLen;

          if (ArchiveInspector.isMaliciousPath(fileName)) continue;
          if (fileName.endsWith('/')) {
            fs.mkdirSync(path.join(destDir, fileName), { recursive: true });
            continue;
          }

          // Read local header
          const localHeader = Buffer.alloc(30);
          fs.readSync(fd, localHeader, 0, 30, localHeaderOffset);
          const locNameLen = localHeader.readUInt16LE(26);
          const locExtraLen = localHeader.readUInt16LE(28);
          const dataOffset = localHeaderOffset + 30 + locNameLen + locExtraLen;

          const compData = Buffer.alloc(compSize);
          fs.readSync(fd, compData, 0, compSize, dataOffset);

          let uncompData: Buffer;
          if (method === 0) {
            uncompData = compData;
          } else if (method === 8) {
            const zlib = require('node:zlib');
            try {
              uncompData = zlib.inflateRawSync(compData);
            } catch {
              continue;
            }
          } else {
            continue;
          }

          const targetFile = path.join(destDir, fileName);
          fs.mkdirSync(path.dirname(targetFile), { recursive: true });
          fs.writeFileSync(targetFile, uncompData);
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  }
}
