import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SourceArtifact, SourceArtifactModelSchema } from './schemas/source-artifact.schema.js';
import { FindingModel, FindingModelSchema } from '../analysis/schemas/finding.schema.js';
import { EvidenceRecordModel, EvidenceRecordModelSchema } from '../analysis/schemas/evidence-record.schema.js';
import { BlueprintModel, BlueprintModelSchema } from '../blueprint/schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportModelSchema } from '../blueprint/schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerModelSchema } from '../blueprint/schemas/progress-tracker.schema.js';
import { SourcesService } from './sources.service.js';
import { SourcesController } from './sources.controller.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SourceArtifact.name, schema: SourceArtifactModelSchema },
      { name: FindingModel.name, schema: FindingModelSchema },
      { name: EvidenceRecordModel.name, schema: EvidenceRecordModelSchema },
      { name: BlueprintModel.name, schema: BlueprintModelSchema },
      { name: BlueprintExportModel.name, schema: BlueprintExportModelSchema },
      { name: ProgressTrackerModel.name, schema: ProgressTrackerModelSchema }
    ]),
    ProjectsModule,
    AuthModule
  ],
  controllers: [SourcesController],
  providers: [SourcesService],
  exports: [SourcesService]
})
export class SourcesModule {}
