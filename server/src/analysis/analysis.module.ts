import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EvidenceRecordModel, EvidenceRecordModelSchema } from './schemas/evidence-record.schema.js';
import { FindingModel, FindingModelSchema } from './schemas/finding.schema.js';
import { AnalysisJobModel, AnalysisJobModelSchema } from '../jobs/schemas/analysis-job.schema.js';
import { AnalysisService } from './analysis.service.js';
import { AnalysisController } from './analysis.controller.js';
import { ElectronAnalysisAdapter } from './adapters/electron-analysis.adapter.js';
import { AndroidAnalysisAdapter } from './adapters/android-analysis.adapter.js';
import { JavaAnalysisAdapter } from './adapters/java-analysis.adapter.js';
import { WindowsAnalysisAdapter } from './adapters/windows-analysis.adapter.js';
import { LinuxAnalysisAdapter } from './adapters/linux-analysis.adapter.js';
import { AppleAnalysisAdapter } from './adapters/apple-analysis.adapter.js';
import { SourceAnalysisAdapter } from './adapters/source-analysis.adapter.js';
import { AnalysisAdapterRegistry } from './adapters/analysis-adapter.registry.js';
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
  providers: [
    AnalysisService,
    ElectronAnalysisAdapter,
    AndroidAnalysisAdapter,
    JavaAnalysisAdapter,
    WindowsAnalysisAdapter,
    LinuxAnalysisAdapter,
    AppleAnalysisAdapter,
    SourceAnalysisAdapter,
    AnalysisAdapterRegistry
  ],
  exports: [
    AnalysisService,
    ElectronAnalysisAdapter,
    AndroidAnalysisAdapter,
    JavaAnalysisAdapter,
    WindowsAnalysisAdapter,
    LinuxAnalysisAdapter,
    AppleAnalysisAdapter,
    SourceAnalysisAdapter,
    AnalysisAdapterRegistry
  ]
})
export class AnalysisModule {}