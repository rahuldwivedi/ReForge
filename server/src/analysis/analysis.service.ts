import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { EvidenceRecordModel, EvidenceRecordDocument } from './schemas/evidence-record.schema.js';
import { FindingModel, FindingDocument } from './schemas/finding.schema.js';
import { AnalysisJobModel, AnalysisJobDocument } from '../jobs/schemas/analysis-job.schema.js';
import { AnalysisAdapterRegistry } from './adapters/analysis-adapter.registry.js';
import { AnalysisAdapter } from './adapters/analysis-adapter.interface.js';
import { ProjectsService } from '../projects/projects.service.js';
import { SourcesService } from '../sources/sources.service.js';
import { normalizeReaEvidence } from '@reforge/evidence';
import { getProjectRoot } from '../jobs/redis-connection.js';

@Injectable()
export class AnalysisService {
  constructor(
    @InjectModel(EvidenceRecordModel.name)
    private readonly evidenceModel: Model<EvidenceRecordDocument>,
    @InjectModel(FindingModel.name)
    private readonly findingModel: Model<FindingDocument>,
    @InjectModel(AnalysisJobModel.name)
    private readonly jobModel: Model<AnalysisJobDocument>,
    @Inject(AnalysisAdapterRegistry)
    private readonly adapterRegistry: AnalysisAdapterRegistry,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Inject(SourcesService)
    private readonly sourcesService: SourcesService
  ) {}

  async executeAnalysis(
    ownerId: string,
    projectId: string,
    sourceArtifactId: string,
    jobId: string,
    signal?: AbortSignal,
    options?: { overrideAdapterId?: string; overrideSafePath?: string }
  ) {
    const artifact = await this.sourcesService.findById(ownerId, projectId, sourceArtifactId);
    const safePath = options?.overrideSafePath || this.sourcesService.getStoragePath(artifact);

    // Dispatch to appropriate adapter based on override or detected format
    let adapter: AnalysisAdapter | undefined;
    if (options?.overrideAdapterId) {
      adapter = this.adapterRegistry.getAdapter(options.overrideAdapterId);
    }
    if (!adapter) {
      adapter = this.adapterRegistry.findAdapterForFormat(artifact.detectedFormat);
    }
    if (!adapter) {
      throw new Error(`No analysis adapter found for format: ${artifact.detectedFormat}`);
    }

    // Run analysis through adapter
    const analysisResult = await adapter.analyze({
      safePath,
      jobId,
      profile: 'default',
      signal
    });

    // Parse raw evidence bundle
    const rawBundle = JSON.parse(fs.readFileSync(analysisResult.rawEvidenceFile, 'utf8'));

    // Normalize evidence and findings
    const normalized = normalizeReaEvidence(rawBundle, sourceArtifactId);

    // Save evidence records
    for (const ev of normalized.evidenceRecords) {
      await this.evidenceModel.updateOne(
        { projectId, evidenceId: ev.evidenceId },
        {
          $set: {
            ...ev,
            projectId
          }
        },
        { upsert: true }
      );
    }

    // Save findings
    for (const f of normalized.findings) {
      await this.findingModel.updateOne(
        { projectId, findingId: f.findingId },
        {
          $set: {
            ...f,
            projectId,
            sourceArtifactId
          }
        },
        { upsert: true }
      );
    }

    return {
      summary: normalized.summary,
      evidenceCount: normalized.evidenceRecords.length,
      findingsCount: normalized.findings.length,
      rawEvidenceFile: analysisResult.rawEvidenceFile,
      warnings: [...analysisResult.warnings, ...normalized.warnings]
    };
  }

  async getInvestigationSummary(ownerId: string, projectId: string) {
    await this.projectsService.findById(ownerId, projectId);

    const findings = await this.findingModel.find({ projectId }).exec();
    const evidence = await this.evidenceModel.find({ projectId }).exec();

    const counts = {
      totalFindings: findings.length,
      observed: findings.filter((f) => f.epistemicStatus === 'observed').length,
      inferred: findings.filter((f) => f.epistemicStatus === 'inferred').length,
      proposed: findings.filter((f) => f.epistemicStatus === 'proposed').length,
      unknown: findings.filter((f) => f.epistemicStatus === 'unknown').length,
      byCategory: {
        feature: findings.filter((f) => f.category === 'feature').length,
        api: findings.filter((f) => f.category === 'api').length,
        screen: findings.filter((f) => f.category === 'screen').length,
        data_entity: findings.filter((f) => f.category === 'data_entity').length,
        workflow: findings.filter((f) => f.category === 'workflow').length,
        security: findings.filter((f) => f.category === 'security').length
      },
      evidenceCount: evidence.length
    };

    // Run preflight checks on all registered adapters
    const preflightResults = await this.adapterRegistry.runPreflightChecks();
    const allResults = Array.from(preflightResults.values());
    const overallReady = allResults.length > 0 && allResults.some((r) => r.ready);
    const primaryResult = preflightResults.get('electron-analysis-adapter') || allResults[0] || {
      ready: true,
      diagnostics: [],
      version: '6.9.0'
    };

    return {
      projectId,
      counts,
      preflight: {
        ready: overallReady,
        version: primaryResult.version,
        diagnostics: primaryResult.diagnostics,
        adapters: Object.fromEntries(preflightResults)
      },
      limitations: [
        'Static analysis proves AST syntax but not dynamic reachability.',
        'Runtime execution disabled inside API container for worker safety.'
      ]
    };
  }

