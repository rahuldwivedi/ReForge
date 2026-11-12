import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalysisProcessor } from './analysis.processor.js';
import * as fs from 'node:fs';

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return {
    ...actual,
    existsSync: vi.fn(),
    unlinkSync: vi.fn()
  };
});

describe('AnalysisProcessor Retry Recovery & Failure State Management', () => {
  let processor: AnalysisProcessor;
  let mockJobModel: any;
  let mockArtifactModel: any;
  let mockAnalysisService: any;
  let mockBlueprintService: any;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fs.existsSync).mockReturnValue(true);

    mockJobModel = {
      findOne: vi.fn()
    };
    mockArtifactModel = {
      findOne: vi.fn(),
      countDocuments: vi.fn(),
      updateOne: vi.fn()
    };
    mockAnalysisService = {
      executeAnalysis: vi.fn()
    };
    mockBlueprintService = {
      generateBlueprint: vi.fn()
    };

    processor = new AnalysisProcessor(
      mockJobModel as any,
      mockArtifactModel as any,
      mockAnalysisService as any,
      mockBlueprintService as any
    );
  });

  const query = (resolvedValue: any) => ({
    exec: vi.fn().mockResolvedValue(resolvedValue),
    select: vi.fn().mockReturnThis()
  });

  it('marks job status as queued and defers artifact deletion when attempt fails and retries remain', async () => {
    const dbJob = {
      jobId: 'job-1',
      projectId: 'proj-1',
      status: 'queued',
      stage: 'preflight',
      progressPercent: 0,
      logs: [] as string[],
      save: vi.fn().mockResolvedValue(true)
    };
    mockJobModel.findOne.mockReturnValue(query(dbJob));

    // Artifact query in preflight succeeds, then analysis service throws an error
    mockArtifactModel.findOne.mockReturnValue(
      query({ _id: 'art-1', storagePath: '/tmp/art.zip', storageState: 'stored' })
    );
    mockAnalysisService.executeAnalysis.mockRejectedValue(new Error('Transient worker error'));

    const bullJob: any = {
      data: {
        jobId: 'job-1',
        projectId: 'proj-1',
        ownerId: 'user-1',
        sourceArtifactId: 'art-1',
        kind: 'analysis.run'
      },
      opts: { attempts: 3 },
      attemptsMade: 0 // First attempt (2 retries remaining)
    };

    await expect(processor.process(bullJob)).rejects.toThrow('Transient worker error');

    // Status should be queued for retry (not failed)
    expect(dbJob.status).toBe('queued');
    expect(dbJob.errorCode).toBe('ATTEMPT_FAILED');
    expect(dbJob.errorSummary).toContain('Attempt 1 failed');
    // Artifact should NOT be deleted
    expect(fs.unlinkSync).not.toHaveBeenCalled();
    expect(mockArtifactModel.updateOne).not.toHaveBeenCalled();
  });

  it('recovers when BullMQ retries an attempt that left database status as failed', async () => {
    const dbJob = {
      jobId: 'job-1',
      projectId: 'proj-1',
      status: 'failed', // Previously left as failed (e.g. from server crash)
      stage: 'preflight',
      progressPercent: 0,
      logs: [] as string[],
      save: vi.fn().mockResolvedValue(true)
    };
    mockJobModel.findOne.mockReturnValue(query(dbJob));

    const artifact = { _id: 'art-1', storagePath: '/tmp/art.zip', storageState: 'stored' };
    mockArtifactModel.findOne.mockReturnValue(query(artifact));
    mockArtifactModel.countDocuments.mockReturnValue(query(0));
    mockArtifactModel.updateOne.mockReturnValue(query({}));

    mockAnalysisService.executeAnalysis.mockResolvedValue({
      summary: { totalFindings: 10 },
      findings: [],
      warnings: []
    });

    const bullJob: any = {
      data: {
        jobId: 'job-1',
        projectId: 'proj-1',
        ownerId: 'user-1',
        sourceArtifactId: 'art-1',
        kind: 'analysis.run'
      },
      opts: { attempts: 3 },
      attemptsMade: 1 // Second attempt (retry)
    };

    const result = await processor.process(bullJob);
    expect(result.status).toBe('completed');
    expect(dbJob.status).toBe('completed');
  });

  it('recovers interrupted job in running state on BullMQ retry without transition failure', async () => {
    const dbJob = {
      jobId: 'job-1',
      projectId: 'proj-1',
      status: 'running', // Interrupted while running (e.g. server reboot)
      stage: 'decompile',
      progressPercent: 50,
      logs: [] as string[],
      save: vi.fn().mockResolvedValue(true)
    };
    mockJobModel.findOne.mockReturnValue(query(dbJob));

    const artifact = { _id: 'art-1', storagePath: '/tmp/art.zip', storageState: 'stored' };
    mockArtifactModel.findOne.mockReturnValue(query(artifact));
    mockArtifactModel.countDocuments.mockReturnValue(query(0));
    mockArtifactModel.updateOne.mockReturnValue(query({}));

    mockAnalysisService.executeAnalysis.mockResolvedValue({
      summary: { totalFindings: 5 },
      findings: [],
      warnings: []
    });

    const bullJob: any = {
      data: {
        jobId: 'job-1',
        projectId: 'proj-1',
        ownerId: 'user-1',
        sourceArtifactId: 'art-1',
        kind: 'analysis.run'
      },
      opts: { attempts: 3 },
      attemptsMade: 1
    };

    const result = await processor.process(bullJob);
    expect(result.status).toBe('completed');
    expect(dbJob.status).toBe('completed');
  });

  it('permanently marks job failed and executes zero-retention cleanup on final attempt', async () => {
    const dbJob = {
      jobId: 'job-1',
      projectId: 'proj-1',
      status: 'queued',
      stage: 'preflight',
      progressPercent: 0,
      logs: [] as string[],
      save: vi.fn().mockResolvedValue(true)
    };
    mockJobModel.findOne.mockReturnValue(query(dbJob));

    const artifact = { _id: 'art-1', storagePath: '/tmp/art.zip', storageState: 'stored' };
    mockArtifactModel.findOne.mockReturnValue(query(artifact));
    mockArtifactModel.countDocuments.mockReturnValue(query(0));
    mockArtifactModel.updateOne.mockReturnValue(query({}));
    vi.mocked(fs.existsSync).mockReturnValue(true);

    mockAnalysisService.executeAnalysis.mockRejectedValue(new Error('Fatal unrecoverable error'));

    const bullJob: any = {
      data: {
        jobId: 'job-1',
        projectId: 'proj-1',
        ownerId: 'user-1',
        sourceArtifactId: 'art-1',
        kind: 'analysis.run'
      },
      opts: { attempts: 3 },
      attemptsMade: 2 // Final attempt (3/3)
    };

    await expect(processor.process(bullJob)).rejects.toThrow('Fatal unrecoverable error');

    // Terminal failure
    expect(dbJob.status).toBe('failed');
    expect(dbJob.errorCode).toBe('EXECUTION_FAILED');
    // Zero-retention cleanup performed
    expect(fs.unlinkSync).toHaveBeenCalledWith('/tmp/art.zip');
    expect(mockArtifactModel.updateOne).toHaveBeenCalledWith(
      { _id: 'art-1' },
      expect.objectContaining({
        $set: expect.objectContaining({ storageState: 'purged' })
      })
    );
  });
});
