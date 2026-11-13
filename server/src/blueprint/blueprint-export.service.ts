import { Injectable, NotFoundException, BadRequestException, ConflictException, Inject, Optional, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BlueprintExportModel, BlueprintExportDocument } from './schemas/blueprint-export.schema.js';
import { BlueprintModel, BlueprintDocument } from './schemas/blueprint.schema.js';
import { ProgressTrackerModel, ProgressTrackerDocument } from './schemas/progress-tracker.schema.js';
import { BlueprintService, GenerateBlueprintDto } from './blueprint.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { AnalysisService } from '../analysis/analysis.service.js';
import { SourcesService } from '../sources/sources.service.js';
import { AIService } from '../ai/ai.service.js';
import { Blueprint, DevelopmentTask, QualityReport } from '@reforge/contracts';
import { renderAllDocuments } from '@reforge/docs-renderer';
import * as crypto from 'node:crypto';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipWriter } from './zip-wrapper.js';
import { Readable } from 'node:stream';

import { getProjectRoot } from '../jobs/redis-connection.js';

export interface ExportBlueprintDto {
  blueprintId: string;
  force?: boolean;
}

export interface GenerateExportOptions {
  force?: boolean;
}

export interface ExportManifest {
  exportId: string;
  projectId: string;
  blueprintId: string;
  blueprintRevision: number;
  blueprintFingerprint: string;
  createdAt: string;
  formatVersion: string;
  documentPaths: string[];
  checksums: Record<string, string>;
  totalDocuments: number;
  totalSizeBytes: number;
}

@Injectable()
export class BlueprintExportService implements OnModuleInit {
  private readonly exportsDir: string;

  constructor(
    @InjectModel(BlueprintExportModel.name)
    private readonly exportModel: Model<BlueprintExportDocument>,
    @InjectModel(BlueprintModel.name)
    private readonly blueprintModel: Model<BlueprintDocument>,
    @InjectModel(ProgressTrackerModel.name)
    private readonly progressTrackerModel: Model<ProgressTrackerDocument>,
    @Inject(BlueprintService)
    private readonly blueprintService: BlueprintService,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Inject(AnalysisService)
    private readonly analysisService: AnalysisService,
    @Inject(SourcesService)
    private readonly sourcesService: SourcesService,
    @Optional() @Inject(AIService)
    private readonly aiService?: AIService
  ) {
    this.exportsDir = path.resolve(getProjectRoot(), 'storage', 'exports');
    if (!fs.existsSync(this.exportsDir)) {
      fs.mkdirSync(this.exportsDir, { recursive: true });
    }
  }

  async onModuleInit(): Promise<void> {
    // Recover stuck exports on startup
    try {
      const recovered = await this.recoverStuckExports();
      if (recovered > 0) {
        console.log(`Recovered ${recovered} stuck export(s) on startup`);
      }
    } catch (err) {
      console.error('Failed to recover stuck exports on startup:', err);
    }
  }