  async listFindings(
    ownerId: string,
    projectId: string,
    filters?: { category?: string; epistemicStatus?: string; search?: string; reviewStatus?: string }
  ) {
    await this.projectsService.findById(ownerId, projectId);

    const query: any = { projectId };
    if (filters?.category) query.category = filters.category;
    if (filters?.epistemicStatus) query.epistemicStatus = filters.epistemicStatus;
    if (filters?.reviewStatus) query.reviewStatus = filters.reviewStatus;
    if (filters?.search) {
      query.$or = [
        { title: { $regex: filters.search, $options: 'i' } },
        { statement: { $regex: filters.search, $options: 'i' } },
        { findingId: { $regex: filters.search, $options: 'i' } }
      ];
    }

    return this.findingModel.find(query).sort({ findingId: 1 }).exec();
  }

  async getFinding(ownerId: string, projectId: string, findingId: string) {
    await this.projectsService.findById(ownerId, projectId);
    const finding = await this.findingModel.findOne({ projectId, findingId }).exec();
    if (!finding) {
      throw new NotFoundException(`Finding ${findingId} not found`);
    }

    // Populate linked evidence
    const linkedEvidence = await this.evidenceModel
      .find({ projectId, evidenceId: { $in: finding.evidenceIds } })
      .exec();

    return { finding, evidence: linkedEvidence };
  }

  async reviewFinding(
    ownerId: string,
    projectId: string,
    findingId: string,
    update: { reviewStatus?: string; userCorrection?: string }
  ) {
    await this.projectsService.findById(ownerId, projectId);
    const finding = await this.findingModel.findOne({ projectId, findingId }).exec();
    if (!finding) {
      throw new NotFoundException(`Finding ${findingId} not found`);
    }

    if (update.reviewStatus) {
      if (!['pending', 'accepted', 'rejected', 'flagged'].includes(update.reviewStatus)) {
        throw new BadRequestException('Invalid review status');
      }
      finding.reviewStatus = update.reviewStatus;
    }

    if (typeof update.userCorrection === 'string') {
      finding.userCorrection = update.userCorrection;
    }

    return finding.save();
  }

  async listEvidence(ownerId: string, projectId: string) {
    await this.projectsService.findById(ownerId, projectId);
    return this.evidenceModel.find({ projectId }).sort({ evidenceId: 1 }).exec();
  }

  async getEvidence(ownerId: string, projectId: string, evidenceId: string) {
    await this.projectsService.findById(ownerId, projectId);
    const ev = await this.evidenceModel.findOne({ projectId, evidenceId }).exec();
    if (!ev) {
      throw new NotFoundException(`Evidence record ${evidenceId} not found`);
    }
    return ev;
  }

  async getRawEvidenceFilePath(ownerId: string, projectId: string, jobId: string): Promise<string> {
    // Validate job ID format
    if (!/^job-[a-zA-Z0-9-]+$/.test(jobId)) {
      throw new BadRequestException('Invalid job ID format');
    }

    // Verify job exists and belongs to project/owner
    const job = await this.jobModel.findOne({ jobId, projectId, ownerId }).exec();
    if (!job) {
      throw new NotFoundException('Job not found or access denied');
    }

    // Resolve the evidence storage directory
    const root = getProjectRoot();
    const evidenceDir = path.resolve(root, 'storage', 'evidence');
    const filePath = path.resolve(evidenceDir, `${jobId}.json`);

    // Prevent path traversal - ensure the resolved path is within the evidence directory
    if (!filePath.startsWith(evidenceDir + path.sep) && filePath !== evidenceDir) {
      throw new BadRequestException('Path traversal attempt detected');
    }

    // Verify file exists
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException(`Raw evidence for job ${jobId} not found`);
    }

    return filePath;
  }
}