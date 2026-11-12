import { Finding } from '@reforge/contracts';

export interface TriageResult {
  businessSignals: Finding[];
  platformPrimitives: Finding[];
  excludedBoilerplate: Finding[];
}

// Format-specific and global boilerplate exclusion rules
const ANDROID_EXCLUDE_PATTERNS = [
  /com\.(braze|adjust|google\.android\.gms|google\.firebase|facebook|appsflyer|applovin|mbridge|ironsource)\..*/i,
  /MaxDebugger.*/i,
  /com\.google\.android\.gms\.(ads|auth)\..*/i,
  /com\.facebook\.ads\..*/i,
  /com\.google\.(android\.libraries\.(phenotype|performance\.primes|social\.licenses|directboot|onegoogle)|apps\.tiktok|android\.datatransport|frameworks)\..*/i,
  /android\.net\.http\.MetaDataHolder/i,
  /com\.google\.android\.build\..*/i,
  /^(intent\s*action|android\.intent\.action|io\.grpc\.action|android\.accounts\.action)\..*/i,
  /^(Intent Action|Broadcast Action|IPC Action):/i,
  /androidx\.(room|work|lifecycle|arch|core|fragment|appcompat|annotation|tracing)\..*/i,
  /classes\d*\.dex/i,
  /android\.permission\.ACCESS_ADSERVICES_.*/i,
  /android\.permission\.(INTERNET|ACCESS_NETWORK_STATE|ACCESS_WIFI_STATE|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE|POST_NOTIFICATIONS)/i,
  /androidx\..*/i
];

const WINDOWS_PE_EXCLUDE_PATTERNS = [
  /^pe\s+section:/i,
  /\b(kernel32|user32|gdi32|advapi32|ntdll|msvcrt|comctl32|shell32|ole32|oleaut32|ws2_32)(\.dll)?\b/i
];

const ELECTRON_WEB_EXCLUDE_PATTERNS = [
  /__webpack_require__/i,
  /chunk-[a-f0-9]+/i,
  /node_modules\//i,
  /webpack\/bootstrap/i,
  /core-js\//i
];

const JAVA_JAR_EXCLUDE_PATTERNS = [
  /\b(DelegatingFilterProxy|StandardSessionFacade)\b/i,
  /org\.(springframework|apache\.catalina|apache\.tomcat)\.web\.filter\..*/i,
  /javax?\.servlet\..*/i,
  /META-INF\//i
];

// Platform primitive patterns (non-domain plumbing)
const PLATFORM_PRIMITIVE_PATTERNS = [
  /\b(sound|audio|oboe|soundpool|canvas|opengl|opengles|vulkan|sdl|directx|directsound)\b/i,
  /\b(sqlite|sharedpreferences|datastore|file_io|filesystem|localstorage|indexeddb|leveldb)\b/i,
  /\b(okhttp|retrofit|httpclient|websocket|socket|network_state|reachability)\b/i,
  /\b(accelerometer|gyroscope|sensor|camera|gps|bluetooth|usb|input_device)\b/i
];

/**
 * Triages reverse-engineered findings into:
 * 1. excludedBoilerplate: noisy compiler chunks, tracking SDKs, OS DLLs, Android boilerplate.
 * 2. platformPrimitives: generic storage, audio, rendering, and network sockets.
 * 3. businessSignals: actual application domain activities, screens, routes, entities, and workflows.
 */
export function triageFindings(findings: Finding[], artifactFormat = ''): TriageResult {
  const result: TriageResult = {
    businessSignals: [],
    platformPrimitives: [],
    excludedBoilerplate: []
  };

  const fmt = artifactFormat.toLowerCase();

  for (const finding of findings) {
    const textToMatch = `${finding.title} ${finding.statement}`;

    // 1. Check format-specific boilerplate
    let isExcluded = false;

    if (fmt.includes('apk') || fmt === 'android') {
      isExcluded = ANDROID_EXCLUDE_PATTERNS.some(p => p.test(textToMatch));
    } else if (fmt.includes('pe') || fmt.includes('exe') || fmt === 'windows') {
      isExcluded = WINDOWS_PE_EXCLUDE_PATTERNS.some(p => p.test(textToMatch));
    } else if (fmt.includes('asar') || fmt.includes('js') || fmt.includes('zip') || fmt === 'electron') {
      isExcluded = ELECTRON_WEB_EXCLUDE_PATTERNS.some(p => p.test(textToMatch));
    } else if (fmt.includes('jar') || fmt === 'java') {
      isExcluded = JAVA_JAR_EXCLUDE_PATTERNS.some(p => p.test(textToMatch));
    }

    // Also check cross-format general exclusions (e.g. if format is generic or unspecified)
    if (!isExcluded) {
      if (
        ANDROID_EXCLUDE_PATTERNS.some(p => p.test(textToMatch)) ||
        WINDOWS_PE_EXCLUDE_PATTERNS.some(p => p.test(textToMatch)) ||
        ELECTRON_WEB_EXCLUDE_PATTERNS.some(p => p.test(textToMatch)) ||
        JAVA_JAR_EXCLUDE_PATTERNS.some(p => p.test(textToMatch))
      ) {
        isExcluded = true;
      }
    }

    if (isExcluded) {
      result.excludedBoilerplate.push(finding);
      continue;
    }

    // 2. Check platform primitives (preserving authentic demangled domain symbols)
    const isDomainSymbol =
      finding.title.startsWith('Demangled Class:') ||
      finding.title.startsWith('Endpoint Literal:') ||
      finding.title.startsWith('Native Export:') ||
      finding.title.startsWith('.NET ');

    const isPrimitive = !isDomainSymbol && PLATFORM_PRIMITIVE_PATTERNS.some(p => p.test(textToMatch));
    if (isPrimitive) {
      result.platformPrimitives.push(finding);
      continue;
    }

    // 3. Otherwise, it is a business domain signal
    result.businessSignals.push(finding);
  }

  return result;
}
