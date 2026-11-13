import { Module, MiddlewareConsumer, NestModule, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CorrelationIdMiddleware } from './correlation-id.middleware.js';
import { HttpLoggingMiddleware } from './http-logging.middleware.js';
import { StructuredLogger } from './structured-logger.service.js';
import { MetricsService } from './metrics.service.js';
import { MetricsController } from './metrics.controller.js';
import { AnalysisJobModel, AnalysisJobModelSchema } from '../jobs/schemas/analysis-job.schema.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AnalysisJobModel.name, schema: AnalysisJobModelSchema }
    ]),
    forwardRef(() => JobsModule),
    forwardRef(() => AuthModule)
  ],
  controllers: [MetricsController],
  providers: [
    CorrelationIdMiddleware,
    HttpLoggingMiddleware,
    StructuredLogger,
    MetricsService
  ],
  exports: [
    CorrelationIdMiddleware,
    HttpLoggingMiddleware,
    StructuredLogger,
    MetricsService
  ]
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware, HttpLoggingMiddleware).forRoutes('{*path}');
  }
}
