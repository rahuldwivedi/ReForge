import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  executeIsolatedWorker,
  createJobScratchDir,
  removeJobScratchDir
} from './worker-isolation.js';

export enum InstallerDetectionType {
  INNO_SETUP = 'inno_setup',
  NSIS = 'nsis',
  SEVEN_ZIP = 'seven_zip',
  WIX = 'wix',
  DEBIAN_PACKAGE = 'debian_package'
}

export interface ExtractedFileItem {
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  detectedFormat: string;
}

export interface InstallerUnpackResult {
  isInstaller: boolean;
  installerType?: InstallerDetectionType;
  scratchDir?: string;
  files: ExtractedFileItem[];
  primaryBinary?: ExtractedFileItem;
  warnings: string[];
}

export interface UnpackOptions {
  filePath: string;
  jobId: string;
  scratchRoot?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const MAX_UNPACK_FILES = 5000;
const MAX_UNPACK_BYTES = 350 * 1024 * 1024; // 350 MB
const DEFAULT_TIMEOUT_MS = 10000; // 10s

// Signatures
const SEVEN_ZIP_MAGIC = Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
const AR_MAGIC = Buffer.from('!<arch>\n');

@Injectable()
export class InstallerUnpackAdapter {
  private readonly logger = new Logger(InstallerUnpackAdapter.name);

  /**
   * Inspects the first 4KB of a binary to detect known installer and sub-archive formats.
   */
  detectSignature(buffer: Buffer): InstallerDetectionType | null {
    if (!buffer || buffer.length === 0) return null;

    const slice = buffer.subarray(0, 4096);
    const sliceStr = slice.toString('latin1');

    // 1. Inno Setup: contains 'Inno Setup Setup Data'
    if (sliceStr.includes('Inno Setup Setup Data') || sliceStr.includes('Inno Setup')) {
      return InstallerDetectionType.INNO_SETUP;
    }

    // 2. NSIS: contains 'NullsoftInst'
    if (sliceStr.includes('NullsoftInst') || sliceStr.includes('Nullsoft.Inst')) {
      return InstallerDetectionType.NSIS;
    }

    // 3. WiX: contains 'WixBundle'
    if (sliceStr.includes('WixBundle')) {
      return InstallerDetectionType.WIX;
    }

    // 4. 7z archive or SFX header
    if (slice.indexOf(SEVEN_ZIP_MAGIC) !== -1) {
      return InstallerDetectionType.SEVEN_ZIP;
    }

    // 5. Debian Package: starts with '!<arch>\n' and contains 'debian-binary'
    if (slice.subarray(0, 8).equals(AR_MAGIC) && sliceStr.includes('debian-binary')) {
      return InstallerDetectionType.DEBIAN_PACKAGE;
    }

    return null;
  }

  /**
   * Safely unwraps an installer package into an ephemeral scratch workspace.
   */
  async unpack(options: UnpackOptions): Promise<InstallerUnpackResult> {
    const {
      filePath,
      jobId,
      scratchRoot = '/tmp/reforge-scratch',
      timeoutMs = DEFAULT_TIMEOUT_MS,
      signal
    } = options;

    const warnings: string[] = [];

    if (!fs.existsSync(filePath)) {
      throw new Error(`Target file does not exist: ${filePath}`);
    }

    // Read first 4KB
    const fd = fs.openSync(filePath, 'r');
    const headerBuf = Buffer.alloc(4096);
    try {
      fs.readSync(fd, headerBuf, 0, 4096, 0);
    } finally {
      fs.closeSync(fd);
    }

    const installerType = this.detectSignature(headerBuf);
    if (!installerType) {
      return {
        isInstaller: false,
        files: [],
        warnings
      };
    }

    const scratchDir = createJobScratchDir(scratchRoot, jobId);

    try {
      if (installerType === InstallerDetectionType.INNO_SETUP) {
        this.logger.log(`Unpacking Inno Setup installer: ${filePath}`);
        await executeIsolatedWorker({
          command: 'innoextract',
          args: ['-e', '-d', scratchDir, filePath],
          timeoutMs,
          signal
        });
      } else if (
        installerType === InstallerDetectionType.NSIS ||
        installerType === InstallerDetectionType.SEVEN_ZIP ||
        installerType === InstallerDetectionType.WIX
      ) {
        this.logger.log(`Unpacking NSIS/7z/WiX installer with 7z: ${filePath}`);
        await executeIsolatedWorker({
          command: '7z',
          args: ['x', `-o${scratchDir}`, filePath, '-y'],
          timeoutMs,
          signal
        });
      } else if (installerType === InstallerDetectionType.DEBIAN_PACKAGE) {
        this.logger.log(`Unpacking Debian package with 7z / ar: ${filePath}`);
        // 7z cleanly extracts debian packages and nested tar archives
        await executeIsolatedWorker({
          command: '7z',
          args: ['x', `-o${scratchDir}`, filePath, '-y'],
          timeoutMs,
          signal
        });

        // If data.tar / data.tar.xz / data.tar.gz extracted, unpack it into scratchDir
        const entries = fs.readdirSync(scratchDir);
        for (const entry of entries) {
          if (entry.startsWith('data.tar')) {
            const tarPath = path.join(scratchDir, entry);
            await executeIsolatedWorker({
              command: 'tar',
              args: ['-xf', tarPath, '-C', scratchDir],
              timeoutMs,
              signal
            });
            break;
          }
        }
      }

      // Catalog extracted files & enforce bomb protection
      const catalog = this.catalogExtractedFiles(scratchDir);

      return {
        isInstaller: true,
        installerType,
        scratchDir,
        files: catalog.files,
        primaryBinary: catalog.primaryBinary,
        warnings
      };
    } catch (err: any) {
      // Clean up scratch space immediately upon failure
      this.cleanupScratch(scratchDir);
      throw err;
    }
  }

