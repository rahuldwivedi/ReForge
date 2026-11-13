import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalysisAdapterRegistry } from './analysis-adapter.registry.js';

describe('AnalysisAdapterRegistry', () => {
  let registry: AnalysisAdapterRegistry;

  const mockAdapter1 = {
    id: 'adapter-1',
    name: 'Adapter 1',
    supports: vi.fn((source) => source.kind === 'format-a'),
    preflight: vi.fn().mockResolvedValue({ ready: true, diagnostics: [], version: '1.0.0' }),
    analyze: vi.fn().mockResolvedValue({ rawEvidenceFile: '', summary: {}, coverage: {}, warnings: [] })
  };

  const mockAdapter2 = {
    id: 'adapter-2',
    name: 'Adapter 2',
    supports: vi.fn((source) => source.kind === 'format-b'),
    preflight: vi.fn().mockResolvedValue({ ready: false, diagnostics: ['not ready'], version: '1.0.0' }),
    analyze: vi.fn().mockResolvedValue({ rawEvidenceFile: '', summary: {}, coverage: {}, warnings: [] })
  };

  beforeEach(() => {
    registry = new AnalysisAdapterRegistry();
    vi.clearAllMocks();
  });

  it('registers an adapter', () => {
    registry.register(mockAdapter1);
    expect(registry.getAdapter('adapter-1')).toBe(mockAdapter1);
  });

  it('returns undefined for non-existent adapter', () => {
    expect(registry.getAdapter('non-existent')).toBeUndefined();
  });

  it('finds adapter for supported format', () => {
    registry.register(mockAdapter1);
    registry.register(mockAdapter2);
    expect(registry.findAdapterForFormat('format-a')).toBe(mockAdapter1);
    expect(registry.findAdapterForFormat('format-b')).toBe(mockAdapter2);
  });

  it('returns undefined for unsupported format', () => {
    registry.register(mockAdapter1);
    expect(registry.findAdapterForFormat('format-c')).toBeUndefined();
  });

  it('uses the format-specific adapter instead of registration order', () => {
    const electron = { ...mockAdapter1, id: 'electron-analysis-adapter', supports: vi.fn(() => true) };
    const source = { ...mockAdapter2, id: 'source-analysis-adapter', supports: vi.fn(() => true) };
    registry.register(electron);
    registry.register(source);

    expect(registry.findAdapterForFormat('zip_archive')).toBe(source);
  });

  it('returns all registered adapters', () => {
    registry.register(mockAdapter1);
    registry.register(mockAdapter2);
    const adapters = registry.getAllAdapters();
    expect(adapters).toHaveLength(2);
    expect(adapters).toContain(mockAdapter1);
    expect(adapters).toContain(mockAdapter2);
  });

  it('runs preflight checks on all adapters', async () => {
    registry.register(mockAdapter1);
    registry.register(mockAdapter2);

    const results = await registry.runPreflightChecks();

    expect(results.size).toBe(2);
    expect(results.get('adapter-1')).toEqual({ ready: true, diagnostics: [], version: '1.0.0' });
    expect(results.get('adapter-2')).toEqual({ ready: false, diagnostics: ['not ready'], version: '1.0.0' });
  });

  it('handles preflight errors gracefully', async () => {
    const failingAdapter = {
      id: 'failing',
      name: 'Failing',
      supports: vi.fn(() => false),
      preflight: vi.fn().mockRejectedValue(new Error('preflight failed')),
      analyze: vi.fn()
    };
    registry.register(failingAdapter);

    const results = await registry.runPreflightChecks();

    expect(results.get('failing')).toEqual({
      ready: false,
      diagnostics: ['preflight failed'],
      version: 'unknown'
    });
  });
});
