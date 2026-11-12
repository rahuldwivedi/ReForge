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
  DEBIAN_PACKAGE = 'debian_package',
  ZIP_ARCHIVE = 'zip_archive'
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
  companionBinaries?: ExtractedFileItem[];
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
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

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

    // 6. Generic ZIP Archive (containing potential binaries or nested payloads)
    if (slice.subarray(0, 4).equals(ZIP_MAGIC)) {
      return InstallerDetectionType.ZIP_ARCHIVE;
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
        installerType === InstallerDetectionType.WIX ||
        installerType === InstallerDetectionType.ZIP_ARCHIVE
      ) {
        this.logger.log(`Unpacking NSIS/7z/WiX/ZIP package with 7z: ${filePath}`);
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
      }

      // Unpack any nested sub-archives (e.g. electron-builder $PLUGINSDIR/app-64.7z or debian data.tar)
      await this.unpackNestedSubArchives(scratchDir, timeoutMs, signal);

      // Catalog extracted files & enforce bomb protection
      const catalog = this.catalogExtractedFiles(scratchDir);

      return {
        isInstaller: true,
        installerType,
        scratchDir,
        files: catalog.files,
        primaryBinary: catalog.primaryBinary,
        companionBinaries: catalog.companionBinaries,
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
    companionBinaries?: ExtractedFileItem[];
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

    // Identify primary binary & companion binaries
    const primaryBinary = this.identifyPrimaryBinary(files);
    const companionBinaries = this.identifyCompanionBinaries(files, primaryBinary);

    return { files, primaryBinary, companionBinaries };
  }

  /**
   * Recursively discovers and unpacks nested sub-archives (e.g., $PLUGINSDIR/app-64.7z, data.tar).
   */
  private async unpackNestedSubArchives(
    scratchDir: string,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<void> {
    const candidateSubArchives: string[] = [];
    const findArchives = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          findArchives(full);
        } else if (entry.isFile()) {
          const lower = entry.name.toLowerCase();
          if (
            lower.endsWith('.7z') ||
            lower.startsWith('data.tar') ||
            lower.endsWith('.tar.gz') ||
            lower.endsWith('.tar.xz')
          ) {
            candidateSubArchives.push(full);
          }
        }
      }
    };

    findArchives(scratchDir);

    for (const archivePath of candidateSubArchives) {
      this.logger.log(`Unpacking nested sub-archive: ${archivePath}`);
      try {
        if (archivePath.includes('data.tar')) {
          await executeIsolatedWorker({
            command: 'tar',
            args: ['-xf', archivePath, '-C', scratchDir],
            timeoutMs,
            signal
          });
        } else {
          await executeIsolatedWorker({
            command: '7z',
            args: ['x', `-o${scratchDir}`, archivePath, '-y'],
            timeoutMs,
            signal
          });
        }
      } catch (err: any) {
        this.logger.warn(`Failed to unpack nested sub-archive ${archivePath}: ${err.message}`);
      }
    }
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

    // Magic bytes check for extensionless Linux ELF or PE binaries
    try {
      const fd = fs.openSync(filePath, 'r');
      const magicBuf = Buffer.alloc(4);
      try {
        fs.readSync(fd, magicBuf, 0, 4, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (magicBuf[0] === 0x7f && magicBuf[1] === 0x45 && magicBuf[2] === 0x4c && magicBuf[3] === 0x46) {
        return 'linux_elf';
      }
      if (magicBuf[0] === 0x4d && magicBuf[1] === 0x5a) {
        return 'windows_pe';
      }
    } catch {}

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

    // 1. If an Electron ASAR bundle is present, it contains authentic application logic & UI
    const asarFile = files.find((f) => f.detectedFormat === 'electron_asar');
    if (asarFile) return asarFile;

    // 2. Prioritize Linux ELF executable
    const elfFiles = files.filter((f) => f.detectedFormat === 'linux_elf');
    const nonExcludedElf = elfFiles.filter((f) => !isExcluded(path.basename(f.relativePath)));
    if (nonExcludedElf.length > 0) {
      return nonExcludedElf.sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
    }
    if (elfFiles.length > 0) {
      return elfFiles.sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
    }

    // 3. Prioritize main non-uninstaller executable .exe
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

    // Default to largest binary
    return files.slice().sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
  }

  /**
   * Identifies companion native binaries (engines, helper utilities, libraries) excluding uninstallers.
   */
  private identifyCompanionBinaries(
    files: ExtractedFileItem[],
    primaryBinary?: ExtractedFileItem
  ): ExtractedFileItem[] {
    return files.filter(
      (f) =>
        f.absolutePath !== primaryBinary?.absolutePath &&
        (f.detectedFormat === 'windows_pe' || f.detectedFormat === 'linux_elf' || f.detectedFormat === 'electron_asar') &&
        !f.relativePath.toLowerCase().includes('uninstall') &&
        !f.relativePath.toLowerCase().includes('unins')
    );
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
