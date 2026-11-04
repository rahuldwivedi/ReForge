import { Injectable, Optional, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AnalysisJobModel, AnalysisJobDocument } from '../jobs/schemas/analysis-job.schema.js';
import { JobsService } from '../jobs/jobs.service.js';
import { StructuredLogger } from './structured-logger.service.js';

export interface ApplicationMetrics {
  timestamp: string;
  uptimeSeconds: number;
  system: {
    nodeVersion: string;
    platform: string;
    memory: {
      rssBytes: number;
      heapTotalBytes: number;
      heapUsedBytes: number;
      externalBytes: number;
    };
  };
  queue?: {
    name: string;
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  analysis: {
    totalJobs: number;
    statusCounts: Record<string, number>;
    averageDurationMs?: number;
  };
  logs: {
    totalRecorded: number;
    errorCount: number;
    warnCount: number;
  };
}

@Injectable()
export class MetricsService {
  constructor(
    @Optional()
    @InjectModel(AnalysisJobModel.name)
    private readonly jobModel?: Model<AnalysisJobDocument>,
    @Optional()
    @Inject(JobsService)
    private readonly jobsService?: JobsService
  ) {}

  async getMetrics(): Promise<ApplicationMetrics> {
    const memory = process.memoryUsage();

    let queueMetrics: ApplicationMetrics['queue'] | undefined = undefined;
    if (this.jobsService) {
      try {
        const counts = await this.jobsService.getQueueMetrics();
        queueMetrics = {
          name: 'analysis-jobs',
          ...counts
        };
      } catch {
        // Queue may not be connected or configured
      }
    }

    let totalJobs = 0;
    const statusCounts: Record<string, number> = {
      queued: 0,
      running: 0,
      completed: 0,
      failed: 0,
      canceled: 0
    };
    let averageDurationMs: number | undefined = undefined;

    if (this.jobModel) {
      try {
        const jobs = await this.jobModel.find({}, 'status createdAt updatedAt').exec();
        totalJobs = jobs.length;

        let totalDuration = 0;
        let completedWithDuration = 0;

        for (const j of jobs) {
          statusCounts[j.status] = (statusCounts[j.status] || 0) + 1;
          if (j.status === 'completed' && (j as any).createdAt && (j as any).updatedAt) {
            const diff = new Date((j as any).updatedAt).getTime() - new Date((j as any).createdAt).getTime();
            if (diff > 0) {
              totalDuration += diff;
              completedWithDuration++;
            }
          }
        }

        if (completedWithDuration > 0) {
          averageDurationMs = Math.round(totalDuration / completedWithDuration);
        }
      } catch {
        // Model might not be connected in unit/partial test fixtures
      }
    }

    const logHistory = StructuredLogger.getHistory();
    const errorCount = logHistory.filter(e => e.level === 'error').length;
    const warnCount = logHistory.filter(e => e.level === 'warn').length;

    return {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      system: {
        nodeVersion: process.version,
        platform: process.platform,
        memory: {
          rssBytes: memory.rss,
          heapTotalBytes: memory.heapTotal,
          heapUsedBytes: memory.heapUsed,
          externalBytes: memory.external
        }
      },
      queue: queueMetrics,
      analysis: {
        totalJobs,
        statusCounts,
        averageDurationMs
      },
      logs: {
        totalRecorded: logHistory.length,
        errorCount,
        warnCount
      }
    };
  }
}
