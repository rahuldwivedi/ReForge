import { Injectable, NotFoundException, ConflictException, BadRequestException, Inject, Optional, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BlueprintModel, BlueprintDocument } from './schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportDocument } from './schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerDocument } from './schemas/progress-tracker.schema.js';
import { SourceArtifact, SourceArtifactDocument } from '../sources/schemas/source-artifact.schema.js';
import { Project, ProjectDocument } from '../projects/schemas/project.schema.js';
import { AnalysisJobModel, AnalysisJobDocument } from '../jobs/schemas/analysis-job.schema.js';
import { getProjectRoot } from '../jobs/redis-connection.js';
import { ProjectsService } from '../projects/projects.service.js';
import { AnalysisService } from '../analysis/analysis.service.js';
import { SourcesService } from '../sources/sources.service.js';
import { assembleBlueprint, validateBlueprint, generateQualityReport, BlueprintAssemblyInput, AssemblyResult } from '@reforge/blueprint';
import { Blueprint, QualityReport, getDefaultStackForArtifact, SourceArtifactFormat, TargetStack } from '@reforge/contracts';
import { createProviderManager, ModelConsentSchema, type AIProviderManager, type ModelConsent } from '@reforge/ai-provider';
import { AIService } from '../ai/ai.service.js';

export interface GenerateBlueprintDto {
  sourceArtifactId: string;
  reviewedFindingIds: string[];
  targetStack?: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
  generationOptions?: {
    deterministic?: boolean;
    aiProvider?: string | null;
    aiModel?: string | null;
    generatorVersion?: string;
    enableAI?: boolean;
    consent?: Partial<ModelConsent>;
  };
}

