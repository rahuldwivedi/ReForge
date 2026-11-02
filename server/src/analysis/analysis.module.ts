import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EvidenceRecordModel, EvidenceRecordModelSchema } from './schemas/evidence-record.schema.js';
import { FindingModel, FindingModelSchema } from './schemas/finding.schema.js';
import { AnalysisJobModel, AnalysisJobModelSchema } from '../jobs/schemas/analysis-job.schema.js';
import { AnalysisService } from './analysis.service.js';
import { AnalysisController } from './analysis.controller.js';
import { REAAdapter } from './rea.adapter.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EvidenceRecordModel.name, schema: EvidenceRecordModelSchema },
      { name: FindingModel.name, schema: FindingModelSchema },
      { name: AnalysisJobModel.name, schema: AnalysisJobModelSchema }
    ]),
    ProjectsModule,
    SourcesModule,
    AuthModule
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService, REAAdapter],
  exports: [AnalysisService, REAAdapter]
})
export class AnalysisModule {}
