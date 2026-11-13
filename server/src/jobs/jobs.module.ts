import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { AnalysisJobModel, AnalysisJobModelSchema } from './schemas/analysis-job.schema.js';
import { SourceArtifact, SourceArtifactModelSchema } from '../sources/schemas/source-artifact.schema.js';
import { JobsService } from './jobs.service.js';
import { JobsController } from './jobs.controller.js';
import { AnalysisProcessor } from './analysis.processor.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AnalysisModule } from '../analysis/analysis.module.js';
import { BlueprintModule } from '../blueprint/blueprint.module.js';

const role = process.env.REFORGE_ROLE || 'both';
const jobProviders: any[] = [JobsService];
if (role !== 'api') {
  jobProviders.push(AnalysisProcessor);
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AnalysisJobModel.name, schema: AnalysisJobModelSchema },
      { name: SourceArtifact.name, schema: SourceArtifactModelSchema }
    ]),
    BullModule.registerQueue({
      name: 'analysis-jobs'
    }),
    ProjectsModule,
    SourcesModule,
    AuthModule,
    AnalysisModule,
    forwardRef(() => BlueprintModule)
  ],
  controllers: role === 'worker' ? [] : [JobsController],
  providers: jobProviders,
  exports: [JobsService]
})
export class JobsModule {}
