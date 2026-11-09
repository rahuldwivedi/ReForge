import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Project, ProjectSchema } from './schemas/project.schema.js';
import { SourceArtifact, SourceArtifactModelSchema } from '../sources/schemas/source-artifact.schema.js';
import { FindingModel, FindingModelSchema } from '../analysis/schemas/finding.schema.js';
import { EvidenceRecordModel, EvidenceRecordModelSchema } from '../analysis/schemas/evidence-record.schema.js';
import { AnalysisJobModel, AnalysisJobModelSchema } from '../jobs/schemas/analysis-job.schema.js';
import { BlueprintModel, BlueprintModelSchema } from '../blueprint/schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportModelSchema } from '../blueprint/schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerModelSchema } from '../blueprint/schemas/progress-tracker.schema.js';
import { ProjectsService } from './projects.service.js';
import { ProjectsController } from './projects.controller.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Project.name, schema: ProjectSchema },
      { name: SourceArtifact.name, schema: SourceArtifactModelSchema },
      { name: FindingModel.name, schema: FindingModelSchema },
      { name: EvidenceRecordModel.name, schema: EvidenceRecordModelSchema },
      { name: AnalysisJobModel.name, schema: AnalysisJobModelSchema },
      { name: BlueprintModel.name, schema: BlueprintModelSchema },
      { name: BlueprintExportModel.name, schema: BlueprintExportModelSchema },
      { name: ProgressTrackerModel.name, schema: ProgressTrackerModelSchema }
    ]),
    AuthModule
  ],
  providers: [ProjectsService],
  controllers: [ProjectsController],
  exports: [ProjectsService]
})
export class ProjectsModule {}
