import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type FindingDocument = FindingModel & Document;

@Schema({ timestamps: true, collection: 'findings' })
export class FindingModel {
  @Prop({ type: String, required: true, index: true })
  findingId!: string;

  @Prop({ type: String, required: true, index: true })
  projectId!: string;

  @Prop({ type: String, required: true, index: true })
  sourceArtifactId!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['feature', 'screen', 'api', 'data_entity', 'workflow', 'security']
  })
  category!: string;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  statement!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['observed', 'inferred', 'proposed', 'unknown'],
    index: true
  })
  epistemicStatus!: string;

  @Prop({ type: Number, required: true })
  confidence!: number;

  @Prop({ type: String, required: true })
  confidenceBasis!: string;

  @Prop({ type: [String], default: [] })
  evidenceIds!: string[];

  @Prop({ type: [String], default: [] })
  limitations!: string[];

  @Prop({
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'flagged'],
    default: 'pending'
  })
  reviewStatus!: string;

  @Prop({ type: String })
  userCorrection?: string;
}

export const FindingModelSchema = SchemaFactory.createForClass(FindingModel);

// Compound unique index: findingId per project
FindingModelSchema.index({ projectId: 1, findingId: 1 }, { unique: true });
// Category & epistemic filtering index
FindingModelSchema.index({ projectId: 1, category: 1, epistemicStatus: 1 });
