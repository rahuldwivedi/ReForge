import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Body,
  Req,
  Res,
  UseGuards,
  Inject
} from '@nestjs/common';
import { Response } from 'express';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AnalysisService } from './analysis.service.js';

@Controller('projects/:projectId')
@UseGuards(AuthGuard)
export class AnalysisController {
  constructor(
    @Inject(AnalysisService)
    private readonly analysisService: AnalysisService
  ) {}

  @Get('investigation')
  async getSummary(@Param('projectId') projectId: string, @Req() req: any) {
    return await this.analysisService.getInvestigationSummary(req.user.id, projectId);
  }

  @Get('findings')
  async listFindings(
    @Param('projectId') projectId: string,
    @Query('category') category: string,
    @Query('epistemicStatus') epistemicStatus: string,
    @Query('reviewStatus') reviewStatus: string,
    @Query('search') search: string,
    @Req() req: any
  ) {
    const findings = await this.analysisService.listFindings(req.user.id, projectId, {
      category,
      epistemicStatus,
      reviewStatus,
      search
    });
    return { findings };
  }

  @Get('findings/:findingId')
  async getFinding(
    @Param('projectId') projectId: string,
    @Param('findingId') findingId: string,
    @Req() req: any
  ) {
    return await this.analysisService.getFinding(req.user.id, projectId, findingId);
  }

  @Patch('findings/:findingId/review')
  async reviewFinding(
    @Param('projectId') projectId: string,
    @Param('findingId') findingId: string,
    @Body() body: { reviewStatus?: string; userCorrection?: string },
    @Req() req: any
  ) {
    const finding = await this.analysisService.reviewFinding(
      req.user.id,
      projectId,
      findingId,
      body
    );
    return { finding, message: 'Finding review status updated.' };
  }

  @Get('evidence')
  async listEvidence(@Param('projectId') projectId: string, @Req() req: any) {
    const evidence = await this.analysisService.listEvidence(req.user.id, projectId);
    return { evidence };
  }

  @Get('evidence/:evidenceId')
  async getEvidence(
    @Param('projectId') projectId: string,
    @Param('evidenceId') evidenceId: string,
    @Req() req: any
  ) {
    const evidence = await this.analysisService.getEvidence(req.user.id, projectId, evidenceId);
    return { evidence };
  }

  @Get('evidence/raw/:jobId')
  async downloadRawEvidence(
    @Param('projectId') projectId: string,
    @Param('jobId') jobId: string,
    @Req() req: any,
    @Res() res: Response
  ) {
    // Verify user owns project and job
    const rawPath = await this.analysisService.getRawEvidenceFilePath(req.user.id, projectId, jobId);
    res.download(rawPath, `rea-evidence-${jobId}.json`);
  }
}
