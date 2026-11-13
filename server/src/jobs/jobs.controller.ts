import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  Res,
  Inject,
  BadRequestException
} from '@nestjs/common';
import { Response } from 'express';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth-request.interface.js';
import { JobsService } from './jobs.service.js';
import { parsePagination } from '../common/pagination.js';

@Controller('projects/:projectId/jobs')
@UseGuards(AuthGuard)
export class JobsController {
  constructor(
    @Inject(JobsService)
    private readonly jobsService: JobsService
  ) {}

  @Post()
  async create(
    @Param('projectId') projectId: string,
    @Body() body: { sourceArtifactId: string; kind?: string; idempotencyKey?: string; correlationId?: string },
    @Req() req: AuthenticatedRequest
  ) {
    if (!body || !body.sourceArtifactId) {
      throw new BadRequestException('sourceArtifactId is required');
    }

    const rawCorr =
      body.correlationId ||
      (req as any).correlationId ||
      req.headers['x-request-id'] ||
      req.headers['x-correlation-id'];
    const correlationId = (Array.isArray(rawCorr) ? rawCorr[0] : rawCorr)?.slice(0, 128).replace(/[\r\n]/g, '');

    const job = await this.jobsService.createJob(req.user.id, projectId, {
      ...body,
      correlationId
    });
    return { job, message: 'Job successfully submitted to processing queue' };
  }

  @Get()
  async list(
    @Param('projectId') projectId: string,
    @Query('limit') limitRaw: string,
    @Query('skip') skipRaw: string,
    @Req() req: AuthenticatedRequest
  ) {
    const jobs = await this.jobsService.listJobs(req.user.id, projectId, parsePagination(limitRaw, skipRaw));
    return { jobs };
  }

  @Get(':jobId')
  async getOne(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const job = await this.jobsService.getJob(req.user.id, projectId, jobId);
    return { job };
  }

  @Post(':jobId/cancel')
  async cancel(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const job = await this.jobsService.cancelJob(req.user.id, projectId, jobId);
    return { job, message: 'Job canceled successfully' };
  }

  @Get(':jobId/events')
  async events(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response
  ) {
    const ownerId = req.user.id;
    // Verify access
    const initialJob = await this.jobsService.getJob(ownerId, projectId, jobId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Send initial state
    res.write(`data: ${JSON.stringify(initialJob)}\n\n`);

    const interval = setInterval(async () => {
      try {
        const currentJob = await this.jobsService.getJob(ownerId, projectId, jobId);
        res.write(`data: ${JSON.stringify(currentJob)}\n\n`);

        if (['completed', 'failed', 'canceled', 'partial'].includes(currentJob.status)) {
          clearInterval(interval);
          res.end();
        }
      } catch {
        clearInterval(interval);
        res.end();
      }
    }, 1000);

    req.on('close', () => {
      clearInterval(interval);
      res.end();
    });
  }
}
