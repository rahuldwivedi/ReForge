import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlueprintModel, BlueprintModelSchema } from './schemas/blueprint.schema.js';
import { BlueprintService } from './blueprint.service.js';
import { BlueprintController } from './blueprint.controller.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { AnalysisModule } from '../analysis/analysis.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: BlueprintModel.name, schema: BlueprintModelSchema }]),
    ProjectsModule,
    AnalysisModule,
    SourcesModule,
    AuthModule
  ],
  controllers: [BlueprintController],
  providers: [BlueprintService],
  exports: [BlueprintService]
})
export class BlueprintModule {}