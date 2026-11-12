import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AnalysisJobDocument = AnalysisJobModel & Document;

@Schema({ timestamps: true, collection: 'analysis_jobs' })
export class AnalysisJobModel {
  @Prop({ type: String, required: true, unique: true, index: true })
  jobId!: string;

  @Prop({ type: String, required: true, index: true })
  projectId!: string;

  @Prop({ type: String, required: true, index: true })
  ownerId!: string;

  @Prop({ type: String, required: true, index: true })
  sourceArtifactId!: string;

  @Prop({
    type: String,
    required: true,
    enum: [
      'source.validate',
      'analysis.run',
      'findings.normalize',
      'blueprint.generate',
      'blueprint.enrich',
      'blueprint.validate',
      'export.build'
    ]
  })
  kind!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['queued', 'running', 'completed', 'partial', 'failed', 'canceled'],
    default: 'queued',
    index: true
  })
  status!: string;

  @Prop({
    type: String,
    required: true,
    enum: [
      'preflight',
      'analyze',
      'normalize',
      'review',
      'generate',
      'validate',
      'export',
      'identity_triage',
      'noise_filtering',
      'capability_induction',
      'schema_synthesis',
      'doc_rendering',
      'ai_enrichment',
      'completed'
    ],
    default: 'preflight'
  })
  stage!: string;

  @Prop({ type: String, required: true })
  idempotencyKey!: string;

  @Prop({ type: Number, default: 1 })
  attempt!: number;

  @Prop({ type: Number, default: 3 })
  maxAttempts!: number;

  @Prop({ type: Number, default: 0 })
  progressPercent!: number;

  @Prop({ type: String, default: 'Job initialized and placed on queue' })
  currentMilestone!: string;

  @Prop({ type: String })
  errorCode?: string;

  @Prop({ type: String })
  errorSummary?: string;

  @Prop({ type: String })
  resultRef?: string;

  @Prop({ type: String, index: true })
  correlationId?: string;

  @Prop({ type: [String], default: [] })
  logs!: string[];
}

export const AnalysisJobModelSchema = SchemaFactory.createForClass(AnalysisJobModel);

// Compound index for idempotency: one active/submitted idempotencyKey per project
AnalysisJobModelSchema.index({ projectId: 1, idempotencyKey: 1 }, { unique: true });
// Compound index for fast project job listing
AnalysisJobModelSchema.index({ ownerId: 1, projectId: 1, createdAt: -1 });
