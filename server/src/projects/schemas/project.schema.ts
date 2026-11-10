import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type ProjectDocument = Project & Document;

@Schema({ _id: false })
export class TargetStack {
  @Prop({ type: String, default: 'React' })
  frontend?: string;

  @Prop({ type: String, default: 'NestJS' })
  backend?: string;

  @Prop({ type: String, default: 'MongoDB' })
  database?: string;
}

export const TargetStackSchema = SchemaFactory.createForClass(TargetStack);

@Schema({ timestamps: true, collection: 'projects' })
export class Project {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true })
  ownerId!: MongooseSchema.Types.ObjectId;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 120 })
  name!: string;

  @Prop({ type: String, default: '', maxlength: 2000 })
  description!: string;

  @Prop({ type: TargetStackSchema, default: () => ({}) })
  targetStack!: TargetStack;

  @Prop({ type: String, required: true, default: 'authorized study' })
  intendedUse!: string;

  @Prop({ type: String, default: 'private', enum: ['private', 'public'] })
  visibility!: string;

  @Prop({ type: String, default: 'active', enum: ['active', 'archived', 'tombstoned'] })
  status!: string;

  @Prop({ type: Number, default: 1 })
  currentRevision!: number;

  @Prop({ type: Number, default: 1 })
  version!: number;
}

export const ProjectSchema = SchemaFactory.createForClass(Project);

// Compound Unique Index: ownerId + slug
ProjectSchema.index({ ownerId: 1, slug: 1 }, { unique: true });
// Fast query index for user projects
ProjectSchema.index({ ownerId: 1, status: 1, createdAt: -1 });
// High-throughput query index for public showcase
ProjectSchema.index({ visibility: 1, status: 1, updatedAt: -1 });
