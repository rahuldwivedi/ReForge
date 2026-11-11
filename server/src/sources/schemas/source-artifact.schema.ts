import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type SourceArtifactDocument = SourceArtifact & Document;

@Schema({ timestamps: true, collection: 'source_artifacts' })
export class SourceArtifact {
  @Prop({ type: String, required: true, index: true })
  projectId!: string;

  @Prop({ type: String, required: true, index: true })
  ownerId!: string;

  @Prop({ type: String, required: true })
  originalFilename!: string;

  @Prop({ type: Number, required: true })
  sizeBytes!: number;

  @Prop({ type: String, required: true, index: true })
  sha256!: string;

  @Prop({
    type: String,
    required: true,
    enum: [
      'javascript_bundle',
      'electron_asar',
      'zip_archive',
      'tar_archive',
      'android_apk',
      'java_jar',
      'windows_pe',
      'debian_package',
      'macos_dmg',
      'macos_app_bundle',
      'unknown'
    ]
  })
  detectedFormat!: string;

  @Prop({ type: String, required: true, enum: ['uploaded', 'validated', 'rejected', 'deleted'], default: 'uploaded' })
  status!: string;

  @Prop({ type: String, enum: ['stored', 'purged'], default: 'stored', index: true })
  storageState!: 'stored' | 'purged';

  @Prop({ type: String, required: false })
  storagePath?: string;

  @Prop({ type: Date, required: false })
  purgedAt?: Date;

  @Prop({ type: String, enum: ['zero_retention', 'persistent'], default: 'zero_retention' })
  retentionPolicy!: 'zero_retention' | 'persistent';

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  attestation!: {
    acknowledgedLawfulUse: boolean;
    rightsHolderDeclaration: boolean;
    intendedPurpose: string;
    ipOwnershipAcknowledged: boolean;
    attestationTimestamp: Date;
  };

  @Prop({ type: Number, default: 1 })
  entryCount!: number;

  @Prop({ type: Number, default: 0 })
  uncompressedSizeBytes!: number;

  @Prop({ type: String })
  rejectionReason?: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  metadata?: Record<string, any>;
}

export const SourceArtifactModelSchema = SchemaFactory.createForClass(SourceArtifact);

// Compound index for tenant-scoped artifact queries
SourceArtifactModelSchema.index({ ownerId: 1, projectId: 1, createdAt: -1 });
