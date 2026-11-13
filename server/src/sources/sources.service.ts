import { Injectable, BadRequestException, NotFoundException, ForbiddenException, Inject, Optional, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { SourceArtifact, SourceArtifactDocument } from './schemas/source-artifact.schema.js';
import { FindingModel, FindingDocument } from '../analysis/schemas/finding.schema.js';
import { EvidenceRecordModel, EvidenceRecordDocument } from '../analysis/schemas/evidence-record.schema.js';
import { BlueprintModel, BlueprintDocument } from '../blueprint/schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportDocument } from '../blueprint/schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerDocument } from '../blueprint/schemas/progress-tracker.schema.js';
import { ProjectsService } from '../projects/projects.service.js';
import { ArchiveInspector } from './archive-inspector.js';
import { AuthorizationAttestationSchema } from '@reforge/contracts';
import { getProjectRoot } from '../jobs/redis-connection.js';

@Injectable()
export class SourcesService {
  private readonly logger = new Logger(SourcesService.name);
  private readonly storageRoot: string;
  private readonly tmpRoot: string;

  constructor(
    @InjectModel(SourceArtifact.name)
    private readonly artifactModel: Model<SourceArtifactDocument>,
    @InjectModel(FindingModel.name)
    private readonly findingModel: Model<FindingDocument>,
    @InjectModel(EvidenceRecordModel.name)
    private readonly evidenceModel: Model<EvidenceRecordDocument>,
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
    @Optional() @InjectModel(BlueprintModel.name)
    private readonly blueprintModel?: Model<BlueprintDocument>,
    @Optional() @InjectModel(BlueprintExportModel.name)
    private readonly exportModel?: Model<BlueprintExportDocument>,
    @Optional() @InjectModel(ProgressTrackerModel.name)
    private readonly trackerModel?: Model<ProgressTrackerDocument>
  ) {
    const root = getProjectRoot();
    this.storageRoot = path.resolve(root, 'storage', 'artifacts');
    this.tmpRoot = path.resolve(root, 'storage', 'tmp');
    fs.mkdirSync(this.storageRoot, { recursive: true });
    fs.mkdirSync(this.tmpRoot, { recursive: true });
  }

  /**
   * Securely validates, hashes, inspects, and persists an uploaded source artifact.
   */
  async processUpload(
    ownerId: string,
    projectId: string,
    file: Express.Multer.File,
    attestationRaw: unknown
  ): Promise<SourceArtifactDocument> {
    // 1. Verify project exists and belongs to this user
    await this.projectsService.findById(ownerId, projectId);

    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    // 2. Validate legal attestation contract
    const parsedAttestation = AuthorizationAttestationSchema.safeParse(attestationRaw);
    if (!parsedAttestation.success) {
      // Clean up uploaded file
      this.safeUnlink(file.path);
      throw new BadRequestException({
        message: 'Invalid or missing lawful use attestation',
        errors: parsedAttestation.error.errors
      });
    }

    const tempFilePath = file.path;

    try {
      // 3. Compute SHA-256 hash of the uploaded file
      const hash = crypto.createHash('sha256');
      const fileStream = fs.createReadStream(tempFilePath);
      for await (const chunk of fileStream) {
        hash.update(chunk);
      }
      const sha256 = hash.digest('hex');

      // 4. Inspect archive security and detect format
      const inspection = ArchiveInspector.inspect(tempFilePath, file.originalname);
      if (!inspection.valid) {
        throw new BadRequestException(inspection.error || 'Archive security validation failed');
      }

      // 5. Move file to content-addressed storage: storage/artifacts/<sha256>
      const targetPath = path.join(this.storageRoot, sha256);
      if (!fs.existsSync(targetPath)) {
        fs.copyFileSync(tempFilePath, targetPath);
      }
      this.safeUnlink(tempFilePath);

      // 6. Persist artifact metadata in MongoDB
      const artifact = new this.artifactModel({
        projectId,
        ownerId,
        originalFilename: path.basename(file.originalname),
        sizeBytes: file.size,
        sha256,
        detectedFormat: inspection.format,
        status: 'validated',
        storagePath: targetPath,
        attestation: parsedAttestation.data,
        entryCount: inspection.entryCount,
        uncompressedSizeBytes: inspection.totalUncompressedSize,
        metadata: inspection.metadata
      });

      return await artifact.save();
    } catch (err: any) {
      this.safeUnlink(tempFilePath);
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(err.message || 'File processing failed');
    }
  }

