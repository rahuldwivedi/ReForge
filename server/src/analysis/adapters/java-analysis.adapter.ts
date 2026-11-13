import { Injectable, Logger } from '@nestjs/common';
import { BaseReaAdapter } from './base-rea.adapter.js';
import { extractJarFallback } from './static-fallback-extractor.js';

@Injectable()
export class JavaAnalysisAdapter extends BaseReaAdapter {
  protected readonly logger = new Logger(JavaAnalysisAdapter.name);
  readonly id = 'java-analysis-adapter';
  readonly name = 'Java Bytecode Analysis Adapter (REA)';

  supports(source: { kind: string; detectedType?: string }): boolean {
    const type = source.detectedType || source.kind;
    return type === 'java_jar';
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
      stagedFilename: 'app.jar',
      reaSubcommand: 'inspect-maven-gradle-metadata',
      platform: 'java',
      fallbackLabel: 'JAR',
      fallbackExtractor: extractJarFallback
    });
  }
}
