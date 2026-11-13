import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type BlueprintExportDocument = BlueprintExportModel & Document & { createdAt: Date; updatedAt: Date };

@Schema({ timestamps: true, collection: 'blueprint_exports' })
export class BlueprintExportModel {
  @Prop({ type: String, required: true })
  projectId!: string;

  @Prop({ type: String, required: true })
  blueprintId!: string;

  @Prop({ type: Number, required: true })
  blueprintRevision!: number;

  @Prop({ type: String, required: true })
  exportId!: string;

  @Prop({ type: String, enum: ['pending', 'generating', 'completed', 'failed'], default: 'pending' })
  status!: string;

  @Prop({ type: String })
  storagePath?: string;

  @Prop({ type: Number })
  fileSizeBytes?: number;

  @Prop({ type: String })
  zipChecksum?: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  manifest?: {
    exportId: string;
    projectId: string;
    blueprintId: string;
    blueprintRevision: number;
    blueprintFingerprint: string;
    createdAt: string;
    formatVersion: string;
    documentPaths: string[];
    checksums: Record<string, string>;
    totalDocuments: number;
    totalSizeBytes: number;
  };

  @Prop({ type: String })
  errorMessage?: string;

  @Prop({ type: Date })
  completedAt?: Date;
}

export const BlueprintExportModelSchema = SchemaFactory.createForClass(BlueprintExportModel);

// Compound unique index: exportId per project
BlueprintExportModelSchema.index({ projectId: 1, exportId: 1 }, { unique: true });
// Query indexes
BlueprintExportModelSchema.index({ projectId: 1, blueprintId: 1 });
BlueprintExportModelSchema.index({ projectId: 1, status: 1 });
BlueprintExportModelSchema.index({ createdAt: -1 });