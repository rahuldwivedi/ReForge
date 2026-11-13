import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException, Optional } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getProjectRoot } from '../jobs/redis-connection.js';
import { cleanupExportFiles } from '../blueprint/export-storage.helper.js';
import { Project, ProjectDocument } from './schemas/project.schema.js';
import { SourceArtifact, SourceArtifactDocument } from '../sources/schemas/source-artifact.schema.js';
import { FindingModel, FindingDocument } from '../analysis/schemas/finding.schema.js';
import { EvidenceRecordModel, EvidenceRecordDocument } from '../analysis/schemas/evidence-record.schema.js';
import { AnalysisJobModel, AnalysisJobDocument } from '../jobs/schemas/analysis-job.schema.js';
import { BlueprintModel, BlueprintDocument } from '../blueprint/schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportDocument } from '../blueprint/schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerDocument } from '../blueprint/schemas/progress-tracker.schema.js';

export interface CreateProjectDto {
  name: string;
  description?: string;
  intendedUse: string;
  targetStack?: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
}

export interface UpdateProjectDto {
  name?: string;
  description?: string;
  intendedUse?: string;
  visibility?: 'private' | 'public';
  targetStack?: {
    frontend?: string;
    backend?: string;
    database?: string;
  };
}

@Injectable()
export class ProjectsService {
  constructor(
    @InjectModel(Project.name) private projectModel: Model<ProjectDocument>,
    @Optional() @InjectModel(SourceArtifact.name) private artifactModel?: Model<SourceArtifactDocument>,
    @Optional() @InjectModel(FindingModel.name) private findingModel?: Model<FindingDocument>,
    @Optional() @InjectModel(EvidenceRecordModel.name) private evidenceModel?: Model<EvidenceRecordDocument>,
    @Optional() @InjectModel(AnalysisJobModel.name) private jobModel?: Model<AnalysisJobDocument>,
    @Optional() @InjectModel(BlueprintModel.name) private blueprintModel?: Model<BlueprintDocument>,
    @Optional() @InjectModel(BlueprintExportModel.name) private exportModel?: Model<BlueprintExportDocument>,
    @Optional() @InjectModel(ProgressTrackerModel.name) private trackerModel?: Model<ProgressTrackerDocument>,
    @Optional() @InjectConnection() private readonly connection?: Connection
  ) {}

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async create(ownerId: string, dto: CreateProjectDto): Promise<ProjectDocument> {
    if (!dto || typeof dto.name !== 'string' || typeof dto.intendedUse !== 'string') {
      throw new BadRequestException('name and intendedUse must be non-empty strings');
    }
    const slug = this.slugify(dto.name);
    if (!slug) {
      throw new ConflictException('Invalid project name: unable to generate slug');
    }

    const existing = await this.projectModel.findOne({
      ownerId: new Types.ObjectId(ownerId),
      slug
    });
    if (existing) {
      throw new ConflictException(`Project with slug "${slug}" already exists for this user`);
    }

    // Only set targetStack if user explicitly provided it; otherwise leave undefined
    // so it can be dynamically inferred from the uploaded artifact format later
    const targetStack = dto.targetStack && (
      dto.targetStack.frontend || 
      dto.targetStack.backend || 
      dto.targetStack.database
    ) ? dto.targetStack : undefined;

    const project = new this.projectModel({
      ownerId: new Types.ObjectId(ownerId),
      name: dto.name.trim(),
      slug,
      description: dto.description || '',
      intendedUse: dto.intendedUse || 'authorized study',
      targetStack,
      visibility: 'private',
      status: 'active'
    });

    return project.save();
  }

  async list(ownerId: string): Promise<ProjectDocument[]> {
    const projects = await this.projectModel
      .find({
        ownerId: new Types.ObjectId(ownerId),
        status: { $ne: 'tombstoned' }
      })
      .sort({ createdAt: -1 })
      .exec();

    return projects;
  }

  async findById(ownerId: string, projectId: string): Promise<ProjectDocument> {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }

    const project = await this.projectModel.findOne({
      _id: new Types.ObjectId(projectId),
      ownerId: new Types.ObjectId(ownerId),
      status: { $ne: 'tombstoned' }
    }).exec();

    if (!project) {
      throw new NotFoundException('Project not found or inaccessible');
    }

