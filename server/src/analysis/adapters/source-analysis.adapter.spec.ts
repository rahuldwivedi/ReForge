import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { SourceAnalysisAdapter } from './source-analysis.adapter.js';
import { normalizeReaEvidence } from '@reforge/evidence';

describe('SourceAnalysisAdapter', () => {
  let tmpDir: string;
  let evidenceOutFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reforge-source-test-'));
    evidenceOutFile = path.join(tmpDir, 'evidence.json');
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('detects a polyglot source directory correctly', () => {
    expect(SourceAnalysisAdapter.isPolyglotSourceDirectory(tmpDir)).toBe(false);

    fs.writeFileSync(path.join(tmpDir, 'requirements.txt'), 'moviepy==1.0.3\n');
    expect(SourceAnalysisAdapter.isPolyglotSourceDirectory(tmpDir)).toBe(true);
  });

  it('statically parses a polyglot Python CLI media pipeline repository', () => {
    // Setup synthetic Python CLI source tree
    fs.writeFileSync(
      path.join(tmpDir, 'requirements.txt'),
      'moviepy==1.0.3\nopenai>=1.0.0\nelevenlabs>=0.2.0\nclick>=8.1.0\n'
    );

    const cliContent = `
import click
import os

@click.command()
@click.option('--prompt', help='Video prompt')
@click.option('--aspect-ratio', default='16:9', help='Aspect ratio')
def generate(prompt, aspect_ratio):
    api_key = os.environ.get('OPENAI_API_KEY')
    print("Generating video for:", prompt)
`;
    fs.writeFileSync(path.join(tmpDir, 'cli.py'), cliContent);

    const pipelineDir = path.join(tmpDir, 'pipeline');
    fs.mkdirSync(pipelineDir, { recursive: true });

    const pipelineContent = `
import ffmpeg

def render_video_pipeline(project_id, output_path):
    print("Rendering video via FFmpeg")
    ffmpeg.input('input.mp4').output(output_path).run()

def synthesize_audio_track(text, voice_id):
    pass
`;
    fs.writeFileSync(path.join(pipelineDir, 'render.py'), pipelineContent);

    const result = SourceAnalysisAdapter.analyzeDirectory(
      tmpDir,
      evidenceOutFile,
      tmpDir,
      'job-source-test-01'
    );

    expect(fs.existsSync(evidenceOutFile)).toBe(true);
    expect(result.summary?.engine).toBe('PolyglotSourceStaticAnalyzer');
    expect((result.summary?.nodesExtracted as number) > 0).toBe(true);

    const bundle = JSON.parse(fs.readFileSync(evidenceOutFile, 'utf8'));
    const nodes = bundle.records[0].normalized_result.graph.nodes;

    // Verify manifest dependencies extracted
    const depNames = nodes.filter((n: any) => n.kind === 'manifest_dependency').map((n: any) => n.observations[0].properties.name);
    expect(depNames).toContain('moviepy');
    expect(depNames).toContain('openai');
    expect(depNames).toContain('elevenlabs');
    expect(depNames).toContain('click');

    // Verify CLI commands and options extracted
    const cliNodes = nodes.filter((n: any) => n.kind === 'cli_command' || n.kind === 'cli_option');
    expect(cliNodes.length).toBeGreaterThan(0);

    // Verify pipeline stages extracted
    const pipelineNodes = nodes.filter((n: any) => n.kind === 'pipeline_stage');
    expect(pipelineNodes.some((n: any) => n.observations[0].properties.name === 'render_video_pipeline')).toBe(true);

    // Verify config env vars extracted
    const envNodes = nodes.filter((n: any) => n.kind === 'config_env_var');
    expect(envNodes.some((n: any) => n.observations[0].properties.varName === 'OPENAI_API_KEY')).toBe(true);

    // Verify normalization
    const normalized = normalizeReaEvidence(bundle, 'art-source-test');
    expect(normalized.evidenceRecords.length).toBeGreaterThan(0);
    expect(normalized.findings.length).toBeGreaterThan(0);

    const observedFindings = normalized.findings.filter(f => f.epistemicStatus === 'observed');
    expect(observedFindings.length).toBeGreaterThan(0);
    for (const f of observedFindings) {
      expect(f.evidenceIds.length).toBeGreaterThan(0);
    }
  });
});
