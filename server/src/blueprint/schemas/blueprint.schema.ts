import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';

export type BlueprintDocument = BlueprintModel & Document & { blueprintId: string; createdAt: Date; updatedAt: Date };

@Schema({ timestamps: true, collection: 'blueprints' })
export class BlueprintModel {
  @Prop({ type: String, required: true, index: true })
  projectId!: string;

  @Prop({ type: Number, required: true })
  revision!: number;

  @Prop({ type: String, required: true })
  blueprintId!: string;

  @Prop({ type: String, default: '1.0.0' })
  schemaVersion!: string;

  @Prop({ type: String, enum: ['draft', 'validated', 'qa_failed', 'archived'], default: 'draft' })
  status!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  projectMeta!: {
    name: string;
    description: string;
    targetStack: Record<string, any>;
    intendedUse: string;
  };

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  source!: {
    kind: string;
    sha256: string;
    analysisStatus: string;
    reaVersion: string | null;
  };

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  findings!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  evidence!: any[];

  @Prop({ type: [String], default: [] })
  findingRefs?: string[];

  @Prop({ type: [String], default: [] })
  evidenceRefs?: string[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  features!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  requirements!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  screenSpecs!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  userWorkflows!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  architecture!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  databaseDesign!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  apiContracts!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  businessRules!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  phases!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  tasks!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  testSpecifications!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  decisions!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  blockers!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  unknowns!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  gaps!: any[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  resolvedGaps?: any[];

  @Prop({ type: MongooseSchema.Types.Mixed })
  aiEnrichment?: {
    architectureNarrative?: string;
    architectureDiagram?: string;
    databaseDDL?: string;
    firstPromptInstructions?: string;
    resolvedGapsDoc?: string;
  };

  @Prop({ type: MongooseSchema.Types.Mixed, default: { status: 'draft', errors: [], warnings: [] } })
  quality!: {
    status: 'draft' | 'pass' | 'pass_with_warnings' | 'fail';
    errors: string[];
    warnings: string[];
  };

  @Prop({ type: MongooseSchema.Types.Mixed })
  generation?: {
    generatedAt: string;
    generatorVersion: string;
    inputFingerprint: string;
    reaVersion: string;
    evidenceVersion: string;
    findingVersion: string;
    schemaVersion: string;
    aiProvider: string | null;
    aiModel: string | null;
    deterministic: boolean;
    durationMs: number;
  };

  @Prop({ type: String })
  structuredBlueprintKey?: string; // S3 key for canonical JSON export
}

export const BlueprintModelSchema = SchemaFactory.createForClass(BlueprintModel);

// Compound unique index: revision per project
BlueprintModelSchema.index({ projectId: 1, revision: 1 }, { unique: true });
// Query index
BlueprintModelSchema.index({ projectId: 1, status: 1 });