  async findByProject(
    ownerId: string,
    projectId: string,
    pagination?: { limit?: number; skip?: number }
  ): Promise<SourceArtifactDocument[]> {
    await this.projectsService.findById(ownerId, projectId);
    const q = this.artifactModel.find({ projectId, ownerId, status: { $ne: 'deleted' } }).sort({ createdAt: -1 });
    if (pagination?.skip !== undefined) q.skip(pagination.skip);
    if (pagination?.limit !== undefined) q.limit(pagination.limit);
    return q.exec();
  }

  async findById(ownerId: string, projectId: string, artifactId: string): Promise<SourceArtifactDocument> {
    await this.projectsService.findById(ownerId, projectId);
    if (!Types.ObjectId.isValid(artifactId)) {
      throw new BadRequestException('Invalid artifact ID format');
    }
    const artifact = await this.artifactModel.findOne({ _id: artifactId, projectId, ownerId }).exec();
    if (!artifact) {
      throw new NotFoundException('Artifact not found or access denied');
    }
    return artifact;
  }

  async deleteArtifact(ownerId: string, projectId: string, artifactId: string): Promise<SourceArtifactDocument> {
    const artifact = await this.findById(ownerId, projectId, artifactId);
    artifact.status = 'deleted';
    await artifact.save();

    // Safely unlink physical binary if present and no active references remain
    if (artifact.storagePath && fs.existsSync(artifact.storagePath)) {
      try {
        const otherReferences = await this.artifactModel.countDocuments({
          _id: { $ne: artifact._id },
          storagePath: artifact.storagePath,
          status: { $ne: 'deleted' }
        }).exec();
        if (otherReferences === 0) {
          this.safeUnlink(artifact.storagePath);
        }
      } catch (err: any) {
        this.logger.warn(`Failed to unlink storagePath ${artifact.storagePath} during artifact deletion: ${err.message}`);
      }
    }

    // Cascade delete all findings and evidence records produced from this artifact
    await this.findingModel.deleteMany({ sourceArtifactId: artifactId, projectId }).exec();
    await this.evidenceModel.deleteMany({ sourceArtifactId: artifactId, projectId }).exec();

    // Cascade delete any blueprints (and exports/trackers/disk files) produced from this artifact
    if (this.blueprintModel) {
      const activeRemaining = await this.artifactModel.countDocuments({
        projectId,
        status: { $ne: 'deleted' },
        _id: { $ne: artifact._id }
      }).exec();

      const query: any = activeRemaining === 0
        ? { projectId }
        : { projectId, 'source.sha256': artifact.sha256 };

      const orphanBps = await this.blueprintModel.find(query).exec();
      const exportsDir = path.resolve(getProjectRoot(), 'storage', 'exports');

      for (const bp of orphanBps) {
        const targetIds = Array.from(new Set([bp.blueprintId, bp._id.toString()]));
        if (this.exportModel) {
          const exports = await this.exportModel.find({ projectId, blueprintId: { $in: targetIds } }).exec();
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
          }
          await this.exportModel.deleteMany({ projectId, blueprintId: { $in: targetIds } }).exec();
        }
        if (this.trackerModel) {
          await this.trackerModel.deleteMany({ projectId, blueprintId: { $in: targetIds } }).exec();
        }
        await this.blueprintModel.deleteOne({ _id: bp._id }).exec();
      }
    }

    return artifact;
  }

  getStoragePath(artifact: SourceArtifactDocument): string {
    if (artifact.storageState === 'purged' || !artifact.storagePath || !fs.existsSync(artifact.storagePath)) {
      throw new BadRequestException('Source binary has been purged under the zero-retention policy.');
    }
    return artifact.storagePath;
  }

  private safeUnlink(filePath: string): void {
    try {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup error
    }
  }
}
