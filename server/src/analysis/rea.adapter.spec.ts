import { describe, it, expect, vi, beforeEach } from 'vitest';
import { REAAdapter } from './rea.adapter.js';
import { spawn } from 'node:child_process';

const mockedSpawn = vi.mocked(spawn);

let closeHandler: ((code: number | null) => void) | null = null;
let errorHandler: ((err: Error) => void) | null = null;

const mockChild = {
  stdout: { on: vi.fn(), once: vi.fn() },
  stderr: { on: vi.fn(), once: vi.fn() },
  on: vi.fn((event: string, handler: any) => {
    if (event === 'close') closeHandler = handler;
    if (event === 'error') errorHandler = handler;
  }),
  kill: vi.fn()
};

// Mock getProjectRoot
vi.mock('../jobs/redis-connection.js', () => ({
  getProjectRoot: vi.fn(() => '/tmp/reforge-test')
}));

// Mock ArchiveInspector
vi.mock('../sources/archive-inspector.js', () => ({
  ArchiveInspector: {
    isMaliciousPath: vi.fn((p: string) => p.includes('..') || p.startsWith('/'))
  }
}));

// Mock fs
vi.mock('node:fs', () => ({
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
  statSync: vi.fn(() => ({ isFile: () => true })),
  readFileSync: vi.fn(() => '{}'),
  openSync: vi.fn(() => 1),
  readSync: vi.fn(() => 4),
  closeSync: vi.fn(),
  copyFileSync: vi.fn(),
  rmSync: vi.fn(),
  writeFileSync: vi.fn(),
  createReadStream: vi.fn()
}));

// Mock child_process.spawn
vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => mockChild)
}));

import { getProjectRoot } from '../jobs/redis-connection.js';
const mockedGetProjectRoot = vi.mocked(getProjectRoot);

describe('REAAdapter', () => {
  let adapter: REAAdapter;

  beforeEach(() => {
    vi.resetAllMocks();
    mockedGetProjectRoot.mockReturnValue('/tmp/reforge-test');
    closeHandler = null;
    errorHandler = null;
    mockedSpawn.mockReturnValue(mockChild);
    mockChild.on.mockImplementation((event: string, handler: any) => {
      if (event === 'close') closeHandler = handler;
      if (event === 'error') errorHandler = handler;
    });
    adapter = new REAAdapter();
  });

  describe('supports', () => {
    it('returns true for supported formats', () => {
      expect(adapter.supports({ kind: 'javascript_bundle' })).toBe(true);
      expect(adapter.supports({ kind: 'electron_asar' })).toBe(true);
      expect(adapter.supports({ kind: 'zip_archive' })).toBe(true);
      expect(adapter.supports({ kind: 'tar_archive' })).toBe(true);
      expect(adapter.supports({ kind: 'javascript-electron' })).toBe(true);
    });

    it('returns true when detectedType matches', () => {
      expect(adapter.supports({ kind: 'unknown', detectedType: 'electron_asar' })).toBe(true);
    });

    it('returns false for unsupported formats', () => {
      expect(adapter.supports({ kind: 'pdf' })).toBe(false);
      expect(adapter.supports({ kind: 'exe' })).toBe(false);
      expect(adapter.supports({ kind: '' })).toBe(false);
    });
  });

  describe('preflight', () => {
    it('returns ready=false when REA version check fails', async () => {
      const promise = adapter.preflight();
      closeHandler!(1);
      const result = await promise;
      expect(result.ready).toBe(false);
      expect(typeof result.version).toBe('string');
      expect(Array.isArray(result.diagnostics)).toBe(true);
    });

    it('resolves without error when REA exits with code 0', async () => {
      const promise = adapter.preflight();
      closeHandler!(0);
      const result = await promise;
      expect(result.ready).toBeDefined();
      expect(typeof result.version).toBe('string');
      expect(Array.isArray(result.diagnostics)).toBe(true);
    });
  });

  describe('constructor', () => {
    it('creates scratch and evidence directories', () => {
      expect(getProjectRoot).toHaveBeenCalled();
    });
  });
});
