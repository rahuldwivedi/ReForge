import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Param,
  Body,
  Req,
  UseGuards,
  Res,
  Inject
} from '@nestjs/common';
import { Response } from 'express';
import { BlueprintExportService, ExportBlueprintDto } from './blueprint-export.service.js';
import { ProgressTrackerService, UpdateTaskStatusDto, GenerateTrackerDto } from './progress-tracker.service.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';

@Controller('projects/:projectId/blueprints')
@UseGuards(AuthGuard)
export class BlueprintExportController {
  constructor(
    @Inject(BlueprintExportService)
    private readonly exportService: BlueprintExportService
  ) {}

  @Post(':blueprintId/exports')
  async generateExport(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() body: any,
    @Req() req: any
  ) {
    const force = body?.force === true || req.query?.force === 'true';
    const result = await this.exportService.generateExport(
      req.user.id,
      projectId,
      { blueprintId, force },
      { force }
    );
    return {
      exportId: result.exportId,
      status: result.status,
      message: 'Export generation started'
    };
  }

  @Get(':blueprintId/exports')
  async listExports(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: any
  ) {
    const exports = await this.exportService.listExports(req.user.id, projectId, blueprintId);
    return {
      exports: exports.map(e => ({
        exportId: e.exportId,
        blueprintId: e.blueprintId,
        blueprintRevision: e.blueprintRevision,
        status: e.status,
        fileSizeBytes: e.fileSizeBytes,
        createdAt: e.createdAt,
        completedAt: e.completedAt,
        errorMessage: e.errorMessage
      }))
    };
  }

  @Get(':blueprintId/exports/:exportId')
  async getExport(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('exportId') exportId: string,
    @Req() req: any
  ) {
    const exportDoc = await this.exportService.getExport(req.user.id, projectId, exportId);
    return {
      export: {
        exportId: exportDoc.exportId,
        blueprintId: exportDoc.blueprintId,
        blueprintRevision: exportDoc.blueprintRevision,
        status: exportDoc.status,
        fileSizeBytes: exportDoc.fileSizeBytes,
        manifest: exportDoc.manifest,
        createdAt: exportDoc.createdAt,
        completedAt: exportDoc.completedAt,
        errorMessage: exportDoc.errorMessage
      }
    };
  }

  @Get(':blueprintId/exports/:exportId/download')
  async downloadExport(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('exportId') exportId: string,
    @Req() req: any,
    @Res() res: Response
  ) {
    const { filePath, fileName } = await this.exportService.downloadExport(req.user.id, projectId, exportId);
    
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.download(filePath, fileName);
  }

  @Delete(':blueprintId/exports/:exportId')
  async deleteExport(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('exportId') exportId: string,
    @Req() req: any
  ) {
    await this.exportService.deleteExport(req.user.id, projectId, exportId);
    return { success: true, message: 'Export deleted' };
  }

  @Post(':blueprintId/exports/:exportId/retry')
  async retryExport(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('exportId') exportId: string,
    @Req() req: any
  ) {
    const result = await this.exportService.retryExport(req.user.id, projectId, exportId);
    return {
      exportId: result.exportId,
      status: result.status,
      message: 'Export retry started'
    };
  }
}

@Controller('projects/:projectId/progress')
@UseGuards(AuthGuard)
export class ProgressTrackerController {
  constructor(
    @Inject(ProgressTrackerService)
    private readonly trackerService: ProgressTrackerService
  ) {}

  @Post('trackers')
  async generateTracker(
    @Param('projectId') projectId: string,
    @Body() body: GenerateTrackerDto,
    @Req() req: any
  ) {
    const tracker = await this.trackerService.generateTracker(req.user.id, projectId, body);
    return {
      tracker: this.formatTracker(tracker)
    };
  }

  @Get('trackers')
  async listTrackers(
    @Param('projectId') projectId: string,
    @Req() req: any
  ) {
    const trackers = await this.trackerService.listTrackers(req.user.id, projectId);
    return {
      trackers: trackers.map(t => this.formatTracker(t))
    };
  }

  @Get('trackers/:blueprintId')
  async getTracker(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: any
  ) {
    const tracker = await this.trackerService.getTracker(req.user.id, projectId, blueprintId);
    return {
      tracker: this.formatTracker(tracker)
    };
  }

  @Patch('trackers/:blueprintId/tasks/:taskId/status')
  async updateTaskStatus(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Param('taskId') taskId: string,
    @Body() body: { status: string; notes?: string; evidence?: { summary: string; testResults?: string; verificationNotes?: string; evidenceRefs?: string[] } },
    @Req() req: any
  ) {
    const tracker = await this.trackerService.updateTaskStatus(req.user.id, projectId, blueprintId, {
      taskId,
      status: body.status as any,
      notes: body.notes,
      evidence: body.evidence
    });
    return {
      tracker: this.formatTracker(tracker)
    };
  }

  private formatTracker(tracker: any) {
    return {
      projectId: tracker.projectId,
      blueprintId: tracker.blueprintId,
      blueprintRevision: tracker.blueprintRevision,
      tasks: tracker.tasks,
      totalTasks: tracker.totalTasks,
      completedTasks: tracker.completedTasks,
      inProgressTasks: tracker.inProgressTasks,
      blockedTasks: tracker.blockedTasks,
      notStartedTasks: tracker.notStartedTasks,
      inReviewTasks: tracker.inReviewTasks,
      progressPercent: tracker.totalTasks > 0 
        ? Math.round((tracker.completedTasks / tracker.totalTasks) * 100) 
        : 0,
      lastUpdatedBy: tracker.lastUpdatedBy,
      createdAt: tracker.createdAt,
      updatedAt: tracker.updatedAt
    };
  }
}