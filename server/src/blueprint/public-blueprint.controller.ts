import {
  Controller,
  Get,
  Param,
  Req,
  Res,
  NotFoundException,
  BadRequestException,
  Inject
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Request, Response } from 'express';
import { ProjectsService } from '../projects/projects.service.js';
import { BlueprintModel, BlueprintDocument } from './schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportDocument } from './schemas/blueprint-export.schema.js';
import { Blueprint } from '@reforge/contracts';
import { renderAllDocuments } from '@reforge/docs-renderer';
import { ZipWriter } from './zip-wrapper.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

@Controller('public/blueprints')
export class PublicBlueprintController {
  private readonly exportsDir: string;

  constructor(
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @InjectModel(BlueprintModel.name)
    private readonly blueprintModel: Model<BlueprintDocument>,
    @InjectModel(BlueprintExportModel.name)
    private readonly exportModel: Model<BlueprintExportDocument>
  ) {
    this.exportsDir = path.resolve(process.cwd(), 'storage', 'exports');
    if (!fs.existsSync(this.exportsDir)) {
      fs.mkdirSync(this.exportsDir, { recursive: true });
    }
  }

  private convertToBlueprint(doc: BlueprintDocument): Blueprint {
    return {
      schemaVersion: doc.schemaVersion,
      blueprintId: doc.blueprintId,
      project: doc.projectMeta,
      source: doc.source,
      findings: doc.findings || [],
      evidence: doc.evidence || [],
      features: doc.features || [],
      requirements: doc.requirements || [],
      screenSpecs: doc.screenSpecs || [],
      userWorkflows: doc.userWorkflows || [],
      architecture: doc.architecture || [],
      databaseDesign: doc.databaseDesign || [],
      apiContracts: doc.apiContracts || [],
      businessRules: doc.businessRules || [],
      phases: doc.phases || [],
      tasks: doc.tasks || [],
      testSpecifications: doc.testSpecifications || [],
      decisions: doc.decisions || [],
      blockers: doc.blockers || [],
      unknowns: doc.unknowns || [],
      gaps: doc.gaps || [],
      resolvedGaps: (doc as any).resolvedGaps || [],
      aiEnrichment: (doc as any).aiEnrichment,
      quality: doc.quality as any,
      generation: doc.generation
    };
  }

  private async renderBlueprintDocs(doc: BlueprintDocument): Promise<{ path: string; content: string }[]> {
    const blueprint = this.convertToBlueprint(doc);
    return renderAllDocuments(blueprint);
  }

  @Get()
  async listPublicBlueprints() {
    const publicProjects = await this.projectsService.listPublicProjects(50);
    const results = [];

    for (const project of publicProjects) {
      const projIdStr = project._id.toString();
      const latestBlueprint = await this.blueprintModel
        .findOne({ projectId: projIdStr })
        .sort({ revision: -1 })
        .exec();

      // Only showcase projects that have at least one generated blueprint
      if (!latestBlueprint) {
        continue;
      }

      const findings = latestBlueprint.findings || [];
      const observedCount = findings.filter((f: any) => f.epistemicStatus === 'observed').length;
      const inferredCount = findings.filter((f: any) => f.epistemicStatus === 'inferred').length;

      results.push({
        projectId: projIdStr,
        name: project.name,
        slug: project.slug,
        description: project.description || '',
        intendedUse: project.intendedUse,
        targetStack: project.targetStack || latestBlueprint.projectMeta?.targetStack,
        sourceFormat: latestBlueprint.source?.kind || 'unknown',
        findingsCount: findings.length,
        observedCount,
        inferredCount,
        featuresCount: (latestBlueprint.features || []).length,
        tasksCount: (latestBlueprint.tasks || []).length,
        revision: latestBlueprint.revision,
        generatedAt: latestBlueprint.generation?.generatedAt || (latestBlueprint as any).createdAt,
        updatedAt: (project as any).updatedAt
      });
    }

    return { blueprints: results };
  }

  @Get(':projectId/documents')
  async listPublicDocuments(@Param('projectId') projectId: string) {
    const project = await this.projectsService.findPublicById(projectId);
    const blueprintDoc = await this.blueprintModel
      .findOne({ projectId: project._id.toString() })
      .sort({ revision: -1 })
      .exec();

    if (!blueprintDoc) {
      throw new NotFoundException('No blueprint found for this public project');
    }

    const docs = await this.renderBlueprintDocs(blueprintDoc);
    return {
      documents: docs.map((d) => d.path)
    };
  }

  @Get(':projectId/documents/*path')
  async getPublicDocument(
    @Param('projectId') projectId: string,
    @Req() req: Request
  ) {
    const rawPath = Array.isArray((req.params as any).path)
      ? (req.params as any).path.join('/')
      : ((req.params as any).path || (req.params as any)[0] || (req.params as any).documentPath || '');

    // Strict path traversal and security validation
    if (
      !rawPath ||
      rawPath.includes('..') ||
      rawPath.includes('\0') ||
      path.isAbsolute(rawPath)
    ) {
      throw new BadRequestException('Invalid document path: path traversal detected');
    }

    try {
      const decoded = decodeURIComponent(rawPath);
      if (decoded.includes('..') || decoded.includes('\0')) {
        throw new BadRequestException('Invalid document path: path traversal detected');
      }
    } catch {
      throw new BadRequestException('Invalid document path encoding');
    }

    const project = await this.projectsService.findPublicById(projectId);
    const blueprintDoc = await this.blueprintModel
      .findOne({ projectId: project._id.toString() })
      .sort({ revision: -1 })
      .exec();

    if (!blueprintDoc) {
      throw new NotFoundException('No blueprint found for this public project');
    }

    const docs = await this.renderBlueprintDocs(blueprintDoc);
    const normalizedPath = rawPath.replace(/^\/+/, '');

    const doc = docs.find(
      (d) =>
        d.path === normalizedPath ||
        (normalizedPath === 'README.md' && (d.path === '00-START-HERE/README.md' || d.path === 'README.md')) ||
        (normalizedPath === '00-START-HERE/README.md' && (d.path === 'README.md' || d.path === '00-START-HERE/README.md'))
    );

    if (!doc) {
      throw new NotFoundException(`Document "${normalizedPath}" not found in blueprint`);
    }

    return { content: doc.content };
  }

