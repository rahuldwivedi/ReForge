import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SourceArtifact, SourceArtifactModelSchema } from './schemas/source-artifact.schema.js';
import { SourcesService } from './sources.service.js';
import { SourcesController } from './sources.controller.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: SourceArtifact.name, schema: SourceArtifactModelSchema }]),
    ProjectsModule,
    AuthModule
  ],
  controllers: [SourcesController],
  providers: [SourcesService],
  exports: [SourcesService]
})
export class SourcesModule {}
