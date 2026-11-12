import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DotNetDecompAdapter } from './dotnet-decomp.adapter.js';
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

describe('DotNetDecompAdapter', () => {
  let adapter: DotNetDecompAdapter;
  const mockExecute = vi.mocked(workerIsolation.executeIsolatedWorker);
  const fixtureDir = path.join('/tmp', 'reforge-dotnet-spec');

  beforeEach(() => {
    vi.clearAllMocks();
    fs.mkdirSync(fixtureDir, { recursive: true });
    adapter = new DotNetDecompAdapter();
  });

  afterEach(() => {
    try {
      if (fs.existsSync(fixtureDir)) {
        fs.rmSync(fixtureDir, { recursive: true, force: true });
      }
    } catch {}
  });

  function createPeBuffer(options: { is64Bit: boolean; hasClrHeader: boolean }): Buffer {
    const buf = Buffer.alloc(2048);
    // DOS Header
    buf[0] = 0x4d; // 'M'
    buf[1] = 0x5a; // 'Z'
    const peOffset = 0x80;
    buf.writeUInt32LE(peOffset, 0x3c);

    // PE Signature
    buf.write('PE\0\0', peOffset, 'ascii');

    // Optional Header begins at peOffset + 24
    const optHdrOffset = peOffset + 24;
    const magic = options.is64Bit ? 0x20b : 0x10b;
    buf.writeUInt16LE(magic, optHdrOffset);

    // Data Directories start at optHdrOffset + (is64Bit ? 112 : 96)
    const dataDirStart = optHdrOffset + (options.is64Bit ? 112 : 96);

    // Entry 14 is COM Descriptor (CLR header) -> offset dataDirStart + 14 * 8 = dataDirStart + 112
    const comEntryOffset = dataDirStart + 112;
    if (options.hasClrHeader) {
      buf.writeUInt32LE(0x2000, comEntryOffset); // VirtualAddress
      buf.writeUInt32LE(0x48, comEntryOffset + 4); // Size
    } else {
      buf.writeUInt32LE(0x0, comEntryOffset);
      buf.writeUInt32LE(0x0, comEntryOffset + 4);
    }

    return buf;
  }

  describe('PE Header .NET CLR Detection (IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR)', () => {
    it('detects .NET CLR assembly in 32-bit PE', () => {
      const peBuf = createPeBuffer({ is64Bit: false, hasClrHeader: true });
      expect(adapter.isDotNetAssembly(peBuf)).toBe(true);
    });

    it('detects .NET CLR assembly in 64-bit PE', () => {
      const peBuf = createPeBuffer({ is64Bit: true, hasClrHeader: true });
      expect(adapter.isDotNetAssembly(peBuf)).toBe(true);
    });

    it('returns false for native PE without CLR header', () => {
      const peBuf = createPeBuffer({ is64Bit: true, hasClrHeader: false });
      expect(adapter.isDotNetAssembly(peBuf)).toBe(false);
    });

    it('returns false for non-PE files', () => {
      const randomBuf = Buffer.from('NOT A PE BINARY');
      expect(adapter.isDotNetAssembly(randomBuf)).toBe(false);
    });
  });

  describe('Preflight CLI Availability', () => {
    it('returns ready=true when ilspycmd is found', async () => {
      mockExecute.mockResolvedValueOnce({
        stdout: 'ilspycmd: 8.2.0.7535',
        stderr: '',
        exitCode: 0
      });

      const res = await adapter.preflight();
      expect(res.ready).toBe(true);
      expect(res.version).toBe('8.2.0.7535');
    });

    it('returns ready=false when ilspycmd is absent', async () => {
      mockExecute.mockRejectedValueOnce(new Error('ENOENT: ilspycmd not found'));

      const res = await adapter.preflight();
      expect(res.ready).toBe(false);
      expect(res.version).toBe('unavailable');
    });
  });

  describe('Managed Type & Class Extraction via ilspycmd', () => {
    it('extracts namespaces, classes, interfaces, and DTOs from decompiled sources', async () => {
      const dummyExe = path.join(fixtureDir, 'audio_app.dll');
      const peBuf = createPeBuffer({ is64Bit: true, hasClrHeader: true });
      fs.writeFileSync(dummyExe, peBuf);

      // Mock ilspycmd -p -o <scratchDir> execution by writing synthetic C# files
      mockExecute.mockImplementationOnce(async (opts) => {
        // opts.args: ['-p', '-o', scratchDir, filePath]
        const scratchDir = opts.args[2];
        fs.mkdirSync(scratchDir, { recursive: true });

        const dspServiceCs = `
namespace Reforge.Audio.Services
{
    public interface IAudioEngine
    {
        void Initialize(int sampleRate);
        void ProcessBuffer(float[] buffer);
    }

    public class AudioDspService : IAudioEngine
    {
        public string DeviceName { get; set; }
        public int SampleRate { get; set; }
        public bool IsRunning { get; private set; }

        public void Initialize(int sampleRate) {}
        public void ProcessBuffer(float[] buffer) {}
    }
}
`;
        const presetDtoCs = `
namespace Reforge.Audio.Models
{
    public class PresetProfile
    {
        public string Id { get; set; }
        public string Name { get; set; }
        public double GainDb { get; set; }
    }
}
`;
        fs.writeFileSync(path.join(scratchDir, 'IAudioEngine.cs'), dspServiceCs);
        fs.writeFileSync(path.join(scratchDir, 'PresetProfile.cs'), presetDtoCs);

        return { stdout: 'Decompilation complete', stderr: '', exitCode: 0 };
      });

      const res = await adapter.analyze({
        safePath: dummyExe,
        jobId: 'job-dotnet-1'
      });

      expect(fs.existsSync(res.rawEvidenceFile)).toBe(true);
      const evidence = JSON.parse(fs.readFileSync(res.rawEvidenceFile, 'utf8'));

      const dotnetResult = evidence.records[0].dotnet_result;
      expect(dotnetResult).toBeDefined();
      expect(dotnetResult.isDotNet).toBe(true);

      // Types extracted
      expect(dotnetResult.types.length).toBeGreaterThanOrEqual(3);

      const interfaceItem = dotnetResult.types.find((t: any) => t.name === 'IAudioEngine');
      expect(interfaceItem).toBeDefined();
      expect(interfaceItem.kind).toBe('interface');
      expect(interfaceItem.namespace).toBe('Reforge.Audio.Services');
      expect(interfaceItem.methods).toContain('Initialize');
      expect(interfaceItem.methods).toContain('ProcessBuffer');

      const classItem = dotnetResult.types.find((t: any) => t.name === 'AudioDspService');
      expect(classItem).toBeDefined();
      expect(classItem.kind).toBe('class');
      expect(classItem.properties).toContain('DeviceName');
      expect(classItem.properties).toContain('SampleRate');

      const dtoItem = dotnetResult.types.find((t: any) => t.name === 'PresetProfile');
      expect(dtoItem).toBeDefined();
      expect(dtoItem.namespace).toBe('Reforge.Audio.Models');
      expect(dtoItem.properties).toContain('Id');
      expect(dtoItem.properties).toContain('Name');
      expect(dtoItem.properties).toContain('GainDb');
    });

    it('falls back gracefully with warnings when ilspycmd fails', async () => {
      const dummyExe = path.join(fixtureDir, 'broken_dotnet.exe');
      const peBuf = createPeBuffer({ is64Bit: true, hasClrHeader: true });
      fs.writeFileSync(dummyExe, peBuf);

      mockExecute.mockRejectedValueOnce(new Error('ilspycmd failed: compilation error'));

      const res = await adapter.analyze({
        safePath: dummyExe,
        jobId: 'job-dotnet-fail'
      });

      expect(fs.existsSync(res.rawEvidenceFile)).toBe(true);
      expect(res.warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('Managed .NET decompilation failed')])
      );
    });
  });
});
