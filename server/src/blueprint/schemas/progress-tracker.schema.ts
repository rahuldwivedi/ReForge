import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type TaskStatus = 'not_started' | 'in_progress' | 'blocked' | 'in_review' | 'done';

export interface TaskStatusHistoryEntry {
  status: TaskStatus;
  changedAt: Date;
  changedBy: string;
  notes?: string;
}

export interface ProgressTask {
  taskId: string;
  phaseId: string;
  title: string;
  description: string;
  requirementIds: string[];
  dependsOn: string[];
  acceptanceCriteria: string[];
  status: TaskStatus;
  executionOrder: number;
  statusHistory: TaskStatusHistoryEntry[];
  evidenceRefs?: string[];
  startedAt?: Date;
  completedAt?: Date;
}

export type ProgressTrackerDocument = ProgressTrackerModel & Document;

@Schema({ timestamps: true, collection: 'progress_trackers', versionKey: 'version' })
export class ProgressTrackerModel {
  @Prop({ type: String, required: true })
  projectId!: string;

  @Prop({ type: String, required: true })
  blueprintId!: string;

  @Prop({ type: Number, required: true })
  blueprintRevision!: number;

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  tasks!: ProgressTask[];

  @Prop({ type: Number, default: 0 })
  totalTasks!: number;

  @Prop({ type: Number, default: 0 })
  completedTasks!: number;

  @Prop({ type: Number, default: 0 })
  inProgressTasks!: number;

  @Prop({ type: Number, default: 0 })
  blockedTasks!: number;

  @Prop({ type: Number, default: 0 })
  notStartedTasks!: number;

  @Prop({ type: Number, default: 0 })
  inReviewTasks!: number;

  @Prop({ type: String })
  lastUpdatedBy?: string;
  
  @Prop({ type: Number, default: 0 })
  version!: number;
}

export const ProgressTrackerModelSchema = SchemaFactory.createForClass(ProgressTrackerModel);

// Compound unique index: blueprintId + revision
ProgressTrackerModelSchema.index({ projectId: 1, blueprintId: 1, blueprintRevision: 1 }, { unique: true });
// Query indexes
ProgressTrackerModelSchema.index({ projectId: 1 });
ProgressTrackerModelSchema.index({ blueprintId: 1 });