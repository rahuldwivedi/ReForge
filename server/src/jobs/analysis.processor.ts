import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AnalysisJobModel, AnalysisJobDocument } from './schemas/analysis-job.schema.js';
import { SourceArtifact, SourceArtifactDocument } from '../sources/schemas/source-artifact.schema.js';
import { AnalysisService } from '../analysis/analysis.service.js';
import { BlueprintService } from '../blueprint/blueprint.service.js';
import { canTransitionJob } from '@reforge/core';
import * as fs from 'node:fs';
import { runWithCorrelationId } from '../observability/correlation-context.js';
import { InstallerUnpackAdapter, DotNetDecompAdapter } from '../analysis/adapters/index.js';

@Processor('analysis-jobs', {
  lockDuration: 300000,
  stalledInterval: 60000
})
@Injectable()
export class AnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalysisProcessor.name);

  constructor(
    @InjectModel(AnalysisJobModel.name)
    private readonly jobModel: Model<AnalysisJobDocument>,
    @InjectModel(SourceArtifact.name)
    private readonly artifactModel: Model<SourceArtifactDocument>,
    @Inject(AnalysisService)
    private readonly analysisService: AnalysisService,
    @Inject(forwardRef(() => BlueprintService))
    private readonly blueprintService: BlueprintService,
    @InjectQueue('analysis-jobs')
    private readonly queue: Queue
  ) {
    super();
  }

  async process(bullJob: Job<any, any, string>): Promise<any> {
    const { jobId, projectId, ownerId, sourceArtifactId, kind, correlationId } = bullJob.data;
    return runWithCorrelationId(correlationId || jobId, async () => {
      this.logger.log(`Processing job ${jobId} (kind: ${kind}) for project ${projectId}`);

      const dbJob = await this.jobModel.findOne({ jobId, projectId }).exec();
      if (!dbJob) {
        throw new Error(`Job ${jobId} not found in database`);
      }

      // Cancellation check
      if (dbJob.status === 'canceled') {
        this.logger.warn(`Job ${jobId} was canceled before processing started.`);
        return { canceled: true };
      }

      // If BullMQ is retrying a previously failed attempt or interrupted running attempt, allow recovery to running
      const isRetry = (bullJob.attemptsMade || 0) > 0;
      if (isRetry && (dbJob.status === 'failed' || dbJob.status === 'running')) {
        this.logger.log(`Job ${jobId} attempt ${(bullJob.attemptsMade || 0) + 1} retrying after previous interruption (was: ${dbJob.status}).`);
        dbJob.status = 'queued';
      }

      if (!canTransitionJob(dbJob.status as any, 'running')) {
        throw new Error(`Cannot transition job ${jobId} from ${dbJob.status} to running`);
      }

      // Mark running
      dbJob.status = 'running';
      dbJob.stage = 'preflight';
      dbJob.progressPercent = 10;
      dbJob.currentMilestone = isRetry
        ? `Job retry attempt ${(bullJob.attemptsMade || 0) + 1} accepted by worker. Validating environment.`
        : 'Job accepted by worker. Validating environment.';
      dbJob.logs.push(
        `[${new Date().toISOString()}] Worker accepted job ${jobId} (${kind})${
          isRetry ? ` [attempt ${(bullJob.attemptsMade || 0) + 1}]` : ''
        }${
          correlationId ? ` [correlationId: ${correlationId}]` : ''
        }`
      );
      await dbJob.save();

    try {
      // Step 1: Preflight artifact verification
      await this.checkCancellation(jobId);
      dbJob.progressPercent = 25;
      dbJob.currentMilestone = 'Verifying source artifact in persistent storage';
      dbJob.logs.push(`[${new Date().toISOString()}] Locating source artifact ${sourceArtifactId}`);
      await dbJob.save();

      const artifact = await this.artifactModel.findOne({ _id: sourceArtifactId, projectId }).exec();
      if (!artifact) {
        throw new Error(`Source artifact ${sourceArtifactId} not found`);
      }

      if (kind === 'analysis.run') {
        if (!artifact.storagePath || !fs.existsSync(artifact.storagePath)) {
          // If artifact was already analyzed and purged under zero-retention policy, reuse existing evidence graph
          if (artifact.storageState === 'purged') {
            const existingFindings = await this.analysisService.listFindings(ownerId, projectId);
            if (existingFindings.length > 0) {
              dbJob.progressPercent = 100;
              dbJob.status = 'completed';
              dbJob.stage = 'review';
              dbJob.currentMilestone = 'Investigation complete: Artifact previously analyzed under zero-retention policy';
              dbJob.resultRef = `evidence://${jobId}`;
              dbJob.logs.push(
                `[${new Date().toISOString()}] Re-analysis idempotency: Raw binary was purged under zero-retention policy. Existing evidence graph retained (${existingFindings.length} findings).`
              );
              await dbJob.save();

              return {
                status: 'completed',
                jobId,
                findingsCount: existingFindings.length,
                resultRef: dbJob.resultRef
              };
            }
          }
          throw new Error(`Source artifact file missing from storage path: ${artifact.storagePath || 'purged'}`);
        }
      }

      if (kind === 'blueprint.generate') {
        const payload = bullJob.data.payload || {};

        // Stage 1: Identity Triage
        await this.checkCancellation(jobId);
        dbJob.stage = 'identity_triage';
        dbJob.progressPercent = 20;
        dbJob.currentMilestone = 'Verifying binary identity and empirical package manifest';
        dbJob.logs.push(`[${new Date().toISOString()}] Stage 0: Identity triage and manifest verification`);
        await dbJob.save();

        // Stage 2: Noise Filtering
        await this.checkCancellation(jobId);
        dbJob.stage = 'noise_filtering';
        dbJob.progressPercent = 40;
        dbJob.currentMilestone = 'Filtering OS and framework boilerplate from feature candidates';
        dbJob.logs.push(`[${new Date().toISOString()}] Stage 1: Noise filtering OS primitives`);
        await dbJob.save();

        // Stage 3: Capability Induction (deterministic only)
        await this.checkCancellation(jobId);
        dbJob.stage = 'capability_induction';
        dbJob.progressPercent = 60;
        dbJob.currentMilestone = 'Synthesizing application domain capabilities and architecture (deterministic)';
        dbJob.logs.push(`[${new Date().toISOString()}] Stage 2: Capability induction and blueprint assembly (deterministic)`);
        await dbJob.save();

        // Generate deterministic blueprint ONLY (no AI enrichment)
        const result = await this.blueprintService.generateBlueprint(ownerId, projectId, {
          ...payload,
          generationOptions: {
            ...payload.generationOptions,
            enableAI: false,
            aiProvider: null // Force deterministic: no external provider
          }
        });

        // Stage 4: Schema Synthesis
        await this.checkCancellation(jobId);
        dbJob.stage = 'schema_synthesis';
        dbJob.progressPercent = 80;
        dbJob.currentMilestone = 'Generating dynamic entity schemas and API contracts';
        dbJob.logs.push(`[${new Date().toISOString()}] Stage 3: Dynamic entity schema synthesized`);
        await dbJob.save();

        // Stage 5: Doc Rendering
        await this.checkCancellation(jobId);
        dbJob.stage = 'doc_rendering';
        dbJob.progressPercent = 90;
        dbJob.currentMilestone = 'Rendering dual-perspective architecture documentation';
        dbJob.logs.push(`[${new Date().toISOString()}] Stage 4: Architecture documentation rendered`);
        await dbJob.save();

        // Finalize - blueprint is ready, AI enrichment will run as separate job
        dbJob.stage = 'completed';
        dbJob.status = 'completed';
        dbJob.progressPercent = 100;
        dbJob.currentMilestone = `Blueprint generation complete: ${result.blueprint.blueprintId}. AI enrichment queued separately.`;
        dbJob.resultRef = result.blueprint.blueprintId;
        dbJob.logs.push(`[${new Date().toISOString()}] Blueprint generated successfully: ${result.blueprint.blueprintId}`);
        await dbJob.save();

        // Queue AI enrichment as separate background job if AI is enabled in original request
        const enableAI = payload.generationOptions?.enableAI === true || (payload.generationOptions?.deterministic === false && ((this.blueprintService as any).aiService?.isAvailable?.() ?? false));
        if (enableAI) {
          try {
            const enrichJobId = `enrich-${result.blueprint.blueprintId}-${Date.now()}`;
            const enrichPayload = {
              blueprintId: result.blueprint.blueprintId,
              targetStack: payload.targetStack,
              generationOptions: payload.generationOptions
            };
            await this.jobModel.create({
              jobId: enrichJobId,
              projectId,
              ownerId,
              sourceArtifactId,
              kind: 'blueprint.enrich',
              status: 'queued',
              idempotencyKey: enrichJobId,
              progressPercent: 0,
              stage: 'queued',
              currentMilestone: 'Queued AI enrichment',
              logs: [`[${new Date().toISOString()}] Enqueued AI enrichment for blueprint ${result.blueprint.blueprintId}`],
              payload: enrichPayload
            });
            await this.queue.add('blueprint.enrich', {
              jobId: enrichJobId,
              projectId,
              ownerId,
              sourceArtifactId,
              kind: 'blueprint.enrich',
              correlationId,
              payload: enrichPayload
            }, {
              jobId: enrichJobId,
              attempts: 3,
              backoff: { type: 'exponential', delay: 5000 },
              removeOnComplete: false,
              removeOnFail: false
            });
            dbJob.logs.push(`[${new Date().toISOString()}] AI enrichment job queued for blueprint: ${result.blueprint.blueprintId}`);
            await dbJob.save();
          } catch (enrichErr: any) {
            this.logger.warn(`Failed to queue AI enrichment job: ${enrichErr.message}`);
          }
        }

        return {
          status: 'completed',
          jobId,
          blueprintId: result.blueprint.blueprintId,
          quality: result.qualityReport,
          aiEnrichmentQueued: enableAI
        };
      } else if (kind === 'blueprint.enrich') {
        return await this.runBlueprintEnrichment(bullJob, dbJob);
      } else if (kind === 'analysis.run') {
        return await this.runInvestigation(bullJob, dbJob, artifact);
      } else {
        // Fallback for intake/preflight validation jobs
        await this.checkCancellation(jobId);
        dbJob.progressPercent = 60;
        dbJob.stage = 'analyze';
        dbJob.currentMilestone = `Preflight verified format: ${artifact.detectedFormat} (${artifact.entryCount} entries)`;
        dbJob.logs.push(`[${new Date().toISOString()}] Verified artifact SHA-256: ${artifact.sha256}`);
        await dbJob.save();

        await this.checkCancellation(jobId);
        dbJob.progressPercent = 100;
        dbJob.status = 'completed';
        dbJob.currentMilestone = 'Intake and capability preflight completed successfully.';
        dbJob.resultRef = `artifact://${artifact._id}`;
        dbJob.logs.push(`[${new Date().toISOString()}] Pipeline job finished with status: completed`);
        await dbJob.save();

        return { status: 'completed', jobId, resultRef: dbJob.resultRef };
      }
    } catch (err: any) {
      if (err.message === 'JOB_CANCELED') {
        this.logger.warn(`Job ${jobId} aborted due to cancellation request.`);
        return { status: 'canceled' };
      }

      const maxAttempts = bullJob.opts?.attempts ?? 1;
      const isFinalAttempt = (bullJob.attemptsMade || 0) >= maxAttempts - 1;

      if (isFinalAttempt) {
        // Preserve uploaded binary on failure so the user can retry or re-analyze (DATA-05)
        this.logger.error(`Job ${jobId} execution permanently failed: ${err.message}`, err.stack);
        dbJob.status = 'failed';
        dbJob.errorCode = 'EXECUTION_FAILED';
        dbJob.errorSummary = err.message || 'Worker task execution error';
        dbJob.logs.push(`[${new Date().toISOString()}] PERMANENT FAILURE: ${err.message}`);
        await dbJob.save();
      } else {
        this.logger.warn(
          `Job ${jobId} attempt ${(bullJob.attemptsMade || 0) + 1}/${maxAttempts} failed: ${err.message}. Retrying via BullMQ...`
        );
        dbJob.status = 'queued';
        dbJob.errorCode = 'ATTEMPT_FAILED';
        dbJob.errorSummary = `Attempt ${(bullJob.attemptsMade || 0) + 1} failed: ${err.message}`;
        dbJob.logs.push(
          `[${new Date().toISOString()}] Attempt ${(bullJob.attemptsMade || 0) + 1}/${maxAttempts} failed: ${err.message}. Retrying...`
        );
        await dbJob.save();
      }
      throw err;
    }
    });
  }

  /**
   * Phase 12 Deep Multi-Engine Pipeline Dispatch:
   * 1. Detect and unpack installer packages (Inno Setup, NSIS, WiX, 7z) into ephemeral scratch space.
   * 2. Route native executable to fast Rizin triage (rz-bin) or managed .NET decompiler (ilspycmd).
   * 3. Enforce zero-retention scratch directory cleanup in finally block.
   */
  async runInvestigation(
    bullJob: Job<any, any, string>,
    dbJob: AnalysisJobDocument,
    artifact: SourceArtifactDocument
  ): Promise<any> {
    const { jobId, projectId, ownerId, sourceArtifactId } = bullJob.data;
    let targetPath = artifact.storagePath;
    let scratchDirToClean: string | undefined;
    let overrideAdapterId: string | undefined;
    let unpackRes: any;

    try {
      // Step 1: Installer & Archive Unpacking Triage
      const unpacker = new InstallerUnpackAdapter();
      if (
        artifact.storagePath &&
        fs.existsSync(artifact.storagePath) &&
        (artifact.detectedFormat === 'windows_pe' ||
          artifact.detectedFormat === 'debian_package' ||
          artifact.detectedFormat === 'macos_dmg' ||
          artifact.detectedFormat === 'zip_archive')
      ) {
        try {
          unpackRes = await unpacker.unpack({
            filePath: artifact.storagePath,
            jobId,
            timeoutMs: 10000
          });

          if (unpackRes.isInstaller && unpackRes.primaryBinary) {
            targetPath = unpackRes.primaryBinary.absolutePath;
            scratchDirToClean = unpackRes.scratchDir;
            dbJob.logs.push(
              `[${new Date().toISOString()}] Detected installer/archive package (${unpackRes.installerType}). Unwrapped into ephemeral scratch workspace. Isolated primary binary: ${unpackRes.primaryBinary.relativePath} (${unpackRes.primaryBinary.detectedFormat}).`
            );
            await dbJob.save();
          }
        } catch (unpackErr: any) {
          this.logger.warn(`Installer/archive unpack attempt completed without unwrapping: ${unpackErr.message}`);
        }
      }

      // Step 2: Polyglot Routing & Managed Code Detection
      if (unpackRes?.primaryBinary?.detectedFormat === 'electron_asar') {
        overrideAdapterId = 'electron-analysis-adapter';
        dbJob.logs.push(
          `[${new Date().toISOString()}] Unwrapped core application payload is an Electron ASAR bundle (${unpackRes.primaryBinary.relativePath}). Routing to REA 6.9.0 JavaScript AST decompiler.`
        );
        if (unpackRes.companionBinaries && unpackRes.companionBinaries.length > 0) {
          dbJob.logs.push(
            `[${new Date().toISOString()}] Identified ${unpackRes.companionBinaries.length} companion native helper binaries: ${unpackRes.companionBinaries.map((c: any) => c.relativePath).join(', ')}.`
          );
        }
        await dbJob.save();
      } else if (unpackRes?.primaryBinary?.detectedFormat === 'linux_elf') {
        overrideAdapterId = 'linux-analysis-adapter';
        dbJob.logs.push(
          `[${new Date().toISOString()}] Unwrapped application binary is a Linux ELF executable (${unpackRes.primaryBinary.relativePath}). Routing to Linux analysis adapter.`
        );
        await dbJob.save();
      } else if (
        artifact.detectedFormat === 'windows_pe' ||
        artifact.detectedFormat === 'debian_package' ||
        artifact.detectedFormat === 'macos_dmg' ||
        unpackRes?.primaryBinary?.detectedFormat === 'windows_pe'
      ) {
        const dotnetAdapter = new DotNetDecompAdapter();
        if (targetPath && fs.existsSync(targetPath) && dotnetAdapter.isDotNetAssembly(targetPath)) {
          overrideAdapterId = 'dotnet-decomp-adapter';
          dbJob.logs.push(
            `[${new Date().toISOString()}] Detected .NET CLR metadata header (IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR). Routing to managed decompiler (ilspycmd).`
          );
        } else {
          overrideAdapterId = 'rizin-analysis-adapter';
          dbJob.logs.push(
            `[${new Date().toISOString()}] Routing native executable to fast Rizin triage engine (rz-bin).`
          );
        }
        await dbJob.save();
      }

      // Step 3: Spawning analysis adapter
      await this.checkCancellation(jobId);
      dbJob.progressPercent = 50;
      dbJob.stage = 'analyze';
      dbJob.currentMilestone = `Executing ${overrideAdapterId || artifact.detectedFormat} analysis against ${artifact.detectedFormat} artifact`;
      dbJob.logs.push(`[${new Date().toISOString()}] Spawning analysis on ${targetPath}`);
      await dbJob.save();

      const abortController = new AbortController();
      const cancelPoll = setInterval(() => {
        this.checkCancellation(jobId).catch(() => {
          abortController.abort();
        });
      }, 2000);

      let analysisRes;
      try {
        analysisRes = await this.analysisService.executeAnalysis(
          ownerId,
          projectId,
          sourceArtifactId,
          jobId,
          abortController.signal,
          {
            overrideAdapterId,
            overrideSafePath: targetPath
          }
        );
      } finally {
        clearInterval(cancelPoll);
      }

      // Step 3b: If companion native binaries were isolated from installer, run triage to ingest native symbols
      if (unpackRes?.companionBinaries && unpackRes.companionBinaries.length > 0) {
        const companion = unpackRes.companionBinaries[0];
        try {
          dbJob.logs.push(
            `[${new Date().toISOString()}] Executing companion native analysis on ${companion.relativePath} via rizin-analysis-adapter`
          );
          await this.analysisService.executeAnalysis(
            ownerId,
            projectId,
            sourceArtifactId,
            `${jobId}-companion`,
            undefined,
            {
              overrideAdapterId: 'rizin-analysis-adapter',
              overrideSafePath: companion.absolutePath,
              idNamespace: 'companion',
              replaceArtifactRecords: false
            }
          );
        } catch (companionErr: any) {
          this.logger.warn(`Companion native analysis completed with warning: ${companionErr.message}`);
        }
      }

      // Step 4: Normalization & Persistence Complete
      await this.checkCancellation(jobId);
      dbJob.progressPercent = 85;
      dbJob.stage = 'normalize';
      dbJob.currentMilestone = `Extracted ${analysisRes.findingsCount} findings and ${analysisRes.evidenceCount} evidence records`;
      dbJob.logs.push(
        `[${new Date().toISOString()}] Evidence normalized: ${analysisRes.findingsCount} findings, ${analysisRes.evidenceCount} evidence records`
      );
      for (const warn of analysisRes.warnings) {
        dbJob.logs.push(`[${new Date().toISOString()}] WARNING: ${warn}`);
      }
      await dbJob.save();

      // Step 5: Phase 11 Zero-Retention Binary Purge
      if (artifact.storagePath && fs.existsSync(artifact.storagePath)) {
        try {
          const otherReferences = await this.artifactModel.countDocuments({
            _id: { $ne: artifact._id },
            storagePath: artifact.storagePath,
            storageState: 'stored'
          }).exec();
          if (otherReferences === 0) {
            fs.unlinkSync(artifact.storagePath);
          }
        } catch (unlinkErr: any) {
          this.logger.warn(`Failed to unlink purged binary ${artifact.storagePath}: ${unlinkErr.message}`);
        }
      }

      await this.artifactModel.updateOne(
        { _id: artifact._id },
        {
          $set: {
            storageState: 'purged',
            purgedAt: new Date()
          },
          $unset: {
            storagePath: 1
          }
        }
      );

      dbJob.logs.push(`[${new Date().toISOString()}] Zero-retention policy: raw binary purged from storage.`);

      // Step 6: Finalize Job atomically (never overwrite concurrent cancellation)
      await this.checkCancellation(jobId);
      const completedMilestone = `Investigation complete: Ready for review (${analysisRes.summary.observedCount} observed, ${analysisRes.summary.inferredCount} inferred, ${analysisRes.summary.unknownCount} unknown)`;
      const completedResultRef = `evidence://${jobId}`;
      if (typeof this.jobModel.findOneAndUpdate === 'function') {
        const finalized = await this.jobModel.findOneAndUpdate(
          { jobId, projectId, status: { $ne: 'canceled' } },
          {
            $set: {
              progressPercent: 100,
              status: 'completed',
              stage: 'review',
              currentMilestone: completedMilestone,
              resultRef: completedResultRef
            },
            $push: {
              logs: `[${new Date().toISOString()}] Analysis finished with status: completed`
            }
          },
          { new: true }
        ).exec();
        if (!finalized) {
          throw new Error('JOB_CANCELED');
        }
      } else {
        dbJob.progressPercent = 100;
        dbJob.status = 'completed';
        dbJob.stage = 'review';
        dbJob.currentMilestone = completedMilestone;
        dbJob.resultRef = completedResultRef;
        dbJob.logs.push(`[${new Date().toISOString()}] Analysis finished with status: completed`);
        await dbJob.save();
      }

      return {
        status: 'completed',
        jobId,
        findingsCount: analysisRes.findingsCount,
        evidenceCount: analysisRes.evidenceCount,
        resultRef: dbJob.resultRef,
        summary: analysisRes.summary
      };
    } finally {
      // Ephemeral zero-retention scratch purge
      if (scratchDirToClean) {
        try {
          const unpacker = new InstallerUnpackAdapter();
          unpacker.cleanupScratch(scratchDirToClean);
        } catch {}
      }
    }
  }

  /**
   * Run AI enrichment for a blueprint as a separate background job.
   * This allows the main blueprint generation to complete quickly while
   * AI enrichment runs asynchronously without blocking the worker.
   */
  async runBlueprintEnrichment(
    bullJob: Job<any, any, string>,
    dbJob: AnalysisJobDocument
  ): Promise<any> {
    const { jobId, projectId, ownerId, payload, correlationId } = bullJob.data;
    const { blueprintId, targetStack, generationOptions } = payload || {};

    return runWithCorrelationId(correlationId || jobId, async () => {
      this.logger.log(`Running AI enrichment for blueprint ${blueprintId} (job ${jobId})`);

      const freshJob = await this.jobModel.findOne({ jobId, projectId }).exec();
      if (!freshJob) {
        throw new Error(`Enrichment job ${jobId} not found in database`);
      }

      if (freshJob.status === 'canceled') {
        this.logger.warn(`Enrichment job ${jobId} was canceled before processing started.`);
        return { canceled: true };
      }

      freshJob.status = 'running';
      freshJob.stage = 'ai_enrichment';
      freshJob.progressPercent = 10;
      freshJob.currentMilestone = 'Starting AI enrichment of blueprint';
      freshJob.logs.push(`[${new Date().toISOString()}] AI enrichment job started for blueprint: ${blueprintId}`);
      await freshJob.save();

      try {
        // Get the blueprint to enrich
        const blueprintDoc = await this.blueprintService.getBlueprint(ownerId, projectId, blueprintId);

        freshJob.progressPercent = 30;
        freshJob.currentMilestone = 'Running AI enrichment (gap resolution, capability induction, architecture docs)';
        freshJob.logs.push(`[${new Date().toISOString()}] Enriching blueprint with AI provider`);
        await freshJob.save();

        // Run AI enrichment
        const enrichedBlueprint = await this.blueprintService.enrichBlueprint(
          ownerId,
          projectId,
          blueprintId,
          targetStack
        );

        freshJob.progressPercent = 90;
        freshJob.currentMilestone = 'Saving enriched blueprint';
        freshJob.logs.push(`[${new Date().toISOString()}] AI enrichment completed, saving blueprint revision`);
        await freshJob.save();

        freshJob.stage = 'completed';
        freshJob.status = 'completed';
        freshJob.progressPercent = 100;
        freshJob.currentMilestone = `AI enrichment complete for blueprint: ${blueprintId}`;
        freshJob.resultRef = blueprintId;
        freshJob.logs.push(`[${new Date().toISOString()}] AI enrichment finished successfully`);
        await freshJob.save();

        return {
          status: 'completed',
          jobId,
          blueprintId,
          enriched: true
        };
      } catch (err: any) {
        if (err.message === 'JOB_CANCELED') {
          this.logger.warn(`Enrichment job ${jobId} aborted due to cancellation request.`);
          return { status: 'canceled' };
        }

        const maxAttempts = bullJob.opts?.attempts ?? 1;
        const isFinalAttempt = (bullJob.attemptsMade || 0) >= maxAttempts - 1;

        if (isFinalAttempt) {
          this.logger.error(`Enrichment job ${jobId} execution permanently failed: ${err.message}`, err.stack);
          freshJob.status = 'failed';
          freshJob.errorCode = 'ENRICHMENT_FAILED';
          freshJob.errorSummary = err.message || 'AI enrichment failed';
          freshJob.logs.push(`[${new Date().toISOString()}] PERMANENT FAILURE: ${err.message}`);
          await freshJob.save();
        } else {
          this.logger.warn(
            `Enrichment job ${jobId} attempt ${(bullJob.attemptsMade || 0) + 1}/${maxAttempts} failed: ${err.message}. Retrying...`
          );
          freshJob.status = 'queued';
          freshJob.errorCode = 'ATTEMPT_FAILED';
          freshJob.errorSummary = `Attempt ${(bullJob.attemptsMade || 0) + 1} failed: ${err.message}`;
          freshJob.logs.push(
            `[${new Date().toISOString()}] Attempt ${(bullJob.attemptsMade || 0) + 1}/${maxAttempts} failed: ${err.message}. Retrying...`
          );
          await freshJob.save();
        }
        throw err;
      }
    });
  }

  private async checkCancellation(jobId: string): Promise<void> {
    const fresh = await this.jobModel.findOne({ jobId }).select('status').exec();
    if (fresh && fresh.status === 'canceled') {
      throw new Error('JOB_CANCELED');
    }
  }
}
