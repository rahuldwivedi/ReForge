import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Body,
  Req,
  Res,
  Inject,
  BadRequestException
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { diskStorage } from 'multer';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/auth-request.interface.js';
import { parsePagination } from '../common/pagination.js';
import { SourcesService } from './sources.service.js';
import { getProjectRoot } from '../jobs/redis-connection.js';

const uploadStorage = diskStorage({
  destination: (req, file, cb) => {
    const tmpDir = path.resolve(getProjectRoot(), 'storage', 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    cb(null, tmpDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `upload-${uniqueSuffix}${path.extname(file.originalname)}`);
  }
});

@Controller('projects/:projectId/artifacts')
@UseGuards(AuthGuard)
export class SourcesController {
  constructor(
    @Inject(SourcesService)
    private readonly sourcesService: SourcesService
  ) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: uploadStorage,
      limits: {
        fileSize: 200 * 1024 * 1024 // 200 MB hard limit
      }
    })
  )
  async upload(
    @Param('projectId') projectId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('attestation') attestationRaw: string,
    @Req() req: AuthenticatedRequest
  ) {
    if (!file) {
      throw new BadRequestException('File is required in "file" field');
    }

    let attestationParsed: any;
    try {
      attestationParsed = typeof attestationRaw === 'string' ? JSON.parse(attestationRaw) : attestationRaw;
    } catch {
      throw new BadRequestException('Attestation must be valid JSON');
    }

    const artifact = await this.sourcesService.processUpload(
      req.user.id,
      projectId,
      file,
      attestationParsed
    );

    return {
      artifact,
      message: 'Source artifact successfully uploaded and verified.'
    };
  }

  @Get()
  async list(
    @Param('projectId') projectId: string,
    @Query('limit') limitRaw: string,
    @Query('skip') skipRaw: string,
    @Req() req: AuthenticatedRequest
  ) {
    const artifacts = await this.sourcesService.findByProject(req.user.id, projectId, parsePagination(limitRaw, skipRaw));
    return { artifacts };
  }

  @Get(':id')
  async getOne(
    @Param('projectId') projectId: string,
    @Param('id') artifactId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const artifact = await this.sourcesService.findById(req.user.id, projectId, artifactId);
    return { artifact };
  }

  @Delete(':id')
  async delete(
    @Param('projectId') projectId: string,
    @Param('id') artifactId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const artifact = await this.sourcesService.deleteArtifact(req.user.id, projectId, artifactId);
    return { message: 'Artifact deleted', artifact };
  }

  @Get(':id/download')
  async download(
    @Param('projectId') projectId: string,
    @Param('id') artifactId: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response
  ) {
    const artifact = await this.sourcesService.findById(req.user.id, projectId, artifactId);
    const filePath = this.sourcesService.getStoragePath(artifact);
    if (!fs.existsSync(filePath)) {
      throw new BadRequestException('Artifact file not found in storage');
    }

    res.download(filePath, artifact.originalFilename);
  }
}
