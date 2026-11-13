import { type Blueprint } from '@reforge/contracts';
import { type BlueprintDocument } from './schemas/blueprint.schema.js';

/**
 * Maps a persisted Mongoose BlueprintDocument into the canonical @reforge/contracts Blueprint shape.
 */
export function toBlueprint(blueprintDoc: BlueprintDocument): Blueprint {
  return {
    schemaVersion: blueprintDoc.schemaVersion,
    blueprintId: blueprintDoc.blueprintId,
    project: blueprintDoc.projectMeta,
    source: blueprintDoc.source,
    findings: blueprintDoc.findings || [],
    evidence: blueprintDoc.evidence || [],
    features: blueprintDoc.features || [],
    requirements: blueprintDoc.requirements || [],
    screenSpecs: blueprintDoc.screenSpecs || [],
    userWorkflows: blueprintDoc.userWorkflows || [],
    architecture: blueprintDoc.architecture || [],
    databaseDesign: blueprintDoc.databaseDesign || [],
    apiContracts: blueprintDoc.apiContracts || [],
    businessRules: blueprintDoc.businessRules || [],
    phases: blueprintDoc.phases || [],
    tasks: blueprintDoc.tasks || [],
    testSpecifications: blueprintDoc.testSpecifications || [],
    decisions: blueprintDoc.decisions || [],
    blockers: blueprintDoc.blockers || [],
    unknowns: blueprintDoc.unknowns || [],
    gaps: blueprintDoc.gaps || [],
    quality: blueprintDoc.quality,
    generation: blueprintDoc.generation,
    resolvedGaps: blueprintDoc.resolvedGaps || [],
    aiEnrichment: blueprintDoc.aiEnrichment
  } as Blueprint;
}
