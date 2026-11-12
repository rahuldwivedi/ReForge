import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlueprintModel, BlueprintModelSchema } from './schemas/blueprint.schema.js';
import { BlueprintExportModel, BlueprintExportModelSchema } from './schemas/blueprint-export.schema.js';
import { ProgressTrackerModel, ProgressTrackerModelSchema } from './schemas/progress-tracker.schema.js';
import { SourceArtifact, SourceArtifactModelSchema } from '../sources/schemas/source-artifact.schema.js';
import { Project, ProjectSchema } from '../projects/schemas/project.schema.js';
import { AnalysisJobModel, AnalysisJobModelSchema } from '../jobs/schemas/analysis-job.schema.js';
import { BlueprintService } from './blueprint.service.js';
import { BlueprintExportService } from './blueprint-export.service.js';
import { ProgressTrackerService } from './progress-tracker.service.js';
import { BlueprintController } from './blueprint.controller.js';
import { BlueprintExportController } from './blueprint-export.controller.js';
import { ProgressTrackerController } from './blueprint-export.controller.js';
import { PublicBlueprintController } from './public-blueprint.controller.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { AnalysisModule } from '../analysis/analysis.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { AIModule } from '../ai/ai.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BlueprintModel.name, schema: BlueprintModelSchema },
      { name: BlueprintExportModel.name, schema: BlueprintExportModelSchema },
      { name: ProgressTrackerModel.name, schema: ProgressTrackerModelSchema },
      { name: SourceArtifact.name, schema: SourceArtifactModelSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: AnalysisJobModel.name, schema: AnalysisJobModelSchema }
    ]),
    ProjectsModule,
    AnalysisModule,
    SourcesModule,
    AuthModule,
    forwardRef(() => JobsModule),
    AIModule
  ],
  controllers: [
    BlueprintController,
    BlueprintExportController,
    ProgressTrackerController,
    PublicBlueprintController
  ],
  providers: [BlueprintService, BlueprintExportService, ProgressTrackerService],
  exports: [BlueprintService, BlueprintExportService, ProgressTrackerService]
})
export class BlueprintModule {}