    return project;
  }

  async update(ownerId: string, projectId: string, dto: UpdateProjectDto): Promise<ProjectDocument> {
    const project = await this.findById(ownerId, projectId);

    if (dto.name && dto.name !== project.name) {
      const newSlug = this.slugify(dto.name);
      const existing = await this.projectModel.findOne({
        _id: { $ne: project._id },
        ownerId: new Types.ObjectId(ownerId),
        slug: newSlug
      });
      if (existing) {
        throw new ConflictException(`Project with slug "${newSlug}" already exists`);
      }
      project.name = dto.name.trim();
      project.slug = newSlug;
    }

    if (dto.description !== undefined) project.description = dto.description;
    if (dto.intendedUse !== undefined) project.intendedUse = dto.intendedUse;
    if (dto.visibility !== undefined) {
      if (dto.visibility === 'public') {
        const bpCount = this.blueprintModel
          ? await this.blueprintModel.countDocuments({
              projectId: project._id.toString(),
              status: { $ne: 'deleted' }
            })
          : 0;
        if (bpCount === 0) {
          throw new BadRequestException(
            'A blueprint must be generated before publishing to the Community Showcase. Please generate a blueprint first.'
          );
        }
      }
      project.visibility = dto.visibility;
    }
    if (dto.targetStack) {
      project.targetStack = {
        ...project.targetStack,
        ...dto.targetStack
      };
    }

    project.version += 1;
    return project.save();
  }

  async findPublicById(projectId: string): Promise<ProjectDocument> {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Public project not found');
    }

    const project = await this.projectModel.findOne({
      _id: new Types.ObjectId(projectId),
      visibility: 'public',
      status: { $ne: 'tombstoned' }
    }).exec();

    if (!project) {
      throw new NotFoundException('Public project not found');
    }

    return project;
  }

  async listPublicProjects(limit = 20): Promise<ProjectDocument[]> {
    return this.projectModel
      .find({
        visibility: 'public',
        status: { $ne: 'tombstoned' }
      })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .exec();
  }

  async delete(ownerId: string, projectId: string): Promise<void> {
    const project = await this.findById(ownerId, projectId);
    const idStr = project._id.toString();
    const targetProjectIds = [idStr, projectId];

    // Resolve file targets before the transaction, but never remove them until
    // the database cascade has committed.  This prevents a transient database
    // failure from irreversibly orphaning a user's uploaded artifact.
    const artifactPaths: string[] = [];
    const evidencePaths: string[] = [];
    let exportsToClean: any[] = [];
    try {
      if (this.artifactModel && typeof this.artifactModel.find === 'function') {
        const artifacts = await this.artifactModel.find({ projectId: { $in: targetProjectIds } }).exec();
        for (const art of artifacts) {
          if (art.storagePath && fs.existsSync(art.storagePath)) {
            const otherRefs = await this.artifactModel.countDocuments({
              projectId: { $nin: targetProjectIds },
              storagePath: art.storagePath,
              status: { $ne: 'deleted' }
            }).exec();
            if (otherRefs === 0) {
              artifactPaths.push(art.storagePath);
            }
          }
        }
      }
      if (this.jobModel && typeof this.jobModel.find === 'function') {
        const jobs = await this.jobModel.find({ projectId: { $in: targetProjectIds } }).exec();
        const evidenceDir = path.resolve(getProjectRoot(), 'storage', 'evidence');
        for (const j of jobs) {
          for (const candidate of [`${j.jobId}.json`, `${j.jobId}-companion.json`]) {
            const evPath = path.join(evidenceDir, candidate);
            if (fs.existsSync(evPath)) {
              evidencePaths.push(evPath);
            }
          }
        }
      }
      if (this.exportModel && typeof this.exportModel.find === 'function') {
        exportsToClean = await this.exportModel.find({ projectId: { $in: targetProjectIds } }).exec();
      }
    } catch {
      // File metadata is best-effort; the database cascade below remains the
      // source of truth and is atomic where transactions are available.
    }

    const cascade = async (session?: any) => {
      const runDelete = (model: any, filter: any) => {
        if (!model) return undefined;
        const query = model.deleteMany(filter);
        if (!query) return undefined;
        return session ? query.session(session).exec() : query.exec();
      };
      await Promise.all([
        runDelete(this.artifactModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.findingModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.evidenceModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.jobModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.blueprintModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.exportModel, { projectId: { $in: targetProjectIds } }),
        runDelete(this.trackerModel, { projectId: { $in: targetProjectIds } })
      ]);
      const projectDelete = this.projectModel.deleteOne({ _id: project._id, ownerId: new Types.ObjectId(ownerId) });
      await (session ? projectDelete.session(session).exec() : projectDelete.exec());
    };

    if (this.connection) {
      const session = await this.connection.startSession();
      try {
        await session.withTransaction(() => cascade(session));
      } finally {
        await session.endSession();
      }
    } else {
      await cascade();
    }

    for (const filePath of [...artifactPaths, ...evidencePaths]) {
      try { fs.unlinkSync(filePath); } catch {}
    }
    if (exportsToClean.length > 0) {
      cleanupExportFiles(exportsToClean, path.resolve(getProjectRoot(), 'storage', 'exports'));
    }
  }
}
