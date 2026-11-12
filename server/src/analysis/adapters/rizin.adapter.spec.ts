import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { RizinAdapter, RizinAnalysisResult } from './rizin.adapter.js';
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
    removeJobScratchDir: vi.fn()
  };
});

describe('RizinAdapter', () => {
  let adapter: RizinAdapter;
  const mockExecute = vi.mocked(workerIsolation.executeIsolatedWorker);
  const fixtureDir = path.join('/tmp', 'reforge-rizin-spec');

  beforeEach(() => {
    vi.clearAllMocks();
    fs.mkdirSync(fixtureDir, { recursive: true });
    adapter = new RizinAdapter();
  });

  afterEach(() => {
    try {
      if (fs.existsSync(fixtureDir)) {
        fs.rmSync(fixtureDir, { recursive: true, force: true });
      }
    } catch {}
  });

  describe('Preflight CLI Availability Check', () => {
    it('returns ready=true when rz-bin -v succeeds', async () => {
      mockExecute.mockResolvedValueOnce({
        stdout: 'rizin 0.7.2 @ linux-x86-64',
        stderr: '',
        exitCode: 0
      });

      const res = await adapter.preflight();
      expect(res.ready).toBe(true);
      expect(res.version).toBe('0.7.2');
    });

    it('returns ready=false when rz-bin CLI is missing or errors', async () => {
      mockExecute.mockRejectedValueOnce(new Error('ENOENT: rz-bin not found'));

      const res = await adapter.preflight();
      expect(res.ready).toBe(false);
      expect(res.version).toBe('unavailable');
    });
  });

  describe('Format Support', () => {
    it('supports windows_pe, debian_package, and macos_dmg', () => {
      expect(adapter.supports({ kind: 'windows_pe' })).toBe(true);
      expect(adapter.supports({ kind: 'debian_package' })).toBe(true);
      expect(adapter.supports({ kind: 'macos_dmg' })).toBe(true);
      expect(adapter.supports({ kind: 'android_apk' })).toBe(false);
      expect(adapter.supports({ kind: 'electron_asar' })).toBe(false);
    });
  });

  describe('Static Triage Extraction (-I, -E, -i, -z)', () => {
    const rawInfoFixture = {
      bin: {
        arch: 'x86',
        bits: 64,
        bintype: 'pe',
        compiler: 'msvc',
        subsys: 'Windows GUI',
        pic: true,
        nx: true
      }
    };

    const rawExportsFixture = [
      {
        name: '?InitAudioEngine@AudioDSP@@QEAAXXZ',
        demangled: 'AudioDSP::InitAudioEngine(void)',
        flagname: 'sym.AudioDSP_InitAudioEngine',
        vaddr: 4198400,
        size: 64
      },
      {
        name: '?ProcessBuffer@AudioDSP@@QEAAXPEAMH@Z',
        demangled: 'AudioDSP::ProcessBuffer(float*, int)',
        flagname: 'sym.AudioDSP_ProcessBuffer',
        vaddr: 4198500,
        size: 128
      },
      {
        name: '?LoadPreset@PresetManager@@QEAA_NPEBD@Z',
        demangled: 'PresetManager::LoadPreset(char const*)',
        flagname: 'sym.PresetManager_LoadPreset',
        vaddr: 4200000,
        size: 96
      }
    ];

    const rawImportsFixture = [
      { name: 'CoCreateInstance', lib: 'ole32.dll' },
      { name: 'IAudioClient_Initialize', lib: 'mmdevapi.dll' },
      { name: 'DirectSoundCreate8', lib: 'dsound.dll' },
      { name: 'sqlite3_open_v2', lib: 'sqlite3.dll' },
      { name: 'WSAStartup', lib: 'ws2_32.dll' },
      { name: 'CryptAcquireContextW', lib: 'advapi32.dll' }
    ];

    const rawStringsFixture = [
      { string: 'https://api.reforge.ai/v1/auth/login', section: '.rdata', type: 'ascii' },
      { string: '/v1/dsp/pipeline/config', section: '.rdata', type: 'ascii' },
      { string: 'Microsoft Visual C++ Runtime Library', section: '.data', type: 'ascii' }, // boilerplate
      { string: 'Runtime Error!', section: '.data', type: 'ascii' }, // boilerplate
      { string: 'sample_rate_hz', section: '.rdata', type: 'ascii' }
    ];

    it('extracts structured Rizin triage and demangles C++ class hierarchies', async () => {
      const dummyExe = path.join(fixtureDir, 'test_app.exe');
      fs.writeFileSync(dummyExe, Buffer.alloc(1024));

      // Mock the 4 rz-bin invocations: -I, -E, -i, -z
      mockExecute
        .mockResolvedValueOnce({ stdout: JSON.stringify(rawInfoFixture), stderr: '', exitCode: 0 })
        .mockResolvedValueOnce({ stdout: JSON.stringify(rawExportsFixture), stderr: '', exitCode: 0 })
        .mockResolvedValueOnce({ stdout: JSON.stringify(rawImportsFixture), stderr: '', exitCode: 0 })
        .mockResolvedValueOnce({ stdout: JSON.stringify(rawStringsFixture), stderr: '', exitCode: 0 });

      const res = await adapter.analyze({
        safePath: dummyExe,
        jobId: 'job-rz-1'
      });

      expect(fs.existsSync(res.rawEvidenceFile)).toBe(true);
      const evidence = JSON.parse(fs.readFileSync(res.rawEvidenceFile, 'utf8'));

      const rzResult: RizinAnalysisResult = evidence.records[0].rizin_result;
      expect(rzResult).toBeDefined();

      // Compiler & architecture
      expect(rzResult.compiler).toBe('msvc');
      expect(rzResult.bits).toBe(64);
      expect(rzResult.isAslrEnabled).toBe(true);
      expect(rzResult.isDepEnabled).toBe(true);

      // Demangled C++ class hierarchies
      expect(rzResult.classes).toHaveLength(2);
      const audioClass = rzResult.classes.find((c) => c.className === 'AudioDSP');
      expect(audioClass).toBeDefined();
      expect(audioClass?.methods).toContain('InitAudioEngine');
      expect(audioClass?.methods).toContain('ProcessBuffer');

      const presetClass = rzResult.classes.find((c) => c.className === 'PresetManager');
      expect(presetClass).toBeDefined();
      expect(presetClass?.methods).toContain('LoadPreset');

      // Library bindings categorized
      expect(rzResult.libraryBindings.audio).toContain('mmdevapi.dll');
      expect(rzResult.libraryBindings.audio).toContain('dsound.dll');
      expect(rzResult.libraryBindings.db).toContain('sqlite3.dll');
      expect(rzResult.libraryBindings.network).toContain('ws2_32.dll');

      // String filtering: contains authentic endpoints, excludes MSVC boilerplate
      expect(rzResult.strings).toContain('https://api.reforge.ai/v1/auth/login');
      expect(rzResult.strings).toContain('/v1/dsp/pipeline/config');
      expect(rzResult.strings).toContain('sample_rate_hz');
      expect(rzResult.strings).not.toContain('Microsoft Visual C++ Runtime Library');
      expect(rzResult.strings).not.toContain('Runtime Error!');
    });

    it('falls back gracefully to static PE parser if rz-bin execution fails', async () => {
      const dummyExe = path.join(fixtureDir, 'fallback_app.exe');
      // Create minimal PE header
      const peBuf = Buffer.alloc(1024);
      peBuf[0] = 0x4d; // 'M'
      peBuf[1] = 0x5a; // 'Z'
      peBuf.writeUInt32LE(0x80, 0x3c); // e_lfanew
      peBuf.write('PE\0\0', 0x80, 'ascii');
      fs.writeFileSync(dummyExe, peBuf);

      // Force rz-bin error
      mockExecute.mockRejectedValueOnce(new Error('rz-bin command failed: not found'));

      const res = await adapter.analyze({
        safePath: dummyExe,
        jobId: 'job-rz-fallback'
      });

      expect(fs.existsSync(res.rawEvidenceFile)).toBe(true);
      expect(res.warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('Rizin CLI unavailable; degraded to static fallback')])
      );
    });
  });
});
