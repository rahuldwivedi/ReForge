import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  InstallerUnpackAdapter,
  InstallerDetectionType
} from './installer-unpack.adapter.js';
import * as workerIsolation from './worker-isolation.js';

vi.mock('./worker-isolation.js', async () => {
  const actual = await vi.importActual<typeof workerIsolation>('./worker-isolation.js');
  return {
    ...actual,
    executeIsolatedWorker: vi.fn(),
    createJobScratchDir: vi.fn((root, jobId) => {
      const p = path.join(root, jobId);
      fs.mkdirSync(p, { recursive: true });
      return p;
    }),
    removeJobScratchDir: vi.fn((p) => {
      try {
        if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
      } catch {}
    })
  };
});

describe('InstallerUnpackAdapter', () => {
  let adapter: InstallerUnpackAdapter;
  const mockExecute = vi.mocked(workerIsolation.executeIsolatedWorker);
  const mockRemoveScratch = vi.mocked(workerIsolation.removeJobScratchDir);

  const fixtureDir = path.join('/tmp', 'reforge-installer-spec');

  beforeEach(() => {
    vi.clearAllMocks();
    fs.mkdirSync(fixtureDir, { recursive: true });
    adapter = new InstallerUnpackAdapter();
  });

  afterEach(() => {
    try {
      if (fs.existsSync(fixtureDir)) {
        fs.rmSync(fixtureDir, { recursive: true, force: true });
      }
    } catch {}
  });

  describe('Installer Signature Detection (First 4KB)', () => {
    it('detects Inno Setup installer signature', () => {
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('Inno Setup Setup Data (5.5.0)', 100, 'ascii');

      const detection = adapter.detectSignature(header);
      expect(detection).toBe(InstallerDetectionType.INNO_SETUP);
    });

    it('detects NSIS installer signature', () => {
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('NullsoftInst', 200, 'ascii');

      const detection = adapter.detectSignature(header);
      expect(detection).toBe(InstallerDetectionType.NSIS);
    });

    it('detects 7z self-extracting / WiX signature', () => {
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      // 7z signature: 37 7A BC AF 27 1C
      Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]).copy(header, 300);

      const detection = adapter.detectSignature(header);
      expect(detection).toBe(InstallerDetectionType.SEVEN_ZIP);
    });

    it('detects Debian package signature', () => {
      const header = Buffer.alloc(4096);
      header.write('!<arch>\ndebian-binary   ', 0, 'ascii');

      const detection = adapter.detectSignature(header);
      expect(detection).toBe(InstallerDetectionType.DEBIAN_PACKAGE);
    });

    it('returns null for standard non-installer PE executable', () => {
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('PE\0\0', 0x80, 'ascii');

      const detection = adapter.detectSignature(header);
      expect(detection).toBeNull();
    });
  });

  describe('Unpacking Execution & CLI Tool Dispatch', () => {
    it('invokes innoextract for Inno Setup packages', async () => {
      const testFile = path.join(fixtureDir, 'inno_test.exe');
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('Inno Setup Setup Data', 50, 'ascii');
      fs.writeFileSync(testFile, header);

      mockExecute.mockImplementation(async (opts) => {
        const scratchDir = opts.args[3] ? opts.args[2] : path.join(fixtureDir, 'scratch-inno');
        fs.mkdirSync(scratchDir, { recursive: true });
        fs.writeFileSync(path.join(scratchDir, 'app.exe'), Buffer.alloc(1024));
        return { stdout: 'Done', stderr: '', exitCode: 0 };
      });

      const res = await adapter.unpack({
        filePath: testFile,
        jobId: 'job-inno-1',
        scratchRoot: path.join(fixtureDir, 'scratch')
      });

      expect(res.isInstaller).toBe(true);
      expect(res.installerType).toBe(InstallerDetectionType.INNO_SETUP);
      expect(mockExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'innoextract',
          args: expect.arrayContaining(['-e', '-d', expect.stringContaining('job-inno-1'), testFile]),
          timeoutMs: 10000
        })
      );
      expect(res.files.length).toBeGreaterThan(0);
      expect(res.primaryBinary?.relativePath).toBe('app.exe');
    });

    it('invokes 7z for NSIS / 7z installers', async () => {
      const testFile = path.join(fixtureDir, 'nsis_test.exe');
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('NullsoftInst', 150, 'ascii');
      fs.writeFileSync(testFile, header);

      mockExecute.mockImplementation(async (opts) => {
        // -o<scratchDir>
        const outArg = opts.args.find((a: string) => a.startsWith('-o'));
        const scratchDir = outArg ? outArg.slice(2) : path.join(fixtureDir, 'scratch-nsis');
        fs.mkdirSync(scratchDir, { recursive: true });
        fs.writeFileSync(path.join(scratchDir, 'audio_engine.dll'), Buffer.alloc(2048));
        fs.writeFileSync(path.join(scratchDir, 'main.exe'), Buffer.alloc(4096));
        return { stdout: 'Everything is Ok', stderr: '', exitCode: 0 };
      });

      const res = await adapter.unpack({
        filePath: testFile,
        jobId: 'job-nsis-1',
        scratchRoot: path.join(fixtureDir, 'scratch')
      });

      expect(res.isInstaller).toBe(true);
      expect(res.installerType).toBe(InstallerDetectionType.NSIS);
      expect(mockExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          command: '7z',
          args: expect.arrayContaining(['x', expect.stringContaining('-o'), testFile, '-y']),
          timeoutMs: 10000
        })
      );
      expect(res.primaryBinary?.relativePath).toBe('main.exe');
    });

    it('returns isInstaller=false without CLI invocation for non-installers', async () => {
      const testFile = path.join(fixtureDir, 'regular.exe');
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      fs.writeFileSync(testFile, header);

      const res = await adapter.unpack({
        filePath: testFile,
        jobId: 'job-regular-1',
        scratchRoot: path.join(fixtureDir, 'scratch')
      });

      expect(res.isInstaller).toBe(false);
      expect(mockExecute).not.toHaveBeenCalled();
    });
  });

  describe('Decompression Bomb Protection & Resource Bounds', () => {
    it('throws error when file count exceeds 5,000 files', async () => {
      const testFile = path.join(fixtureDir, 'bomb_count.exe');
      const header = Buffer.alloc(4096);
      header.write('NullsoftInst', 150, 'ascii');
      fs.writeFileSync(testFile, header);

      mockExecute.mockImplementation(async (opts) => {
        const outArg = opts.args.find((a: string) => a.startsWith('-o'));
        const scratchDir = outArg ? outArg.slice(2) : path.join(fixtureDir, 'scratch-bomb');
        fs.mkdirSync(scratchDir, { recursive: true });
        for (let i = 0; i < 5001; i++) {
          fs.writeFileSync(path.join(scratchDir, `f_${i}.tmp`), 'x');
        }
        return { stdout: 'Ok', stderr: '', exitCode: 0 };
      });

      await expect(
        adapter.unpack({
          filePath: testFile,
          jobId: 'job-bomb-count',
          scratchRoot: path.join(fixtureDir, 'scratch')
        })
      ).rejects.toThrow(/Decompression bomb detected: file count exceeds 5000/);

      expect(mockRemoveScratch).toHaveBeenCalled();
    });

    it('throws error when total uncompressed size exceeds 350 MB', async () => {
      const testFile = path.join(fixtureDir, 'bomb_size.exe');
      const header = Buffer.alloc(4096);
      header.write('NullsoftInst', 150, 'ascii');
      fs.writeFileSync(testFile, header);

      // Create a sparse file or mock stat
      mockExecute.mockImplementation(async (opts) => {
        const outArg = opts.args.find((a: string) => a.startsWith('-o'));
        const scratchDir = outArg ? outArg.slice(2) : path.join(fixtureDir, 'scratch-bomb');
        fs.mkdirSync(scratchDir, { recursive: true });
        // Use truncateSync to create a 351MB sparse file without allocating actual disk blocks
        const bigFile = path.join(scratchDir, 'huge.bin');
        const fd = fs.openSync(bigFile, 'w');
        fs.ftruncateSync(fd, 351 * 1024 * 1024);
        fs.closeSync(fd);
        return { stdout: 'Ok', stderr: '', exitCode: 0 };
      });

      await expect(
        adapter.unpack({
          filePath: testFile,
          jobId: 'job-bomb-size',
          scratchRoot: path.join(fixtureDir, 'scratch')
        })
      ).rejects.toThrow(/Decompression bomb detected: uncompressed size exceeds 350MB/);

      expect(mockRemoveScratch).toHaveBeenCalled();
    });

    it('handles process timeouts gracefully and purges scratch space', async () => {
      const testFile = path.join(fixtureDir, 'timeout.exe');
      const header = Buffer.alloc(4096);
      header.write('Inno Setup Setup Data', 50, 'ascii');
      fs.writeFileSync(testFile, header);

      mockExecute.mockRejectedValueOnce(new Error('Worker execution timed out after 10000ms'));

      await expect(
        adapter.unpack({
          filePath: testFile,
          jobId: 'job-timeout-1',
          scratchRoot: path.join(fixtureDir, 'scratch')
        })
      ).rejects.toThrow(/timed out/);

      expect(mockRemoveScratch).toHaveBeenCalled();
    });
  });

  describe('Nested Sub-Archive Unpacking (Subphase 12.5)', () => {
    it('discovers and unpacks nested $PLUGINSDIR/app-64.7z to isolate app.asar and companion binaries', async () => {
      const testFile = path.join(fixtureDir, 'nsis_electron_installer.exe');
      const header = Buffer.alloc(4096);
      header.write('MZ', 0, 'ascii');
      header.write('NullsoftInst', 150, 'ascii');
      fs.writeFileSync(testFile, header);

      // Mock first 7z call extracting $PLUGINSDIR/app-64.7z, and second 7z call extracting inner app.asar & native helper
      mockExecute.mockImplementation(async (opts) => {
        const outArg = opts.args.find((a: string) => a.startsWith('-o'));
        const scratchDir = outArg ? outArg.slice(2) : path.join(fixtureDir, 'scratch-nested');
        fs.mkdirSync(scratchDir, { recursive: true });

        // If target is the main installer:
        if (opts.args.includes(testFile)) {
          const pluginsDir = path.join(scratchDir, '$PLUGINSDIR');
          fs.mkdirSync(pluginsDir, { recursive: true });
          fs.writeFileSync(path.join(pluginsDir, 'app-64.7z'), Buffer.alloc(1024));
          fs.writeFileSync(path.join(scratchDir, 'Uninstall.exe'), Buffer.alloc(512));
        } else {
          // Nested 7z extraction of app-64.7z
          const resourcesDir = path.join(scratchDir, 'resources');
          fs.mkdirSync(resourcesDir, { recursive: true });
          fs.writeFileSync(path.join(resourcesDir, 'app.asar'), Buffer.alloc(2048));
          fs.writeFileSync(path.join(resourcesDir, 'AlteredRTMorphClient.exe'), Buffer.alloc(4096));
        }

        return { stdout: 'Everything is Ok', stderr: '', exitCode: 0 };
      });

      const res = await adapter.unpack({
        filePath: testFile,
        jobId: 'job-nested-1',
        scratchRoot: path.join(fixtureDir, 'scratch')
      });

      expect(res.isInstaller).toBe(true);
      expect(mockExecute).toHaveBeenCalledTimes(2);
      expect(res.primaryBinary?.detectedFormat).toBe('electron_asar');
      expect(res.primaryBinary?.relativePath).toContain('app.asar');
      expect(res.companionBinaries).toBeDefined();
      expect(res.companionBinaries?.length).toBeGreaterThan(0);
      expect(res.companionBinaries?.some((c) => c.relativePath.includes('AlteredRTMorphClient.exe'))).toBe(true);
    });
  });

  describe('Zero-Retention Cleanup', () => {
    it('purges scratch space when cleanupScratch is invoked', () => {
      adapter.cleanupScratch('/tmp/reforge-scratch/job-123');
      expect(mockRemoveScratch).toHaveBeenCalledWith('/tmp/reforge-scratch/job-123');
    });
  });
});