  @Get(':projectId/download')
  async downloadPublicBlueprint(
    @Param('projectId') projectId: string,
    @Res() res: Response
  ) {
    const project = await this.projectsService.findPublicById(projectId);
    const projIdStr = project._id.toString();

    const blueprintDoc = await this.blueprintModel
      .findOne({ projectId: projIdStr })
      .sort({ revision: -1 })
      .exec();

    if (!blueprintDoc) {
      throw new NotFoundException('No blueprint found for this public project');
    }

    const filename = `reforge-blueprint-${project.slug || 'export'}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // 1. Check if a completed export exists on disk
    const existingExport = await this.exportModel
      .findOne({
        projectId: projIdStr,
        blueprintId: blueprintDoc.blueprintId,
        status: 'completed'
      })
      .sort({ createdAt: -1 })
      .exec();

    if (existingExport?.storagePath && fs.existsSync(existingExport.storagePath)) {
      return res.download(existingExport.storagePath, filename);
    }

    // 2. Generate blueprint ZIP package dynamically in an isolated per-request temp dir (REL-01)
    const docs = await this.renderBlueprintDocs(blueprintDoc);
    const os = await import('node:os');
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reforge-pub-'));
    const tempZipPath = path.join(tempDir, `${blueprintDoc.blueprintId}.zip`);

    const writer = new ZipWriter();
    const output = fs.createWriteStream(tempZipPath);
    const nodeReadable = Readable.fromWeb(writer.readable as any);
    const pipelinePromise = pipeline(nodeReadable, output);

    try {
      for (const doc of docs) {
        const buffer = Buffer.from(doc.content, 'utf8');
        const stream = Readable.from(buffer);
        const webReadable = new ReadableStream({
          start(controller) {
            stream.on('data', (chunk) => controller.enqueue(chunk));
            stream.on('end', () => controller.close());
            stream.on('error', (err) => controller.error(err));
          }
        });
        await writer.addEntry({ name: doc.path, readable: webReadable });
      }

      // Add a manifest.json
      const manifest = {
        projectId: projIdStr,
        blueprintId: blueprintDoc.blueprintId,
        revision: blueprintDoc.revision,
        generatedAt: blueprintDoc.generation?.generatedAt || new Date().toISOString(),
        documentPaths: docs.map((d) => d.path),
        totalDocuments: docs.length
      };
      const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
      const manifestStream = Readable.from(manifestBuf);
      const manifestWebReadable = new ReadableStream({
        start(controller) {
          manifestStream.on('data', (chunk) => controller.enqueue(chunk));
          manifestStream.on('end', () => controller.close());
          manifestStream.on('error', (err) => controller.error(err));
        }
      });
      await writer.addEntry({ name: 'manifest.json', readable: manifestWebReadable });

      await writer.finalize();
      await pipelinePromise;

      return res.download(tempZipPath, filename, () => {
        if (fs.existsSync(tempDir)) {
          fs.rmSync(tempDir, { recursive: true, force: true });
        }
      });
    } catch (err) {
      await writer.finalize().catch(() => {});
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
      throw err;
    }
  }

  @Get(':projectId')
  async getPublicBlueprintDetail(@Param('projectId') projectId: string) {
    const project = await this.projectsService.findPublicById(projectId);
    const projIdStr = project._id.toString();

    const blueprintDoc = await this.blueprintModel
      .findOne({ projectId: projIdStr })
      .sort({ revision: -1 })
      .exec();

    if (!blueprintDoc) {
      throw new NotFoundException('No blueprint found for this public project');
    }

    const docs = await this.renderBlueprintDocs(blueprintDoc);
    const findings = blueprintDoc.findings || [];

    return {
      project: {
        id: projIdStr,
        name: project.name,
        slug: project.slug,
        description: project.description || '',
        intendedUse: project.intendedUse,
        targetStack: project.targetStack || blueprintDoc.projectMeta?.targetStack,
        visibility: 'public' as const,
        updatedAt: (project as any).updatedAt
      },
      blueprint: {
        blueprintId: blueprintDoc.blueprintId,
        revision: blueprintDoc.revision,
        generatedAt: blueprintDoc.generation?.generatedAt || (blueprintDoc as any).createdAt,
        proposedStack: blueprintDoc.projectMeta?.targetStack,
        findingsSummary: {
          total: findings.length,
          observed: findings.filter((f: any) => f.epistemicStatus === 'observed').length,
          inferred: findings.filter((f: any) => f.epistemicStatus === 'inferred').length,
          unknown: findings.filter((f: any) => f.epistemicStatus === 'unknown').length
        },
        featuresCount: (blueprintDoc.features || []).length,
        tasksCount: (blueprintDoc.tasks || []).length
      },
      documents: docs.map((d) => d.path)
    };
  }
}