  /**
   * Catalog extracted files and enforce decompression bomb limits:
   * Max 5,000 files, max 350 MB uncompressed.
   */
  private catalogExtractedFiles(scratchDir: string): {
    files: ExtractedFileItem[];
    primaryBinary?: ExtractedFileItem;
  } {
    const files: ExtractedFileItem[] = [];
    let totalBytes = 0;

    const walk = (currentDir: string) => {
      const items = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(currentDir, item.name);
        // Security: Prevent symlink escapes pointing outside scratch directory
        if (item.isSymbolicLink()) {
          try {
            const real = fs.realpathSync(fullPath);
            if (!real.startsWith(path.resolve(scratchDir))) {
              this.logger.warn(`Skipping untrusted symlink escaping scratch sandbox: ${fullPath} -> ${real}`);
              continue;
            }
          } catch {
            continue;
          }
        }

        if (item.isDirectory()) {
          walk(fullPath);
        } else if (item.isFile()) {
          const stats = fs.statSync(fullPath);
          totalBytes += stats.size;
          files.push({
            relativePath: path.relative(scratchDir, fullPath),
            absolutePath: fullPath,
            sizeBytes: stats.size,
            detectedFormat: this.detectExtractedFormat(fullPath)
          });

          if (files.length > MAX_UNPACK_FILES) {
            throw new Error(
              `Decompression bomb detected: file count exceeds ${MAX_UNPACK_FILES}`
            );
          }
          if (totalBytes > MAX_UNPACK_BYTES) {
            throw new Error(
              `Decompression bomb detected: uncompressed size exceeds 350MB (${Math.round(
                totalBytes / (1024 * 1024)
              )}MB)`
            );
          }
        }
      }
    };

    walk(scratchDir);

    // Identify primary binary
    const primaryBinary = this.identifyPrimaryBinary(files);

    return { files, primaryBinary };
  }

  /**
   * Classify file format of extracted asset.
   */
  private detectExtractedFormat(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.exe') return 'windows_pe';
    if (ext === '.dll') return 'windows_pe';
    if (ext === '.asar') return 'electron_asar';
    if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'javascript_bundle';
    if (ext === '.apk') return 'android_apk';
    if (ext === '.jar') return 'java_jar';
    if (ext === '.deb') return 'debian_package';
    if (ext === '.dmg') return 'macos_dmg';
    if (ext === '.json') return 'json_config';
    if (ext === '.xml') return 'xml_config';
    return 'unknown';
  }

  /**
   * Heuristic to isolate authentic main application binary from installer leftovers.
   */
  private identifyPrimaryBinary(files: ExtractedFileItem[]): ExtractedFileItem | undefined {
    const isExcluded = (name: string) => {
      const lower = name.toLowerCase();
      return (
        lower.includes('unins') ||
        lower.includes('uninstall') ||
        lower.includes('setup') ||
        lower.includes('helper') ||
        lower.includes('updater')
      );
    };

    // Prioritize main executable .exe
    const exeFiles = files.filter(
      (f) => f.detectedFormat === 'windows_pe' && f.relativePath.toLowerCase().endsWith('.exe')
    );

    const nonUninstallers = exeFiles.filter((f) => !isExcluded(path.basename(f.relativePath)));
    if (nonUninstallers.length > 0) {
      // Pick largest executable
      return nonUninstallers.sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
    }
    if (exeFiles.length > 0) {
      return exeFiles.sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
    }

    // Check for electron asar
    const asarFile = files.find((f) => f.detectedFormat === 'electron_asar');
    if (asarFile) return asarFile;

    // Default to largest binary
    return files.slice().sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
  }

  /**
   * Recursively purges scratch directory.
   */
  cleanupScratch(scratchDir: string): void {
    if (scratchDir) {
      removeJobScratchDir(scratchDir);
    }
  }
}
