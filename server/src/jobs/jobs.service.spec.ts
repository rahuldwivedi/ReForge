import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { JobsService } from './jobs.service.js';
import { canTransitionJob } from '@reforge/core';

const { mockJobModel, mockQueue } = vi.hoisted(() => ({
  mockJobModel: class {
    constructor(data: any) {
      Object.assign(this, data);
      this.save = vi.fn().mockResolvedValue(this);
    }
    static findOne = vi.fn();
  },
  mockQueue: {
    add: vi.fn(),
    getJob: vi.fn()
  }
}));

const mockProjectsService = {
  findById: vi.fn()
};

const mockSourcesService = {
  findById: vi.fn()
};

// @InjectQueue metadata is not needed when directly instantiating the service

vi.mock('../projects/projects.service.js', () => ({
  ProjectsService: class {
    findById = mockProjectsService.findById;
  }
}));

vi.mock('../sources/sources.service.js', () => ({
  SourcesService: class {
    findById = mockSourcesService.findById;
  }
}));

describe('JobsService', () => {
  let service: JobsService;

  const ownerId = new Types.ObjectId().toString();
  const projectId = new Types.ObjectId().toString();
  const sourceArtifactId = new Types.ObjectId().toString();
  const jobId = 'job-123';

  beforeEach(() => {
    vi.resetAllMocks();
    service = new JobsService(mockJobModel as any, mockQueue as any, mockProjectsService as any, mockSourcesService as any);
  });

  const query = (resolvedValue: any) => {
    const promise = Promise.resolve(resolvedValue);
    return {
      exec: vi.fn().mockResolvedValue(resolvedValue),
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise)
    } as any;
  };

  describe('canTransitionJob (from @reforge/core)', () => {
    it('allows queued -> running', () => {
      expect(canTransitionJob('queued', 'running')).toBe(true);
    });
    it('allows running -> completed', () => {
      expect(canTransitionJob('running', 'completed')).toBe(true);
    });
    it('blocks completed -> running (terminal)', () => {
      expect(canTransitionJob('completed', 'running')).toBe(false);
    });
    it('allows failed -> queued (retry)', () => {
      expect(canTransitionJob('failed', 'queued')).toBe(true);
    });
  });

  describe('createJob', () => {
    beforeEach(() => {
      mockProjectsService.findById.mockResolvedValue({ _id: projectId, ownerId });
      mockSourcesService.findById.mockResolvedValue({ _id: sourceArtifactId, projectId, ownerId });
      mockJobModel.findOne.mockReturnValue(query(null));
      mockQueue.add.mockResolvedValue({ id: jobId });
    });

    it('creates and enqueues a job', async () => {
      const result = await service.createJob(ownerId, projectId, { sourceArtifactId });
      expect(result).toBeDefined();
      expect(mockQueue.add).toHaveBeenCalled();
    });

    it('returns existing job for same idempotency key', async () => {
      const existing = { _id: 'existing', jobId: 'existing-job', projectId, ownerId };
      mockJobModel.findOne.mockReturnValue(query(existing));

      const result = await service.createJob(ownerId, projectId, { sourceArtifactId, idempotencyKey: 'key-1' });
      expect(result).toBe(existing);
      expect(mockQueue.add).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when project not found', async () => {
      mockProjectsService.findById.mockRejectedValue(new NotFoundException('Project not found'));
      await expect(
        service.createJob(ownerId, projectId, { sourceArtifactId })
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getJob', () => {
    it('throws NotFoundException when job not found', async () => {
      mockProjectsService.findById.mockResolvedValue({ _id: projectId, ownerId });
      mockJobModel.findOne.mockReturnValue(query(null));

      await expect(service.getJob(ownerId, projectId, jobId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns job when found and owned', async () => {
      const job = { _id: jobId, jobId, projectId, ownerId };
      mockProjectsService.findById.mockResolvedValue({ _id: projectId, ownerId });
      mockJobModel.findOne.mockReturnValue(query(job));

      const result = await service.getJob(ownerId, projectId, jobId);
      expect(result).toBe(job);
    });
  });

  describe('cancelJob', () => {
    const job = { _id: jobId, jobId, projectId, ownerId, status: 'queued', save: vi.fn(), logs: [] };

    beforeEach(() => {
      mockProjectsService.findById.mockResolvedValue({ _id: projectId, ownerId });
      mockJobModel.findOne.mockReturnValue(query(job));
    });

    it('cancels a queued job', async () => {
      job.status = 'queued';
      job.save = vi.fn().mockResolvedValue(job);
      mockQueue.getJob.mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) });

      const result = await service.cancelJob(ownerId, projectId, jobId);
      expect(result.status).toBe('canceled');
    });

    it('throws BadRequestException when job cannot be canceled', async () => {
      job.status = 'completed';
      await expect(service.cancelJob(ownerId, projectId, jobId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when job does not exist', async () => {
      mockJobModel.findOne.mockReturnValue(query(null));
      await expect(service.cancelJob(ownerId, projectId, jobId)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