  async generateExport(
    ownerId: string,
    projectId: string,
    dto: ExportBlueprintDto,
    options?: GenerateExportOptions
  ): Promise<{ exportId: string; status: string }> {
    // Verify project ownership
    await this.projectsService.findById(ownerId, projectId);

    // Get the blueprint
    const blueprintDoc = await this.blueprintService.getBlueprint(ownerId, projectId, dto.blueprintId);

    const isForce = dto.force === true || options?.force === true;

    // Remove any stale exports on disk for older revisions of this blueprint
    const olderRevisionExports = await this.exportModel
      .find({
        projectId,
        blueprintId: blueprintDoc.blueprintId,
        blueprintRevision: { $ne: blueprintDoc.revision }
      })
      .exec();

    for (const stale of olderRevisionExports) {
      if (stale.storagePath && fs.existsSync(stale.storagePath)) {
        try { fs.unlinkSync(stale.storagePath); } catch {}
      }
      const staleZip = path.join(this.exportsDir, `${stale.exportId}.zip`);
      if (fs.existsSync(staleZip)) {
        try { fs.unlinkSync(staleZip); } catch {}
      }
      const staleFolder = path.join(this.exportsDir, stale.exportId);
      if (fs.existsSync(staleFolder)) {
        try { fs.rmSync(staleFolder, { recursive: true, force: true }); } catch {}
      }
      await this.exportModel.deleteOne({ _id: stale._id }).exec();
    }

    // Check if export already exists for this blueprint revision
    const existingExport = await this.exportModel
      .findOne({ projectId, blueprintId: blueprintDoc.blueprintId, blueprintRevision: blueprintDoc.revision })
      .exec();

    if (existingExport) {
      if (isForce) {
        if (existingExport.storagePath && fs.existsSync(existingExport.storagePath)) {
          try { fs.unlinkSync(existingExport.storagePath); } catch {}
        }
        const existingZip = path.join(this.exportsDir, `${existingExport.exportId}.zip`);
        if (fs.existsSync(existingZip)) {
          try { fs.unlinkSync(existingZip); } catch {}
        }
        const existingFolder = path.join(this.exportsDir, existingExport.exportId);
        if (fs.existsSync(existingFolder)) {
          try { fs.rmSync(existingFolder, { recursive: true, force: true }); } catch {}
        }
        await this.exportModel.deleteOne({ _id: existingExport._id }).exec();
      } else {
        // Return existing export if completed and file exists on disk (or storagePath unset)
        if (existingExport.status === 'completed') {
          if (!existingExport.storagePath || fs.existsSync(existingExport.storagePath)) {
            return { exportId: existingExport.exportId, status: existingExport.status };
          }
          // Stale completed record without file on disk; purge and regenerate
          await this.exportModel.deleteOne({ _id: existingExport._id }).exec();
        } else if (existingExport.status === 'generating' || existingExport.status === 'pending') {
          return { exportId: existingExport.exportId, status: existingExport.status };
        }
      }
    }

    // Create new export record
    const exportId = `exp-${crypto.randomBytes(8).toString('hex')}`;
    const exportDoc = new this.exportModel({
      projectId,
      blueprintId: blueprintDoc.blueprintId,
      blueprintRevision: blueprintDoc.revision,
      exportId,
      status: 'pending'
    });
    await exportDoc.save();

    // Start async export generation
    this.processExport(ownerId, projectId, exportId, blueprintDoc).catch(err => {
      console.error(`Export ${exportId} failed:`, err);
    });

    return { exportId, status: 'pending' };
  }

private async processExport(
    ownerId: string,
    projectId: string,
    exportId: string,
    blueprintDoc: BlueprintDocument
  ): Promise<void> {
    const exportDoc = await this.exportModel.findOne({ exportId, projectId }).exec();
    if (!exportDoc) return;

    const exportPath = path.join(this.exportsDir, exportId);
    const zipPath = path.join(this.exportsDir, `${exportId}.zip`);

    try {
      // Update status to generating
      exportDoc.status = 'generating';
      await exportDoc.save();

      // Convert blueprint document to Blueprint type
      const blueprint: Blueprint = this.blueprintDocToBlueprint(blueprintDoc);

      // Render all documents via deterministic docs-renderer
      const documents = await renderAllDocuments(blueprint);

      // Subphase 12.6.5: If AI staged docs are cached on the blueprint, overlay them directly.
      // Otherwise, if AI is available and enabled on this blueprint, generate and overlay them.
      const cachedStagedDocs = (blueprintDoc as any).aiEnrichment?.stagedDocuments || blueprint.aiEnrichment?.stagedDocuments;
      if (Array.isArray(cachedStagedDocs) && cachedStagedDocs.length > 0) {
        for (const staged of cachedStagedDocs) {
          if (!staged.path || !staged.content) continue;
          const targetIdx = documents.findIndex((d) => d.path === staged.path);
          if (targetIdx !== -1) {
            documents[targetIdx] = { path: staged.path, content: staged.content };
          } else {
            documents.push({ path: staged.path, content: staged.content });
          }
        }
      } else {
        // Only invoke external LLM during export if the blueprint explicitly opted into AI enrichment
        const enableAI = Boolean(
          this.aiService &&
          this.aiService.isAvailable() &&
          (blueprint.aiEnrichment?.status === 'success' || blueprint.generation?.deterministic === false)
        );

        if (enableAI && this.aiService) {
          try {
            const stagedDocs = await this.aiService.generateStagedDocumentation(blueprint, { enableAI: true });
            for (const staged of stagedDocs) {
              const targetIdx = documents.findIndex((d) => d.path === staged.path);
              if (targetIdx !== -1) {
                documents[targetIdx] = { path: staged.path, content: staged.content };
              } else {
                documents.push({ path: staged.path, content: staged.content });
              }
            }
          } catch (aiErr: any) {
            // Gracefully fallback to deterministic documents
            console.warn(`[BlueprintExportService] Staged AI doc generation skipped: ${aiErr?.message}`);
          }
        }
      }

      // Create export directory
      if (!fs.existsSync(exportPath)) {
        fs.mkdirSync(exportPath, { recursive: true });
      }

      // Write documents and calculate checksums
      const manifest: ExportManifest = {
        exportId,
        projectId,
        blueprintId: blueprintDoc.blueprintId,
        blueprintRevision: blueprintDoc.revision,
        blueprintFingerprint: blueprint.generation?.inputFingerprint || '',
        createdAt: new Date().toISOString(),
        formatVersion: '1.0.0',
        documentPaths: [],
        checksums: {},
        totalDocuments: 0,
        totalSizeBytes: 0
      };

      // Write each document
      for (const doc of documents) {
        const docPath = path.join(exportPath, doc.path);
        const docDir = path.dirname(docPath);
        if (!fs.existsSync(docDir)) {
          fs.mkdirSync(docDir, { recursive: true });
        }

        const content = doc.content;
        const buffer = Buffer.from(content, 'utf8');

        // Validate path to prevent traversal
        const relativePath = path.relative(exportPath, docPath);
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
          throw new Error(`Invalid document path: ${doc.path}`);
        }

        await fs.promises.writeFile(docPath, buffer);

        // Calculate SHA-256
        const hash = crypto.createHash('sha256').update(buffer).digest('hex');

        manifest.documentPaths.push(doc.path);
        manifest.checksums[doc.path] = hash;
        manifest.totalSizeBytes += buffer.length;
      }

      manifest.totalDocuments = documents.length;

      // Write manifest
      const manifestPath = path.join(exportPath, 'manifest.json');
      const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
      await fs.promises.writeFile(manifestPath, manifestBuffer);
      manifest.checksums['manifest.json'] = crypto.createHash('sha256').update(manifestBuffer).digest('hex');
      manifest.documentPaths.push('manifest.json');
      manifest.totalSizeBytes += manifestBuffer.length;
      manifest.totalDocuments += 1;

      // Create ZIP archive
      const zipPath = path.join(this.exportsDir, `${exportId}.zip`);
      await this.createZipArchive(exportPath, zipPath, manifest);

      // Calculate ZIP checksum
      const zipBuffer = await fs.promises.readFile(zipPath);
      const zipChecksum = crypto.createHash('sha256').update(zipBuffer).digest('hex');

      // Update export record
      exportDoc.status = 'completed';
      exportDoc.storagePath = zipPath;
      exportDoc.fileSizeBytes = zipBuffer.length;
      exportDoc.zipChecksum = zipChecksum;
      exportDoc.manifest = manifest;
      exportDoc.completedAt = new Date();
      const docExists = await this.exportModel.exists({ _id: exportDoc._id });
      if (docExists) {
        await exportDoc.save();
      }
    } catch (err: any) {
      const docExists = await this.exportModel.exists({ _id: exportDoc._id }).catch(() => null);
      if (docExists) {
        exportDoc.status = 'failed';
        exportDoc.errorMessage = err.message;
        await exportDoc.save().catch(() => {});
        throw err;
      }
    } finally {
      // Clean up temporary export directory
      if (fs.existsSync(exportPath)) {
        fs.rmSync(exportPath, { recursive: true, force: true });
      }
    }
  }

