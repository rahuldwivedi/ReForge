import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type EvidenceRecordDocument = EvidenceRecordModel & Document;

@Schema({ timestamps: true, collection: 'evidence_records' })
export class EvidenceRecordModel {
  @Prop({ type: String, required: true, index: true })
  evidenceId!: string;

  @Prop({ type: String, required: true, index: true })
  projectId!: string;

  @Prop({ type: String, required: true, index: true })
  sourceArtifactId!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  sourceLocator!: {
    filePath: string;
    symbol?: string;
    startOffset?: number;
    endOffset?: number;
  };

  @Prop({
    type: String,
    required: true,
    enum: ['ast_export', 'string_literal', 'ipc_channel', 'network_call', 'config_manifest']
  })
  observationType!: string;

  @Prop({ type: String, required: true })
  tool!: string;

  @Prop({ type: String, required: true })
  toolVersion!: string;

  @Prop({ type: String, required: true })
  digest!: string;

  @Prop({ type: String, required: true })
  dataSnippet!: string;

  @Prop({ type: [String], default: [] })
  limitations!: string[];
}

export const EvidenceRecordModelSchema = SchemaFactory.createForClass(EvidenceRecordModel);

// Compound unique index: evidenceId per project
EvidenceRecordModelSchema.index({ projectId: 1, evidenceId: 1 }, { unique: true });
// Fast query index
EvidenceRecordModelSchema.index({ projectId: 1, createdAt: -1 });
