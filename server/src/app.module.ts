import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { SourcesModule } from './sources/sources.module.js';
import { CapabilitiesModule } from './capabilities/capabilities.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { AnalysisModule } from './analysis/analysis.module.js';
import { BlueprintModule } from './blueprint/blueprint.module.js';
import { AIModule } from './ai/ai.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { CorrelationIdMiddleware } from './observability/correlation-id.middleware.js';
import { getRedisConnectionConfig } from './jobs/redis-connection.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/reforge';

@Module({
  imports: [
    MongooseModule.forRoot(MONGODB_URI),
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: getRedisConnectionConfig()
      })
    }),
    HealthModule,
    UsersModule,
    AuthModule,
    ProjectsModule,
    SourcesModule,
    CapabilitiesModule,
    JobsModule,
    AnalysisModule,
    BlueprintModule,
    AIModule,
    ObservabilityModule
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('{*path}');
  }
}