private async createZipArchive(sourceDir: string, zipPath: string, manifest: ExportManifest): Promise<void> {
    const writer = new ZipWriter();
    const output = createWriteStream(zipPath);

    // Convert readable stream to writable
    const readable = writer.readable;
    const nodeReadable = Readable.fromWeb(readable as any);

    // Start the pipeline WITHOUT awaiting - we'll await it after finalizing
    const pipelinePromise = pipeline(nodeReadable, output);

    try {
      // Add all files from manifest
      for (const docPath of manifest.documentPaths) {
        const fullPath = path.join(sourceDir, docPath);
        const buffer = await fs.promises.readFile(fullPath);

        // Validate path
        const relativePath = path.relative(sourceDir, fullPath);
        if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
          throw new Error(`Invalid path for ZIP: ${docPath}`);
        }

        // Create a readable stream from the buffer
        const stream = Readable.from(buffer);
        const webReadable = new ReadableStream({
          start(controller) {
            stream.on('data', (chunk) => controller.enqueue(chunk));
            stream.on('end', () => controller.close());
            stream.on('error', (err) => controller.error(err));
          }
        });

        await writer.addEntry({ name: relativePath, readable: webReadable });
      }

      // Finalize the ZIP writer BEFORE awaiting the pipeline
      await writer.finalize();

      // Now await the pipeline to complete
      await pipelinePromise;
    } catch (err) {
      // Ensure writer is closed on error
      await writer.finalize().catch(() => {});
      throw err;
    }
  }

  async getExport(ownerId: string, projectId: string, exportId: string): Promise<BlueprintExportDocument> {
    await this.projectsService.findById(ownerId, projectId);

    const exportDoc = await this.exportModel
      .findOne({ exportId, projectId })
      .exec();

    if (!exportDoc) {
      throw new NotFoundException('Export not found');
    }

    return exportDoc;
  }

  async listExports(ownerId: string, projectId: string, blueprintId?: string): Promise<BlueprintExportDocument[]> {
    await this.projectsService.findById(ownerId, projectId);

    const filter: any = { projectId };
    if (blueprintId) {
      filter.blueprintId = blueprintId;
    }

    return this.exportModel
      .find(filter)
      .sort({ createdAt: -1 })
      .exec();
  }

  async downloadExport(ownerId: string, projectId: string, exportId: string): Promise<{ filePath: string; fileName: string }> {
    const exportDoc = await this.getExport(ownerId, projectId, exportId);

    if (exportDoc.status !== 'completed') {
      throw new BadRequestException('Export is not ready for download');
    }

    if (!exportDoc.storagePath || !fs.existsSync(exportDoc.storagePath)) {
      throw new NotFoundException('Export file not found');
    }

    return {
      filePath: exportDoc.storagePath,
      fileName: `${exportDoc.blueprintId}-v${exportDoc.blueprintRevision}-${exportDoc.exportId}.zip`
    };
  }

  async deleteExport(ownerId: string, projectId: string, exportId: string): Promise<void> {
    await this.projectsService.findById(ownerId, projectId);

    const exportDoc = await this.exportModel
      .findOne({ exportId, projectId })
      .exec();

    if (!exportDoc) {
      throw new NotFoundException('Export not found');
    }

    // Delete physical file if exists
    if (exportDoc.storagePath && fs.existsSync(exportDoc.storagePath)) {
      fs.unlinkSync(exportDoc.storagePath);
    }

    await this.exportModel.deleteOne({ exportId, projectId }).exec();
  }

  /**
   * Recover stuck exports that were left in 'pending' or 'generating' state.
   * This should be called on application startup to recover from crashes.
   * Marks stuck exports as 'failed' with an appropriate error message.
   */
  async recoverStuckExports(): Promise<number> {
    const stuckExports = await this.exportModel
      .find({ status: { $in: ['pending', 'generating'] } })
      .exec();

    let recovered = 0;
    for (const exportDoc of stuckExports) {
      exportDoc.status = 'failed';
      exportDoc.errorMessage = 'Export was interrupted (likely due to server restart or crash). Please retry export generation.';
      await exportDoc.save();
      recovered++;
    }

    return recovered;
  }

  /**
   * Retry a failed export by resetting its status to 'pending' and restarting generation.
   * Only works for exports in 'failed' state.
   */
  async retryExport(ownerId: string, projectId: string, exportId: string): Promise<{ exportId: string; status: string }> {
    await this.projectsService.findById(ownerId, projectId);

    const exportDoc = await this.exportModel
      .findOne({ exportId, projectId })
      .exec();

    if (!exportDoc) {
      throw new NotFoundException('Export not found');
    }

    if (exportDoc.status !== 'failed') {
      throw new BadRequestException('Only failed exports can be retried');
    }

    // Reset to pending and restart generation
    exportDoc.status = 'pending';
    exportDoc.errorMessage = undefined;
    await exportDoc.save();

    // Get the blueprint and restart generation
    const blueprintDoc = await this.blueprintService.getBlueprint(ownerId, projectId, exportDoc.blueprintId);
    this.processExport(ownerId, projectId, exportDoc.exportId, blueprintDoc).catch(err => {
      console.error(`Export retry ${exportId} failed:`, err);
    });

    return { exportId: exportDoc.exportId, status: 'pending' };
  }

  private blueprintDocToBlueprint(blueprintDoc: BlueprintDocument): Blueprint {
    return {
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
  }
}