@Injectable()
export class BlueprintService {
  constructor(
    @InjectModel(BlueprintModel.name)
    private readonly blueprintModel: Model<BlueprintDocument>,
    @InjectModel(BlueprintExportModel.name)
    private readonly exportModel: Model<BlueprintExportDocument>,
    @InjectModel(ProgressTrackerModel.name)
    private readonly progressTrackerModel: Model<ProgressTrackerDocument>,
    @InjectModel(AnalysisJobModel.name)
    private readonly jobModel: Model<AnalysisJobDocument>,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Inject(AnalysisService)
    private readonly analysisService: AnalysisService,
    @Inject(SourcesService)
    private readonly sourcesService: SourcesService,
    @Optional()
    @Inject(AIService)
    private readonly aiService?: AIService,
    @Optional()
    @InjectModel(SourceArtifact.name)
    private readonly artifactModel?: Model<SourceArtifactDocument>,
    @Optional()
    @InjectModel(Project.name)
    private readonly projectModel?: Model<ProjectDocument>
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const result = await this.purgeOrphanBlueprints();
      if (result.deletedBlueprints > 0) {
        console.log(`Cleaned up ${result.deletedBlueprints} orphan blueprint(s) and ${result.deletedExports} orphan export(s) on startup`);
      }
    } catch (err: any) {
      console.warn('Failed to purge orphan blueprints on startup:', err.message);
    }
  }

  private aiProviderManager: AIProviderManager | null = null;

  private async initializeAIProvider(consent?: Partial<ModelConsent>): Promise<void> {
    const isExternal = consent?.externalLlmEnabled === true;
    const consentPayload: Record<string, any> = {
      externalLlmEnabled: isExternal,
      ...consent,
    };
    if (isExternal) {
      consentPayload.consentGrantedAt = consent?.consentGrantedAt || new Date().toISOString();
      consentPayload.allowedProviders = (consent?.allowedProviders && consent.allowedProviders.length > 0)
        ? consent.allowedProviders
        : ['openai-compatible', 'mock'];
      consentPayload.redactionRulesAcknowledged = consent?.redactionRulesAcknowledged ?? true;
    }

    const consentSchema = ModelConsentSchema.parse(consentPayload);
    
    this.aiProviderManager = createProviderManager({ consent: consentSchema });
    await this.aiProviderManager.initialize('mock');
  }

  async validateIntake(
    ownerId: string,
    projectId: string,
    dto: GenerateBlueprintDto
  ): Promise<void> {
    // Verify project ownership
    await this.projectsService.findById(ownerId, projectId);

    // Get source artifact
    await this.sourcesService.findById(ownerId, projectId, dto.sourceArtifactId);

    // Get investigation findings
    const findingDocs = await this.analysisService.listFindings(ownerId, projectId);

    // Validate reviewed finding IDs - only accepted findings can be included
    const findingMap = new Map(findingDocs.map(f => [f.findingId, f]));
    for (const fid of dto.reviewedFindingIds) {
      const finding = findingMap.get(fid);
      if (!finding) {
        throw new NotFoundException(`Finding ${fid} not found`);
      }
      if (finding.reviewStatus !== 'accepted') {
        throw new BadRequestException(`Finding ${fid} is not accepted (status: ${finding.reviewStatus})`);
      }
    }

    // Validate AI provider configuration
    const aiProvider = dto.generationOptions?.aiProvider;
    const enableAI = dto.generationOptions?.enableAI === true || (dto.generationOptions?.deterministic === false && (this.aiService?.isAvailable() ?? false));

    // Reject external AI provider if not explicitly enabled with valid consent
    if (aiProvider === 'external' && !enableAI) {
      throw new BadRequestException('External AI provider requires enableAI: true and valid consent');
    }
  }

  async generateBlueprint(
    ownerId: string,
    projectId: string,
    dto: GenerateBlueprintDto
  ): Promise<AssemblyResult> {
    // Verify project ownership
    const project = await this.projectsService.findById(ownerId, projectId);

    // Get source artifact
    const artifact = await this.sourcesService.findById(ownerId, projectId, dto.sourceArtifactId);

    // Get investigation findings and evidence
    const findingDocs = await this.analysisService.listFindings(ownerId, projectId);
    const evidenceDocs = await this.analysisService.listEvidence(ownerId, projectId);

    // Validate reviewed finding IDs - only accepted findings can be included
    const findingMap = new Map(findingDocs.map(f => [f.findingId, f]));
    for (const fid of dto.reviewedFindingIds) {
      const finding = findingMap.get(fid);
      if (!finding) {
        throw new NotFoundException(`Finding ${fid} not found`);
      }
      if (finding.reviewStatus !== 'accepted') {
        throw new BadRequestException(`Finding ${fid} is not accepted (status: ${finding.reviewStatus})`);
      }
    }

    // Validate AI provider configuration
    const aiProvider = dto.generationOptions?.aiProvider;
    const enableAI = dto.generationOptions?.enableAI === true || (dto.generationOptions?.deterministic === false && (this.aiService?.isAvailable() ?? false));
    const aiConsent = dto.generationOptions?.consent || (enableAI ? {
      externalLlmEnabled: true,
      consentGrantedAt: new Date().toISOString(),
      allowedProviders: ['openai-compatible', 'mock'],
      redactionRulesAcknowledged: true,
      acknowledgedConsent: true
    } : undefined);

    // Reject external AI provider if not explicitly enabled with valid consent
    if (aiProvider === 'external' && !enableAI) {
      throw new BadRequestException('External AI provider requires enableAI: true and valid consent');
    }

    if (enableAI) {
      await this.initializeAIProvider(aiConsent);
      if (!this.aiProviderManager || !this.aiProviderManager.getConsent().externalLlmEnabled) {
        throw new BadRequestException('AI generation requires explicit consent with valid configuration');
      }
    }

    // Convert Mongoose documents to Blueprint types
    const findings = findingDocs.map(f => ({
      findingId: f.findingId,
      category: f.category as 'feature' | 'screen' | 'api' | 'data_entity' | 'workflow' | 'security',
      title: f.title,
      statement: f.statement,
      epistemicStatus: f.epistemicStatus as 'observed' | 'inferred' | 'proposed' | 'unknown',
      confidence: f.confidence,
      confidenceBasis: f.confidenceBasis,
      evidenceIds: f.evidenceIds,
      limitations: f.limitations
    }));

    const evidence = evidenceDocs.map(e => ({
      evidenceId: e.evidenceId,
      sourceArtifactId: e.sourceArtifactId,
      sourceLocator: e.sourceLocator,
      observationType: e.observationType as 'ast_export' | 'string_literal' | 'ipc_channel' | 'network_call' | 'config_manifest',
      tool: e.tool,
      toolVersion: e.toolVersion,
      digest: e.digest,
      dataSnippet: e.dataSnippet,
      limitations: e.limitations
    }));

    // Determine if user explicitly provided a target stack
    const userProvidedStack = !!(dto.targetStack?.frontend?.trim() || dto.targetStack?.backend?.trim() || dto.targetStack?.database?.trim());

    // Resolve target stack with artifact-aware defaults
    let resolvedStack: TargetStack;
    if (userProvidedStack) {
      // User explicitly provided stack values - use those with project/artifact fallbacks
      resolvedStack = {
        frontend: dto.targetStack!.frontend?.trim() || project.targetStack?.frontend || '',
        backend: dto.targetStack!.backend?.trim() || project.targetStack?.backend || '',
        database: dto.targetStack!.database?.trim() || project.targetStack?.database || ''
      };
    } else if (project.targetStack?.frontend || project.targetStack?.backend || project.targetStack?.database) {
      // Project has a saved stack (from previous blueprint generation) - use it
      resolvedStack = {
        frontend: project.targetStack.frontend || '',
        backend: project.targetStack.backend || '',
        database: project.targetStack.database || ''
      };
    } else {
      // No user override and no project stack - infer from artifact format
      const artifactFormat = artifact.detectedFormat as SourceArtifactFormat;
      resolvedStack = getDefaultStackForArtifact(artifactFormat, project.name, project.description);
    }

    // Ensure all fields have values (fallback to artifact-aware defaults if partial)
    if (!resolvedStack.frontend || !resolvedStack.backend || !resolvedStack.database) {
      const artifactFormat = artifact.detectedFormat as SourceArtifactFormat;
      const defaults = getDefaultStackForArtifact(artifactFormat, project.name, project.description);
      resolvedStack = {
        frontend: resolvedStack.frontend || defaults.frontend,
        backend: resolvedStack.backend || defaults.backend,
        database: resolvedStack.database || defaults.database
      };
    }

    // Save resolved stack to project if user provided explicit values
    if (userProvidedStack) {
      await this.projectsService.update(ownerId, projectId, { targetStack: resolvedStack }).catch(() => {});
    }

    // Prepare assembly input
    const input: BlueprintAssemblyInput = {
      projectId,
      projectName: project.name,
      projectDescription: project.description,
      targetStack: resolvedStack,
      intendedUse: project.intendedUse,
      sourceArtifact: {
        kind: artifact.detectedFormat || 'javascript-electron',
        sha256: artifact.sha256,
        analysisStatus: 'completed',
        reaVersion: '6.9.0'
      },
      findings,
      evidence,
      reviewedFindingIds: dto.reviewedFindingIds,
      userCorrections: new Map(),
      generationOptions: {
        ...dto.generationOptions,
        deterministic: !enableAI // Force deterministic when AI is disabled
      }
    };

    // Assemble blueprint (deterministic by default)
    const result = assembleBlueprint(input);

    // Store whether user explicitly provided stack for AI recommendation logic
    (result.blueprint as any)._userProvidedStack = userProvidedStack;

    // If AI is enabled and provider is available, enrich blueprint with LLM reasoning
    if (enableAI && this.aiService) {
      result.blueprint = await this.aiService.enrichBlueprint(result.blueprint, resolvedStack, { enableAI: true });
    }

    // Validate blueprint
    const validation = validateBlueprint(result.blueprint);
    if (!validation.passed) {
      result.blueprint.quality = generateQualityReport(validation);
      result.qualityReport = result.blueprint.quality;
    }

    // Persist blueprint
    await this.saveBlueprint(projectId, result.blueprint);

    return result;
  }

  async saveBlueprint(projectId: string, blueprint: Blueprint): Promise<BlueprintDocument> {
    // Get next revision number with retry for concurrency
    let revision: number;
    let blueprintDoc: BlueprintDocument;
    let maxRetries = 5;
    
    while (maxRetries > 0) {
      try {
        const latestBlueprint = await this.blueprintModel
          .findOne({ projectId })
          .sort({ revision: -1 })
          .exec();

        revision = (latestBlueprint?.revision || 0) + 1;

        blueprintDoc = new this.blueprintModel({
          projectId,
          revision,
          schemaVersion: blueprint.schemaVersion,
          blueprintId: blueprint.blueprintId,
          status: blueprint.quality.status === 'fail' ? 'qa_failed' : 'draft',
          projectMeta: blueprint.project,
          source: blueprint.source,
          findings: blueprint.findings,
          evidence: blueprint.evidence,
          features: blueprint.features,
          requirements: blueprint.requirements,
          screenSpecs: blueprint.screenSpecs,
          userWorkflows: blueprint.userWorkflows,
          architecture: blueprint.architecture,
          databaseDesign: blueprint.databaseDesign,
          apiContracts: blueprint.apiContracts,
          businessRules: blueprint.businessRules,
          phases: blueprint.phases,
          tasks: blueprint.tasks,
          testSpecifications: blueprint.testSpecifications,
          decisions: blueprint.decisions,
          blockers: blueprint.blockers,
          unknowns: blueprint.unknowns,
          gaps: blueprint.gaps,
          resolvedGaps: (blueprint as any).resolvedGaps || [],
          aiEnrichment: (blueprint as any).aiEnrichment,
          quality: blueprint.quality as QualityReport,
          generation: blueprint.generation
        });

        return await blueprintDoc.save();
      } catch (err: any) {
        if (err.code === 11000 && err.keyPattern?.revision) {
          // Duplicate revision - retry
          maxRetries--;
          if (maxRetries === 0) throw err;
          // Small delay to reduce contention
          await new Promise(r => setTimeout(r, Math.random() * 50));
        } else {
          throw err;
        }
      }
    }
    
    throw new Error('Failed to save blueprint after retries');
  }

  async listBlueprints(ownerId: string, projectId: string): Promise<BlueprintDocument[]> {
    await this.projectsService.findById(ownerId, projectId);
    await this.purgeOrphanBlueprints(ownerId, projectId);
    return this.blueprintModel
      .find({ projectId })
      .sort({ revision: -1 })
      .exec();
  }

  async purgeOrphanBlueprints(ownerId?: string, projectId?: string): Promise<{ deletedBlueprints: number; deletedExports: number }> {
    let deletedBlueprints = 0;
    let deletedExports = 0;
    const exportsDir = path.resolve(getProjectRoot(), 'storage', 'exports');

    if (projectId) {
      if (ownerId) {
        await this.projectsService.findById(ownerId, projectId);
      }

      // Check active artifacts for this project
      const activeArtifacts = this.artifactModel
        ? await this.artifactModel.find({ projectId, status: { $ne: 'deleted' } }).exec()
        : (ownerId ? await this.sourcesService.findByProject(ownerId, projectId) : []);

      const activeHashes = new Set(activeArtifacts.map(a => a.sha256));

      // Find all blueprints for this project
      const blueprints = await this.blueprintModel.find({ projectId }).exec();

      for (const bp of blueprints) {
        const isOrphan = activeArtifacts.length === 0 || !activeHashes.has(bp.source?.sha256);
        if (isOrphan) {
          const targetIds = Array.from(new Set([bp.blueprintId, bp._id.toString()]));

          const exports = await this.exportModel.find({
            projectId,
            blueprintId: { $in: targetIds }
          }).exec();

          for (const exp of exports) {
            if (exp.storagePath && fs.existsSync(exp.storagePath)) {
              try { fs.unlinkSync(exp.storagePath); } catch {}
            }
            const zipPath = path.join(exportsDir, `${exp.exportId}.zip`);
            if (fs.existsSync(zipPath)) {
              try { fs.unlinkSync(zipPath); } catch {}
            }
            const folderPath = path.join(exportsDir, exp.exportId);
            if (fs.existsSync(folderPath)) {
              try { fs.rmSync(folderPath, { recursive: true, force: true }); } catch {}
            }
            deletedExports++;
          }

          await this.exportModel.deleteMany({ projectId, blueprintId: { $in: targetIds } }).exec();
          await this.progressTrackerModel.deleteMany({ projectId, blueprintId: { $in: targetIds } }).exec();
          await this.blueprintModel.deleteOne({ _id: bp._id }).exec();
          deletedBlueprints++;
        }
      }
    } else {
      // System-wide orphan purge
      const allBlueprints = await this.blueprintModel.find({}).exec();
      for (const bp of allBlueprints) {
        const bpProjectId = bp.projectId;
        let isOrphan = false;

        try {
          if (this.projectModel && Types.ObjectId.isValid(bpProjectId)) {
            const project = await this.projectModel.findOne({
              _id: new Types.ObjectId(bpProjectId),
              status: { $ne: 'tombstoned' }
            }).exec();
            if (!project) isOrphan = true;
          }

          if (!isOrphan && this.artifactModel) {
            const activeCount = await this.artifactModel.countDocuments({
              projectId: bpProjectId,
              status: { $ne: 'deleted' }
            }).exec();
            if (activeCount === 0) {
              isOrphan = true;
            } else if (bp.source?.sha256) {
              const matching = await this.artifactModel.countDocuments({
                projectId: bpProjectId,
                sha256: bp.source.sha256,
                status: { $ne: 'deleted' }
              }).exec();
              if (matching === 0) isOrphan = true;
            }
          }
        } catch {
          isOrphan = true;
        }

        if (isOrphan) {
          const targetIds = Array.from(new Set([bp.blueprintId, bp._id.toString()]));
          const exports = await this.exportModel.find({
            projectId: bpProjectId,
            blueprintId: { $in: targetIds }
          }).exec();

          for (const exp of exports) {
            if (exp.storagePath && fs.existsSync(exp.storagePath)) {
              try { fs.unlinkSync(exp.storagePath); } catch {}
            }
            const zipPath = path.join(exportsDir, `${exp.exportId}.zip`);
            if (fs.existsSync(zipPath)) {
              try { fs.unlinkSync(zipPath); } catch {}
            }
            const folderPath = path.join(exportsDir, exp.exportId);
            if (fs.existsSync(folderPath)) {
              try { fs.rmSync(folderPath, { recursive: true, force: true }); } catch {}
            }
            deletedExports++;
          }

          await this.exportModel.deleteMany({ projectId: bpProjectId, blueprintId: { $in: targetIds } }).exec();
          await this.progressTrackerModel.deleteMany({ projectId: bpProjectId, blueprintId: { $in: targetIds } }).exec();
          await this.blueprintModel.deleteOne({ _id: bp._id }).exec();
          deletedBlueprints++;
        }
      }
    }

    return { deletedBlueprints, deletedExports };
  }

  async getBlueprint(ownerId: string, projectId: string, blueprintId: string): Promise<BlueprintDocument> {
    await this.projectsService.findById(ownerId, projectId);

    // blueprintId can be either the MongoDB _id or the blueprintId field
    let blueprint: BlueprintDocument | null;

    if (Types.ObjectId.isValid(blueprintId)) {
      blueprint = await this.blueprintModel
        .findOne({ _id: new Types.ObjectId(blueprintId), projectId })
        .exec();
    } else {
      blueprint = await this.blueprintModel
        .findOne({ projectId, blueprintId })
        .sort({ revision: -1 })
        .exec();
    }

    if (!blueprint) {
      throw new NotFoundException('Blueprint not found');
    }

    return blueprint;
  }

  async getBlueprintByRevision(ownerId: string, projectId: string, revision: number): Promise<BlueprintDocument> {
    await this.projectsService.findById(ownerId, projectId);

    const blueprint = await this.blueprintModel
      .findOne({ projectId, revision })
      .exec();

    if (!blueprint) {
      throw new NotFoundException(`Blueprint revision ${revision} not found`);
    }

    return blueprint;
  }

  async deleteBlueprint(ownerId: string, projectId: string, blueprintId: string, revision?: number): Promise<void> {
    // a. Verify project ownership
    await this.projectsService.findById(ownerId, projectId);

    const isMongoId = Types.ObjectId.isValid(blueprintId);
    let targetDoc: BlueprintDocument | null = null;

    if (isMongoId) {
      targetDoc = await this.blueprintModel
        .findOne({ _id: new Types.ObjectId(blueprintId), projectId })
        .exec();
    } else if (revision !== undefined && !isNaN(revision)) {
      targetDoc = await this.blueprintModel
        .findOne({ blueprintId, projectId, revision })
        .exec();
    } else {
      targetDoc = await this.blueprintModel
        .findOne({ blueprintId, projectId })
        .sort({ revision: -1 })
        .exec();
    }

    if (!targetDoc) {
      throw new NotFoundException('Blueprint not found');
    }

    const canonicalBlueprintId = targetDoc.blueprintId;
    const targetRevision = targetDoc.revision;

    // Clean up associated jobs for this blueprint
    await this.jobModel.deleteMany({
      projectId,
      kind: { $in: ['blueprint.generate', 'blueprint.enrich'] },
      $or: [
        { 'payload.blueprintId': canonicalBlueprintId },
        { resultRef: canonicalBlueprintId }
      ]
    }).exec();

    // b. Find all exports for THIS specific blueprint revision
    const exports = await this.exportModel.find({
      projectId,
      blueprintId: canonicalBlueprintId,
      blueprintRevision: targetRevision
    }).exec();

    // c. For each export, physically remove its .zip file and folder from storage/exports/ using fs.unlinkSync / fs.rmSync if they exist on disk
    const exportsDir = path.resolve(getProjectRoot(), 'storage', 'exports');
    for (const exp of exports) {
      if (exp.storagePath && fs.existsSync(exp.storagePath)) {
        try {
          fs.unlinkSync(exp.storagePath);
        } catch (err: any) {
          console.warn(`Failed to unlink storagePath ${exp.storagePath}:`, err.message);
        }
      }
      const zipPath = path.join(exportsDir, `${exp.exportId}.zip`);
      if (fs.existsSync(zipPath)) {
        try {
          fs.unlinkSync(zipPath);
        } catch (err: any) {
          console.warn(`Failed to unlink zip ${zipPath}:`, err.message);
        }
      }
      const folderPath = path.join(exportsDir, exp.exportId);
      if (fs.existsSync(folderPath)) {
        try {
          fs.rmSync(folderPath, { recursive: true, force: true });
        } catch (err: any) {
          console.warn(`Failed to remove export folder ${folderPath}:`, err.message);
        }
      }
    }

    // d. Delete export records for this specific blueprint revision
    await this.exportModel.deleteMany({
      projectId,
      blueprintId: canonicalBlueprintId,
      blueprintRevision: targetRevision
    }).exec();

    // e. Delete progress tracker records for this specific blueprint revision
    await this.progressTrackerModel.deleteMany({
      projectId,
      blueprintId: canonicalBlueprintId,
      blueprintRevision: targetRevision
    }).exec();

    // f. Delete ONLY the target blueprint document by its unique _id
    const result = await this.blueprintModel.deleteOne({ _id: targetDoc._id }).exec();

    if (result.deletedCount === 0) {
      throw new NotFoundException('Blueprint not found');
    }
  }

  async validateBlueprint(ownerId: string, projectId: string, blueprintId: string): Promise<{ passed: boolean; errors: string[]; warnings: string[] }> {
    const blueprintDoc = await this.getBlueprint(ownerId, projectId, blueprintId);

    // Convert Mongoose document to Blueprint type
    const blueprint: Blueprint = {
      schemaVersion: blueprintDoc.schemaVersion,
      blueprintId: blueprintDoc.blueprintId,
      project: blueprintDoc.projectMeta,
      source: blueprintDoc.source,
      findings: blueprintDoc.findings,
      evidence: blueprintDoc.evidence,
      features: blueprintDoc.features,
      requirements: blueprintDoc.requirements,
      screenSpecs: blueprintDoc.screenSpecs,
      userWorkflows: blueprintDoc.userWorkflows,
      architecture: blueprintDoc.architecture,
      databaseDesign: blueprintDoc.databaseDesign,
      apiContracts: blueprintDoc.apiContracts,
      businessRules: blueprintDoc.businessRules,
      phases: blueprintDoc.phases,
      tasks: blueprintDoc.tasks,
      testSpecifications: blueprintDoc.testSpecifications,
      decisions: blueprintDoc.decisions,
      blockers: blueprintDoc.blockers,
      unknowns: blueprintDoc.unknowns,
      gaps: blueprintDoc.gaps,
      resolvedGaps: (blueprintDoc as any).resolvedGaps || [],
      aiEnrichment: (blueprintDoc as any).aiEnrichment,
      quality: blueprintDoc.quality as QualityReport,
      generation: blueprintDoc.generation
    };

    const validation = validateBlueprint(blueprint);
    return {
      passed: validation.passed,
      errors: validation.errors.map((e: any) => e.message),
      warnings: validation.warnings.map((w: any) => w.message)
    };
  }

  async getBlueprintDocuments(ownerId: string, projectId: string, blueprintId: string): Promise<{ path: string; content: string }[]> {
    const blueprintDoc = await this.getBlueprint(ownerId, projectId, blueprintId);

    const blueprint: Blueprint = {
      schemaVersion: blueprintDoc.schemaVersion,
      blueprintId: blueprintDoc.blueprintId,
      project: blueprintDoc.projectMeta,
      source: blueprintDoc.source,
      findings: blueprintDoc.findings,
      evidence: blueprintDoc.evidence,
      features: blueprintDoc.features,
      requirements: blueprintDoc.requirements,
      screenSpecs: blueprintDoc.screenSpecs,
      userWorkflows: blueprintDoc.userWorkflows,
      architecture: blueprintDoc.architecture,
      databaseDesign: blueprintDoc.databaseDesign,
      apiContracts: blueprintDoc.apiContracts,
      businessRules: blueprintDoc.businessRules,
      phases: blueprintDoc.phases,
      tasks: blueprintDoc.tasks,
      testSpecifications: blueprintDoc.testSpecifications,
      decisions: blueprintDoc.decisions,
      blockers: blueprintDoc.blockers,
      unknowns: blueprintDoc.unknowns,
      gaps: blueprintDoc.gaps,
      resolvedGaps: (blueprintDoc as any).resolvedGaps || [],
      aiEnrichment: (blueprintDoc as any).aiEnrichment,
      quality: blueprintDoc.quality as QualityReport,
      generation: blueprintDoc.generation
    };

    const { renderAllDocuments } = await import('@reforge/docs-renderer');
    const docs = await renderAllDocuments(blueprint);

    // If rich AI staged documents exist on this blueprint, overlay them onto rendered docs
    const stagedDocs = (blueprintDoc as any).aiEnrichment?.stagedDocuments || blueprint.aiEnrichment?.stagedDocuments;
    if (Array.isArray(stagedDocs) && stagedDocs.length > 0) {
      for (const staged of stagedDocs) {
        if (!staged.path || !staged.content) continue;
        const targetIdx = docs.findIndex((d) => d.path === staged.path);
        if (targetIdx !== -1) {
          docs[targetIdx] = { path: staged.path, content: staged.content };
        } else {
          docs.push({ path: staged.path, content: staged.content });
        }
      }
    }

    return docs;
  }

  async getBlueprintDocument(ownerId: string, projectId: string, blueprintId: string, documentPath: string): Promise<string> {
    const docs = await this.getBlueprintDocuments(ownerId, projectId, blueprintId);
    // Handle leading slash from wildcard route parameter
    const pathStr = Array.isArray(documentPath) ? documentPath[0] : documentPath;
    const normalizedPath = typeof pathStr === 'string' && pathStr.startsWith('/') ? pathStr.slice(1) : pathStr;
    const doc = docs.find(d => 
      d.path === normalizedPath ||
      (normalizedPath === '00-START-HERE/README.md' && d.path === 'README.md') ||
      (normalizedPath === 'README.md' && (d.path === '00-START-HERE/README.md' || d.path === 'README.md'))
    );
    if (!doc) {
      throw new NotFoundException(`Document ${normalizedPath} not found in blueprint`);
    }
    return doc.content;
  }

  async enrichBlueprint(
    ownerId: string,
    projectId: string,
    blueprintId: string,
    targetStack?: { frontend?: string; backend?: string; database?: string }
  ): Promise<{ blueprintId: string; aiEnrichment: any }> {
    const blueprintDoc = await this.getBlueprint(ownerId, projectId, blueprintId);

    // Convert Mongoose document to Blueprint type
    const blueprint: any = {
      schemaVersion: blueprintDoc.schemaVersion,
      blueprintId: blueprintDoc.blueprintId,
      project: blueprintDoc.projectMeta,
      source: blueprintDoc.source,
      findings: blueprintDoc.findings,
      evidence: blueprintDoc.evidence,
      features: blueprintDoc.features,
      requirements: blueprintDoc.requirements,
      screenSpecs: blueprintDoc.screenSpecs,
      userWorkflows: blueprintDoc.userWorkflows,
      architecture: blueprintDoc.architecture,
      databaseDesign: blueprintDoc.databaseDesign,
      apiContracts: blueprintDoc.apiContracts,
      businessRules: blueprintDoc.businessRules,
      phases: blueprintDoc.phases,
      tasks: blueprintDoc.tasks,
      testSpecifications: blueprintDoc.testSpecifications,
      decisions: blueprintDoc.decisions,
      blockers: blueprintDoc.blockers,
      unknowns: blueprintDoc.unknowns,
      gaps: blueprintDoc.gaps,
      quality: blueprintDoc.quality,
      generation: blueprintDoc.generation,
      resolvedGaps: (blueprintDoc as any).resolvedGaps || [],
      aiEnrichment: (blueprintDoc as any).aiEnrichment
    };

    // Enrich with AI
    const enriched = await this.aiService?.enrichBlueprint(blueprint, targetStack, { enableAI: true });

    if (enriched) {
      // Save the enriched blueprint as a new revision
      await this.saveBlueprint(projectId, enriched);
      return {
        blueprintId: enriched.blueprintId,
        aiEnrichment: enriched.aiEnrichment
      };
    }

    return {
      blueprintId: blueprint.blueprintId,
      aiEnrichment: blueprint.aiEnrichment
    };
  }

  async updateBlueprintProject(
    ownerId: string,
    projectId: string,
    blueprintId: string,
    data: { name?: string; description?: string; targetStack?: { frontend?: string; backend?: string; database?: string }; intendedUse?: string }
  ): Promise<{ blueprintId: string; projectMeta: any }> {
    await this.projectsService.findById(ownerId, projectId);

    const filter: any = {
      projectId,
      $or: [
        { blueprintId },
        ...(Types.ObjectId.isValid(blueprintId) ? [{ _id: new Types.ObjectId(blueprintId) }] : [])
      ]
    };

    const blueprintDoc = await this.blueprintModel.findOne(filter).exec();
    if (!blueprintDoc) {
      throw new NotFoundException('Blueprint not found');
    }

    const projectMeta = blueprintDoc.projectMeta || {};
    if (data.name !== undefined) projectMeta.name = data.name;
    if (data.description !== undefined) projectMeta.description = data.description;
    if (data.targetStack !== undefined) projectMeta.targetStack = data.targetStack;
    if (data.intendedUse !== undefined) projectMeta.intendedUse = data.intendedUse;

    await this.blueprintModel.updateOne(filter, { $set: { projectMeta } }).exec();

    return {
      blueprintId: blueprintDoc.blueprintId,
      projectMeta
    };
  }
}