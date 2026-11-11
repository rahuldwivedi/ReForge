import type { EvidenceRecord } from '@reforge/contracts';

export interface IdentityCheck {
  declaredProjectName: string;
  detectedPackageId: string;
  detectedBinaryName: string;
  isMismatch: boolean;
  warningNotice?: string;
}

function extractBasePackageId(raw: string): string {
  const trimmed = raw.trim();
  if (/^[a-z0-9_]+(\.[a-z0-9_]+)+/i.test(trimmed)) {
    const parts = trimmed.split('.');
    const stopIdx = parts.findIndex((p, idx) =>
      idx >= 2 && (
        p === 'activities' || p === 'activity' ||
        p === 'services' || p === 'service' ||
        p === 'receivers' || p === 'receiver' ||
        p === 'providers' || p === 'provider' ||
        /^[A-Z]/.test(p)
      )
    );
    if (stopIdx >= 2) {
      return parts.slice(0, stopIdx).join('.');
    }
    if (parts.length > 2 && /^[A-Z]/.test(parts[parts.length - 1])) {
      return parts.slice(0, -1).join('.');
    }
  }
  return trimmed;
}

/**
 * Stage 0: Binary Identity Verification & Package Disambiguation.
 * Inspects reverse-engineered evidence to identify the canonical binary package ID
 * and verifies whether the user-supplied project title contradicts the uploaded binary.
 */
export function verifyBinaryIdentity(declaredName: string, evidence: EvidenceRecord[] = []): IdentityCheck {
  let detectedPackageId = 'unknown';
  let detectedBinaryName = 'unknown';

  // 1. Check for explicit package/manifest evidence
  for (const ev of evidence) {
    const rawData = (ev as any).data;
    if (rawData?.packageName) {
      detectedPackageId = extractBasePackageId(String(rawData.packageName));
      detectedBinaryName = String(rawData.appName || rawData.binaryName || detectedPackageId).trim();
      break;
    }
  }

  // 2. If not found in raw data, search config_manifest or manifest_package records
  if (detectedPackageId === 'unknown') {
    const manifestEv = evidence.find(
      e => (e.observationType as string) === 'manifest_package' ||
           e.observationType === 'config_manifest' ||
           e.sourceLocator?.filePath?.includes('package.json') ||
           e.sourceLocator?.filePath?.includes('AndroidManifest.xml')
    );

    if (manifestEv) {
      if (manifestEv.sourceLocator?.symbol && manifestEv.sourceLocator.symbol !== 'unknown') {
        detectedPackageId = extractBasePackageId(manifestEv.sourceLocator.symbol);
      } else if (manifestEv.dataSnippet) {
        const pkgMatch = manifestEv.dataSnippet.match(/"name"\s*:\s*"([^"]+)"/) ||
                         manifestEv.dataSnippet.match(/package="([^"]+)"/);
        if (pkgMatch) {
          detectedPackageId = extractBasePackageId(pkgMatch[1]);
        }
      }
      if (manifestEv.sourceLocator?.filePath) {
        detectedBinaryName = manifestEv.sourceLocator.filePath;
      }
    }
  }

  // 3. If still unknown, scan evidence symbols or data snippets for reverse-domain package patterns
  if (detectedPackageId === 'unknown') {
    const reverseDomainRegex = /\b([a-z0-9_]+\.[a-z0-9_]+(?:\.[a-z0-9_]+)+)\b/i;
    for (const ev of evidence) {
      const symbol = ev.sourceLocator?.symbol || '';
      const snippet = ev.dataSnippet || '';
      const match = symbol.match(reverseDomainRegex) || snippet.match(reverseDomainRegex);
      if (match) {
        const candidate = match[1];
        // Exclude generic Android framework symbols
        if (!candidate.startsWith('android.') && !candidate.startsWith('androidx.') && !candidate.startsWith('java.')) {
          const parts = candidate.split('.');
          detectedPackageId = parts.slice(0, Math.min(parts.length, 3)).join('.');
          break;
        }
      }
    }
  }

  // 4. Derive detectedBinaryName if still unknown
  if (detectedBinaryName === 'unknown') {
    detectedBinaryName = detectedPackageId !== 'unknown' ? detectedPackageId : 'unknown';
  }

  // 5. Evaluate mismatch
  const nameLower = (declaredName || '').toLowerCase().trim();
  const pkgLower = detectedPackageId.toLowerCase().trim();

  let isMismatch = false;
  if (detectedPackageId !== 'unknown' && nameLower.length > 0) {
    const isGenericName = nameLower === 'test' ||
                          nameLower.startsWith('test ') ||
                          nameLower === 'application' ||
                          nameLower === 'project' ||
                          nameLower === 'sample' ||
                          nameLower === 'untitled';

    if (!isGenericName) {
      const nameTokens = nameLower.split(/[^a-z0-9]+/).filter(t => t.length > 2);
      const pkgTokens = pkgLower.split(/[^a-z0-9]+/).filter(t => t.length > 2);

      const hasOverlap = nameTokens.some(nt => pkgTokens.some(pt => pt.includes(nt) || nt.includes(pt))) ||
                         pkgLower.includes(nameLower) ||
                         nameLower.includes(pkgLower);

      isMismatch = !hasOverlap;
    }
  }

  return {
    declaredProjectName: declaredName,
    detectedPackageId,
    detectedBinaryName,
    isMismatch,
    warningNotice: isMismatch
      ? `Warning: Project title "${declaredName}" does not match binary package ID "${detectedPackageId}". Blueprint synthesis will prioritize empirical binary evidence.`
      : undefined
  };
}
