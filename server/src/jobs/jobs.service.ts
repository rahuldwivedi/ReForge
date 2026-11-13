import { Injectable, NotFoundException, BadRequestException, ConflictException, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AnalysisJobModel, AnalysisJobDocument } from './schemas/analysis-job.schema.js';
import { ProjectsService } from '../projects/projects.service.js';
import { SourcesService } from '../sources/sources.service.js';
import { canTransitionJob } from '@reforge/core';

export interface CreateJobInput {
  sourceArtifactId?: string;
  kind?: string;
  idempotencyKey?: string;
  correlationId?: string;
  payload?: any;
}

@Injectable()
export class JobsService {
  constructor(
    @InjectModel(AnalysisJobModel.name)
    private readonly jobModel: Model<AnalysisJobDocument>,
    @InjectQueue('analysis-jobs')
    private readonly queue: Queue,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Inject(SourcesService)
    private readonly sourcesService: SourcesService
  ) {}

  async createJob(ownerId: string, projectId: string, input: CreateJobInput): Promise<AnalysisJobDocument> {
    // 1. Verify project ownership
    await this.projectsService.findById(ownerId, projectId);

    // 2. Verify source artifact exists and belongs to this project/user if specified
    const sourceArtifactId = input.sourceArtifactId || input.payload?.sourceArtifactId || '';
    if (sourceArtifactId) {
      await this.sourcesService.findById(ownerId, projectId, sourceArtifactId);
    }

    const kind = input.kind || 'analysis.run';
    const idempotencyKey = input.idempotencyKey || `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // 3. Idempotency check: if job exists for (projectId, idempotencyKey), return it
    const existing = await this.jobModel.findOne({ projectId, idempotencyKey }).exec();
    if (existing) {
      return existing;
    }

    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // 4. Create and save job record in MongoDB
    const jobDoc = new this.jobModel({
      jobId,
      projectId,
      ownerId,
      sourceArtifactId,
      kind,
      status: 'queued',
      stage: 'preflight',
      idempotencyKey,
      correlationId: input.correlationId,
      attempt: 1,
      maxAttempts: 3,
      progressPercent: 0,
      currentMilestone: 'Job queued for worker execution',
      logs: [
        `[${new Date().toISOString()}] Job created and queued with key: ${idempotencyKey}${
          input.correlationId ? ` [correlationId: ${input.correlationId}]` : ''
        }`
      ]
    });

    try {
      await jobDoc.save();
    } catch (err: any) {
      if (err?.code === 11000) {
        const dup = await this.jobModel.findOne({ projectId, idempotencyKey }).exec();
        if (dup) return dup;
      }
      throw err;
    }

    // 5. Enqueue into BullMQ
    try {
      await this.queue.add(
        kind,
        {
          jobId,
          projectId,
          ownerId,
          sourceArtifactId,
          kind,
          correlationId: input.correlationId,
          payload: input.payload
        },
        {
          jobId,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 1000
          },
          removeOnComplete: false,
          removeOnFail: false
        }
      );
    } catch (err: any) {
      jobDoc.status = 'failed';
      jobDoc.errorCode = 'QUEUE_SUBMIT_FAILED';
      jobDoc.errorSummary = err.message || 'Failed to enqueue job';
      await jobDoc.save();
      throw new BadRequestException(`Queue submission failed: ${err.message}`);
    }

    return jobDoc;
  }

  async getJob(ownerId: string, projectId: string, jobId: string): Promise<AnalysisJobDocument> {
    await this.projectsService.findById(ownerId, projectId);
    const job = await this.jobModel.findOne({ jobId, projectId, ownerId }).exec();
    if (!job) {
      throw new NotFoundException(`Job ${jobId} not found`);
    }
    return job;
  }

  async listJobs(
    ownerId: string,
    projectId: string,
    pagination?: { limit?: number; skip?: number }
  ): Promise<AnalysisJobDocument[]> {
    await this.projectsService.findById(ownerId, projectId);
    const q = this.jobModel.find({ projectId, ownerId }).sort({ createdAt: -1 });
    if (pagination?.skip !== undefined) q.skip(pagination.skip);
    if (pagination?.limit !== undefined) q.limit(pagination.limit);
    return q.exec();
  }

  async cancelJob(ownerId: string, projectId: string, jobId: string): Promise<AnalysisJobDocument> {
    const job = await this.getJob(ownerId, projectId, jobId);

    if (!canTransitionJob(job.status as any, 'canceled')) {
      throw new BadRequestException(`Cannot cancel job in '${job.status}' status`);
    }

    let canceledJob = job;
    if (typeof this.jobModel.findOneAndUpdate === 'function') {
      const updated = await this.jobModel.findOneAndUpdate(
        { projectId, ownerId, jobId, status: { $in: ['queued', 'running'] } },
        {
          $set: {
            status: 'canceled',
            currentMilestone: 'Job canceled by user request'
          },
          $push: {
            logs: `[${new Date().toISOString()}] Job canceled by user`
          }
        },
        { new: true }
      ).exec();
      if (!updated) {
        throw new BadRequestException('Job already finished or canceled');
      }
      canceledJob = updated;
    } else {
      job.status = 'canceled';
      job.currentMilestone = 'Job canceled by user request';
      job.logs.push(`[${new Date().toISOString()}] Job canceled by user`);
      await job.save();
    }

    // Discard from BullMQ if still waiting
    try {
      const bullJob = await this.queue.getJob(jobId);
      if (bullJob) {
        await bullJob.remove();
      }
    } catch {
      // Ignore queue removal error if worker already picked it up
    }

    return canceledJob;
  }

  async getQueueMetrics(): Promise<{ waiting: number; active: number; completed: number; failed: number; delayed: number }> {
    const counts = await this.queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
    return {
      waiting: counts.waiting || 0,
      active: counts.active || 0,
      completed: counts.completed || 0,
      failed: counts.failed || 0,
      delayed: counts.delayed || 0
    };
  }

  async isQueueHealthy(): Promise<boolean> {
    try {
      const client = await this.queue.client;
      const res = await (client as any).ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }
}
