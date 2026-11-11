import type { EvidenceRecord } from '@reforge/contracts';

export interface IdentityCheck {
  declaredProjectName: string;
  detectedPackageId: string;
  detectedBinaryName: string;
  isMismatch: boolean;
  warningNotice?: string;
}

export function extractBasePackageId(raw: string): string {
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

export function isBlacklistedIdentitySymbol(sym: string): boolean {
  if (!sym) return true;
  const trimmed = sym.trim();
  const lower = trimmed.toLowerCase();

  // All-uppercase environment variable identifiers (e.g. CLOUDFLARE_ACCOUNT_ID, PEXELS_API_KEY)
  if (/^[A-Z0-9_]{3,}$/.test(trimmed)) {
    return true;
  }
  if (/(_KEY|_TOKEN|_ID|_SECRET|_URL|_PORT|_HOST|_PASS|_PASSWORD|_CONFIG)$/i.test(trimmed)) {
    return true;
  }

  // Android & Java frameworks / permissions / vendor SDKs
  if (
    lower.includes('.permission.') ||
    lower.includes('android.permission.') ||
    lower.includes('android.intent.') ||
    lower.includes('android.accounts.') ||
    lower.includes('android.net.') ||
    lower.includes('android.support.') ||
    lower.includes('io.grpc.') ||
    lower.startsWith('java.') ||
    lower.startsWith('javax.') ||
    lower.startsWith('androidx.') ||
    lower.startsWith('android.') ||
    lower.includes('com.google.android.libraries.') ||
    lower.includes('com.google.android.gms.') ||
    lower.includes('com.google.mlkit.') ||
    lower.includes('com.google.firebase.') ||
    lower.includes('com.applovin.') ||
    lower.includes('com.mbridge.') ||
    lower.includes('com.facebook.ads.') ||
    lower.includes('com.adjust.') ||
    lower.includes('com.appsflyer.') ||
    lower.includes('com.ironsource.')
  ) {
    return true;
  }

  // Windows OS libraries & runtimes
  if (
    lower.includes('kernel32') ||
    lower.includes('user32') ||
    lower.includes('gdi32') ||
    lower.includes('ntdll') ||
    lower.includes('mscoree') ||
    lower.includes('unityplayer') ||
    lower.includes('advapi32') ||
    lower.includes('shell32') ||
    lower.includes('ole32') ||
    lower.includes('ws2_32') ||
    lower.includes('comctl32') ||
    lower.includes('vcruntime') ||
    lower.includes('msvcp') ||
    lower.includes('mono') ||
    (lower.endsWith('.dll') && (/^(api-ms-win|ext-ms-win)/i.test(lower)))
  ) {
    return true;
  }

  // macOS OS Frameworks & runtime dylibs
  if (
    lower.includes('/contents/frameworks/') ||
    lower.includes('contents/frameworks') ||
    lower.includes('appkit.framework') ||
    lower.includes('foundation.framework') ||
    lower.includes('corefoundation.framework') ||
    lower.includes('libobjc.') ||
    lower.includes('libsystem.') ||
    /^(appkit|foundation|corefoundation|security|cfnetwork|systemconfiguration)(\.framework)?$/i.test(lower) ||
    /^libobjc\w*(\.dylib)?$/i.test(lower) ||
    /^libsystem\w*(\.dylib)?$/i.test(lower)
  ) {
    return true;
  }

  // Linux system libraries
  if (
    lower.includes('libc.so') ||
    lower.includes('libstdc++') ||
    lower.includes('libglib') ||
    lower.includes('ld-linux') ||
    lower.includes('libm.so') ||
    lower.includes('libpthread') ||
    lower === 'systemd' || lower.startsWith('systemd-') ||
    /^libc(\.so|\.a|\b|-)/i.test(lower)
  ) {
    return true;
  }

  // Web / Electron dependencies & bundler artifacts
  if (
    lower.includes('node_modules/') ||
    lower.startsWith('node_modules') ||
    lower.includes('webpack/') ||
    lower.startsWith('core-js') ||
    lower.startsWith('react/') ||
    lower === 'react' ||
    lower.startsWith('vue/') ||
    lower === 'vue' ||
    lower.startsWith('@babel/')
  ) {
    return true;
  }

  return false;
}

const COMMON_SUFFIXES = ['app', 'desktop', 'client', 'pro', 'mobile', 'service', 'core', 'official', 'ui'];

export function stemWord(word: string): string {
  let s = word.toLowerCase().trim();
  if (s.startsWith('authenticat')) return 'authenticat';
  if (s.startsWith('communicat')) return 'communicat';
  if (s.startsWith('messag')) return 'messag';
  if (s.startsWith('crypt')) return 'crypt';
  if (s.startsWith('editor') || s.startsWith('edit')) return 'editor';
  if (s.startsWith('analy')) return 'analy';
  if (s.startsWith('secur')) return 'secur';
  if (s.startsWith('manag')) return 'manag';

  if (s.endsWith('ation')) s = s.slice(0, -5);
  else if (s.endsWith('tion')) s = s.slice(0, -4);
  else if (s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.endsWith('ment')) s = s.slice(0, -4);
  else if (s.endsWith('ers')) s = s.slice(0, -3);
  else if (s.endsWith('er')) s = s.slice(0, -2);
  else if (s.endsWith('ed')) s = s.slice(0, -2);
  else if (s.endsWith('es')) s = s.slice(0, -2);
  else if (s.endsWith('s') && s.length > 3) s = s.slice(0, -1);
  return s;
}

export function cleanToken(token: string): string {
  let s = token.toLowerCase().trim();
  for (const suf of COMMON_SUFFIXES) {
    if (s.length > suf.length + 2) {
      if (s.endsWith(`-${suf}`) || s.endsWith(`_${suf}`)) {
        s = s.slice(0, -(suf.length + 1));
      } else if (s.endsWith(suf)) {
        s = s.slice(0, -suf.length);
      }
    }
  }
  return stemWord(s);
}

const MEDIA_DOMAIN_WORDS = new Set([
  'clip', 'video', 'story', 'creator', 'movie', 'film', 'audio', 'sound', 'voice',
  'media', 'render', 'cut', 'scene', 'stream', 'studio', 'animat', 'caption', 'subtitle'
]);

export function hasMediaDomainToken(tokens: string[]): boolean {
  for (const t of tokens) {
    const clean = cleanToken(t);
    for (const w of MEDIA_DOMAIN_WORDS) {
      if (clean === w || clean.includes(w) || w.includes(clean)) {
        return true;
      }
    }
  }
  return false;
}

export function tokensOverlap(nameTokens: string[], pkgTokens: string[]): boolean {
  // Recognize semantic media domain overlap (e.g. "AI Video Creator" vs "StoryClip-CLI" / "storyclip-cli")
  if (hasMediaDomainToken(nameTokens) && hasMediaDomainToken(pkgTokens)) {
    return true;
  }

  for (const nt of nameTokens) {
    const stemN = cleanToken(nt);
    if (!stemN || stemN.length < 3) continue;
    for (const pt of pkgTokens) {
      const stemP = cleanToken(pt);
      if (!stemP || stemP.length < 3) continue;
      if (stemN === stemP) return true;
      if (stemN.length >= 4 && stemP.startsWith(stemN)) return true;
      if (stemP.length >= 4 && stemN.startsWith(stemP)) return true;
      if (stemP.includes(stemN) || stemN.includes(stemP)) return true;
    }
  }
  return false;
}

const PACKAGE_MANIFEST_FILES = [
  'package.json',
  'setup.py',
  'pyproject.toml',
  'cargo.toml',
  'androidmanifest.xml',
  'info.plist',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'control',
  'pe_header',
  'version_info'
];

export function isPackageManifestFile(filePath?: string): boolean {
  if (!filePath) return false;
  const lower = filePath.toLowerCase();
  return PACKAGE_MANIFEST_FILES.some(f => lower.includes(f));
}

export function extractArchiveRootPackageId(evidence: EvidenceRecord[]): string | null {
  const rootCounts = new Map<string, number>();
  for (const ev of evidence) {
    const p = ev.sourceLocator?.filePath;
    if (!p) continue;
    const parts = p.split(/[/\\]/).filter(Boolean);
    if (parts.length > 1) {
      const topDir = parts[0];
      const lower = topDir.toLowerCase();
      if (!['src', 'lib', 'app', 'node_modules', 'dist', 'build', 'packages', 'server', 'client', 'tests', 'test', 'internal', 'cmd'].includes(lower)) {
        rootCounts.set(topDir, (rootCounts.get(topDir) || 0) + 1);
      }
    }
  }
  let bestRoot: string | null = null;
  let maxCount = 0;
  for (const [dir, count] of rootCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      bestRoot = dir;
    }
  }
  if (bestRoot && maxCount >= 1) {
    const clean = bestRoot
      .replace(/[-_]?(master|main|develop|release|trunk|head)$/i, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .toLowerCase();
    if (clean.length >= 3 && !isBlacklistedIdentitySymbol(clean)) {
      return clean;
    }
  }
  return null;
}

/**
 * Universal Binary Identity Verification & Package Disambiguation Engine.
 * Operates across Android (.apk, .aab), Windows PE (.exe, .dll), macOS (.dmg, .app),
 * Linux (.deb, .rpm, ELF), and Web/Electron (.asar, npm packages).
 */
export function verifyBinaryIdentity(declaredName: string, evidence: EvidenceRecord[] = []): IdentityCheck {
  let detectedPackageId = 'unknown';
  let detectedBinaryName = 'unknown';

  // 1. Check for explicit package/manifest evidence across all formats
  for (const ev of evidence) {
    const rawData = (ev as any).data;
    if (rawData?.packageName && !isBlacklistedIdentitySymbol(String(rawData.packageName))) {
      detectedPackageId = extractBasePackageId(String(rawData.packageName));
      detectedBinaryName = String(rawData.appName || rawData.binaryName || detectedPackageId).trim();
      break;
    }
    if (rawData?.bundleIdentifier && !isBlacklistedIdentitySymbol(String(rawData.bundleIdentifier))) {
      detectedPackageId = extractBasePackageId(String(rawData.bundleIdentifier));
      detectedBinaryName = String(rawData.appName || rawData.binaryName || detectedPackageId).trim();
      break;
    }
    if (rawData?.productName && !isBlacklistedIdentitySymbol(String(rawData.productName))) {
      detectedPackageId = String(rawData.productName).trim();
      detectedBinaryName = detectedPackageId;
      break;
    }
  }

  // 2. Scan manifest records (package.json, setup.py, pyproject.toml, AndroidManifest.xml, Info.plist, control, PE metadata)
  if (detectedPackageId === 'unknown') {
    const manifestEvs = evidence.filter(
      e => (e.observationType as string) === 'manifest_package' ||
           (e.observationType === 'config_manifest' && isPackageManifestFile(e.sourceLocator?.filePath)) ||
           isPackageManifestFile(e.sourceLocator?.filePath)
    );

    for (const manifestEv of manifestEvs) {
      const snippet = manifestEv.dataSnippet || '';
      // npm package.json
      const pkgMatch = snippet.match(/"name"\s*:\s*"([^"]+)"/);
      if (pkgMatch && !isBlacklistedIdentitySymbol(pkgMatch[1])) {
        detectedPackageId = pkgMatch[1];
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // pyproject.toml, setup.py, Cargo.toml (^name = "...")
      const tomlNameMatch = snippet.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
      if (tomlNameMatch && !isBlacklistedIdentitySymbol(tomlNameMatch[1])) {
        detectedPackageId = tomlNameMatch[1];
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // go.mod module
      const goMatch = snippet.match(/^module\s+([^\s\n]+)/m);
      if (goMatch && !isBlacklistedIdentitySymbol(goMatch[1])) {
        detectedPackageId = goMatch[1].split('/').pop() || goMatch[1];
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // Android package="..."
      const androidMatch = snippet.match(/package="([^"]+)"/);
      if (androidMatch && !isBlacklistedIdentitySymbol(androidMatch[1])) {
        detectedPackageId = extractBasePackageId(androidMatch[1]);
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // macOS Info.plist CFBundleIdentifier
      const plistMatch = snippet.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/i) ||
                         snippet.match(/CFBundleIdentifier:\s*([^\s\n]+)/i);
      if (plistMatch && !isBlacklistedIdentitySymbol(plistMatch[1])) {
        detectedPackageId = extractBasePackageId(plistMatch[1]);
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // Linux Debian / control metadata
      const debMatch = snippet.match(/Package:\s*([a-z0-9+.-]+)/i);
      if (debMatch && !isBlacklistedIdentitySymbol(debMatch[1])) {
        detectedPackageId = debMatch[1];
        detectedBinaryName = manifestEv.sourceLocator?.filePath || detectedPackageId;
        break;
      }
      // Windows PE ProductName or OriginalFilename
      const peMatch = snippet.match(/ProductName:\s*"([^"]+)"/i) ||
                      snippet.match(/OriginalFilename:\s*"([^"]+)"/i) ||
                      snippet.match(/InternalName:\s*"([^"]+)"/i);
      if (peMatch && !isBlacklistedIdentitySymbol(peMatch[1])) {
        detectedPackageId = peMatch[1];
        detectedBinaryName = detectedPackageId;
        break;
      }
      if (manifestEv.sourceLocator?.symbol && manifestEv.sourceLocator.symbol !== 'unknown' && !isBlacklistedIdentitySymbol(manifestEv.sourceLocator.symbol)) {
        detectedPackageId = extractBasePackageId(manifestEv.sourceLocator.symbol);
        detectedBinaryName = manifestEv.sourceLocator.filePath || detectedPackageId;
        break;
      }
    }
  }

  // 2.5 Fallback to archive/repository root directory name if no package manifest exists
  if (detectedPackageId === 'unknown') {
    const archiveRootPkg = extractArchiveRootPackageId(evidence);
    if (archiveRootPkg) {
      detectedPackageId = archiveRootPkg;
      detectedBinaryName = archiveRootPkg;
    }
  }

  // 3. Main Component Density & Entrypoint Discovery
  if (detectedPackageId === 'unknown') {
    const candidateScores = new Map<string, { count: number; hasEntrypoint: boolean; sampleBinary: string }>();

    const entrypointRegex = /\b(MainActivity|MainKt|WinMain|wWinMain|DllMain|AppEntry|index\.js|main\.js|main\.ts|main\.py|main\.go|main\.rs)\b/i;
    const reverseDomainRegex = /\b([a-z0-9_]+(?:\.[a-z0-9_]+){2,5})\b/gi;
    const peBinaryRegex = /\b([a-zA-Z0-9_-]+\.(?:exe|dll|dylib|so|app))\b/gi;

    for (const ev of evidence) {
      const symbol = ev.sourceLocator?.symbol || '';
      const snippet = ev.dataSnippet || '';
      const filePath = ev.sourceLocator?.filePath || '';
      const fullText = `${symbol} ${snippet} ${filePath}`;

      const isEntry = entrypointRegex.test(symbol) || entrypointRegex.test(snippet) || entrypointRegex.test(filePath);

      // Extract reverse-domain candidates
      let match: RegExpExecArray | null;
      while ((match = reverseDomainRegex.exec(fullText)) !== null) {
        const rawCandidate = match[1];
        if (!isBlacklistedIdentitySymbol(rawCandidate)) {
          const basePkg = extractBasePackageId(rawCandidate);
          if (!isBlacklistedIdentitySymbol(basePkg)) {
            const entry = candidateScores.get(basePkg) || { count: 0, hasEntrypoint: false, sampleBinary: filePath || basePkg };
            entry.count += 1;
            if (isEntry) {
              entry.hasEntrypoint = true;
              entry.count += 50; // Entrypoint priority weight
            }
            candidateScores.set(basePkg, entry);
          }
        }
      }

      // Extract PE/executable candidates
      while ((match = peBinaryRegex.exec(fullText)) !== null) {
        const rawCandidate = match[1];
        if (!isBlacklistedIdentitySymbol(rawCandidate)) {
          const cleanName = rawCandidate.replace(/\.(exe|dll|dylib|so|app)$/i, '');
          if (!isBlacklistedIdentitySymbol(cleanName)) {
            const entry = candidateScores.get(cleanName) || { count: 0, hasEntrypoint: false, sampleBinary: rawCandidate };
            entry.count += 1;
            if (isEntry) {
              entry.hasEntrypoint = true;
              entry.count += 50;
            }
            candidateScores.set(cleanName, entry);
          }
        }
      }
    }

    // Select candidate with highest density/score
    let bestCandidate: string | null = null;
    let highestScore = -1;
    for (const [candidate, data] of candidateScores.entries()) {
      if (data.count > highestScore) {
        highestScore = data.count;
        bestCandidate = candidate;
        detectedBinaryName = data.sampleBinary;
      }
    }

    if (bestCandidate) {
      detectedPackageId = bestCandidate;
    }
  }

  // 4. Fallback: single symbol or unknown
  if (detectedBinaryName === 'unknown') {
    detectedBinaryName = detectedPackageId !== 'unknown' ? detectedPackageId : 'unknown';
  }

  // 5. Universal Linguistic & Semantic Normalization for Mismatch Evaluation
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
      const nameTokens = nameLower
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .split(/[^a-z0-9]+/)
        .filter(t => t.length > 2);
      const pkgTokens = pkgLower
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .split(/[^a-z0-9]+/)
        .filter(t => t.length > 2);

      const hasOverlap = tokensOverlap(nameTokens, pkgTokens) ||
                         pkgLower.includes(cleanToken(nameLower)) ||
                         cleanToken(nameLower).includes(pkgLower);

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
