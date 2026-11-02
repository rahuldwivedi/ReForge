import type { EvidenceRecord, Finding } from '@reforge/contracts';

/**
 * Normalization and quality gate helpers
 */
export function validateEvidenceCoverage(findings: Finding[], evidenceRecords: EvidenceRecord[]): {
  valid: boolean;
  unlinkedFindingIds: string[];
} {
  const existingEvidenceIds = new Set(evidenceRecords.map((e) => e.evidenceId));
  const unlinked: string[] = [];

  for (const f of findings) {
    if (f.epistemicStatus === 'observed') {
      const hasValidLink = f.evidenceIds.some((id) => existingEvidenceIds.has(id));
      if (!hasValidLink) {
        unlinked.push(f.findingId);
      }
    }
  }

  return {
    valid: unlinked.length === 0,
    unlinkedFindingIds: unlinked
  };
}
