import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Param,
  Body,
  Req,
  Res,
  UseGuards,
  Query,
  Inject,
  HttpStatus,
  forwardRef
} from '@nestjs/common';
import { BlueprintService, GenerateBlueprintDto } from './blueprint.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth-request.interface.js';
import { parsePagination } from '../common/pagination.js';

@Controller('projects/:projectId/blueprints')
@UseGuards(AuthGuard)
export class BlueprintController {
  constructor(
    @Inject(BlueprintService)
    private readonly blueprintService: BlueprintService,
    @Inject(forwardRef(() => JobsService))
    private readonly jobsService: JobsService
  ) {}

  @Post('generate')
  async generateBlueprint(
    @Param('projectId') projectId: string,
    @Body() body: GenerateBlueprintDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: any,
    @Query('async') isAsyncQuery?: string
  ) {
    // Stage 0 Intake & Permission Preflight Validation
    await this.blueprintService.validateIntake(req.user.id, projectId, body);

    if (isAsyncQuery === 'false') {
      const result = await this.blueprintService.generateBlueprint(req.user.id, projectId, body);
      res.status(HttpStatus.CREATED);
      return {
        blueprintId: result.blueprint.blueprintId,
        quality: result.qualityReport,
        fingerprint: result.fingerprint,
        warnings: result.warnings,
        message: 'Blueprint generated successfully'
      };
    }

    const job = await this.jobsService.createJob(req.user.id, projectId, {
      sourceArtifactId: body.sourceArtifactId,
      kind: 'blueprint.generate',
      payload: body
    });

    res.status(HttpStatus.ACCEPTED);
    return {
      jobId: job.jobId,
      status: 'queued',
      message: 'Blueprint generation initiated'
    };
  }

  @Post(':blueprintId/enrich')
  async enrichBlueprint(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() body: { targetStack?: { frontend?: string; backend?: string; database?: string } },
    @Req() req: AuthenticatedRequest
  ) {
    const result = await this.blueprintService.enrichBlueprint(req.user.id, projectId, blueprintId, body.targetStack);
    return {
      blueprintId: result.blueprintId,
      message: 'Blueprint re-enrichment completed',
      aiEnrichment: result.aiEnrichment
    };
  }

  @Get()
  async listBlueprints(
    @Param('projectId') projectId: string,
    @Query('limit') limitRaw: string,
    @Query('skip') skipRaw: string,
    @Req() req: AuthenticatedRequest
  ) {
    const blueprints = await this.blueprintService.listBlueprints(req.user.id, projectId, parsePagination(limitRaw, skipRaw));
    return {
      blueprints: blueprints.map(b => ({
        id: b._id.toString(),
        blueprintId: b.blueprintId,
        revision: b.revision,
        status: b.status,
        schemaVersion: b.schemaVersion,
        quality: b.quality,
        generatedAt: b.generation?.generatedAt,
        createdAt: b.createdAt
      }))
    };
  }

  @Get(':blueprintId')
  async getBlueprint(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const blueprint = await this.blueprintService.getBlueprint(req.user.id, projectId, blueprintId);
    return {
      blueprint: {
        blueprintId: blueprint.blueprintId,
        revision: blueprint.revision,
        schemaVersion: blueprint.schemaVersion,
        status: blueprint.status,
        project: blueprint.projectMeta,
        source: blueprint.source,
        quality: blueprint.quality,
        generation: blueprint.generation,
        aiEnrichment: blueprint.aiEnrichment,
        counts: {
          findings: blueprint.findings.length,
          evidence: blueprint.evidence.length,
          features: blueprint.features.length,
          requirements: blueprint.requirements.length,
          screenSpecs: blueprint.screenSpecs.length,
          userWorkflows: blueprint.userWorkflows.length,
          architecture: blueprint.architecture.length,
          databaseDesign: blueprint.databaseDesign.length,
          apiContracts: blueprint.apiContracts.length,
          businessRules: blueprint.businessRules.length,
          phases: blueprint.phases.length,
          tasks: blueprint.tasks.length,
          testSpecifications: blueprint.testSpecifications.length,
          decisions: blueprint.decisions.length,
          blockers: blueprint.blockers.length,
          unknowns: blueprint.unknowns.length,
          gaps: blueprint.gaps.length
        }
      }
    };
  }

  @Get(':blueprintId/documents')
  async listBlueprintDocuments(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const docs = await this.blueprintService.getBlueprintDocuments(req.user.id, projectId, blueprintId);
    return {
      documents: docs.map(d => ({ path: d.path }))
    };
  }

  @Get(':blueprintId/documents/*path')
  async getBlueprintDocument(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const rawVal = req.params.path || req.params[0] || req.params.documentPath || '';
    const rawPath = Array.isArray(rawVal) ? rawVal.join('/') : rawVal;
    const content = await this.blueprintService.getBlueprintDocument(req.user.id, projectId, blueprintId, rawPath);
    return { content };
  }

  @Get(':blueprintId/validation')
  async validateBlueprint(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const validation = await this.blueprintService.validateBlueprint(req.user.id, projectId, blueprintId);
    return validation;
  }

  @Delete('orphans')
  async purgeOrphanBlueprints(
    @Param('projectId') projectId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const result = await this.blueprintService.purgeOrphanBlueprints(req.user.id, projectId);
    return { success: true, message: 'Orphan blueprints purged successfully', ...result };
  }

  @Delete(':blueprintId')
  async deleteBlueprint(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Query('revision') revisionQuery: string,
    @Req() req: AuthenticatedRequest
  ) {
    const revision = revisionQuery ? parseInt(revisionQuery, 10) : undefined;
    await this.blueprintService.deleteBlueprint(req.user.id, projectId, blueprintId, revision);
    return { success: true, message: 'Blueprint deleted successfully' };
  }

  @Patch(':blueprintId/project')
  async updateBlueprintProject(
    @Param('projectId') projectId: string,
    @Param('blueprintId') blueprintId: string,
    @Body() body: { name?: string; description?: string; targetStack?: { frontend?: string; backend?: string; database?: string }; intendedUse?: string },
    @Req() req: AuthenticatedRequest
  ) {
    const result = await this.blueprintService.updateBlueprintProject(req.user.id, projectId, blueprintId, body);
    return {
      blueprintId: result.blueprintId,
      project: result.projectMeta,
      message: 'Blueprint project updated successfully'
    };
  }
}