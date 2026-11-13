import { Injectable, Logger } from '@nestjs/common';
import { BaseReaAdapter } from './base-rea.adapter.js';
import { extractApkFallback } from './static-fallback-extractor.js';

@Injectable()
export class AndroidAnalysisAdapter extends BaseReaAdapter {
  protected readonly logger = new Logger(AndroidAnalysisAdapter.name);
  readonly id = 'android-analysis-adapter';
  readonly name = 'Android APK Analysis Adapter (REA)';

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return type === 'android_apk';
  }

  async analyze(input: {
    safePath: string;
    jobId: string;
    profile?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }) {
    return this.runReaWithFallback({
      ...input,
      stagedFilename: 'app.apk',
      reaSubcommand: 'inspect-android-package',
      platform: 'android',
      fallbackLabel: 'APK',
      fallbackExtractor: extractApkFallback
    });
  }
}
