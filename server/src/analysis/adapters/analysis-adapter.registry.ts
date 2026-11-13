import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { AnalysisAdapter } from './analysis-adapter.interface.js';
import { ElectronAnalysisAdapter } from './electron-analysis.adapter.js';
import { AndroidAnalysisAdapter } from './android-analysis.adapter.js';
import { JavaAnalysisAdapter } from './java-analysis.adapter.js';
import { WindowsAnalysisAdapter } from './windows-analysis.adapter.js';
import { LinuxAnalysisAdapter } from './linux-analysis.adapter.js';
import { AppleAnalysisAdapter } from './apple-analysis.adapter.js';
import { SourceAnalysisAdapter } from './source-analysis.adapter.js';
import { RizinAdapter } from './rizin.adapter.js';
import { DotNetDecompAdapter } from './dotnet-decomp.adapter.js';

@Injectable()
export class AnalysisAdapterRegistry {
  private readonly logger = new Logger(AnalysisAdapterRegistry.name);
  private readonly adapters: Map<string, AnalysisAdapter> = new Map();

  constructor(
    @Optional() @Inject(ElectronAnalysisAdapter) electronAdapter?: ElectronAnalysisAdapter,
    @Optional() @Inject(AndroidAnalysisAdapter) androidAdapter?: AndroidAnalysisAdapter,
    @Optional() @Inject(JavaAnalysisAdapter) javaAdapter?: JavaAnalysisAdapter,
    @Optional() @Inject(RizinAdapter) rizinAdapter?: RizinAdapter,
    @Optional() @Inject(DotNetDecompAdapter) dotnetAdapter?: DotNetDecompAdapter,
    @Optional() @Inject(WindowsAnalysisAdapter) windowsAdapter?: WindowsAnalysisAdapter,
    @Optional() @Inject(LinuxAnalysisAdapter) linuxAdapter?: LinuxAnalysisAdapter,
    @Optional() @Inject(AppleAnalysisAdapter) appleAdapter?: AppleAnalysisAdapter,
    @Optional() @Inject(SourceAnalysisAdapter) sourceAdapter?: SourceAnalysisAdapter
  ) {
    if (electronAdapter) this.register(electronAdapter);
    if (androidAdapter) this.register(androidAdapter);
    if (javaAdapter) this.register(javaAdapter);
    if (windowsAdapter) this.register(windowsAdapter);
    if (linuxAdapter) this.register(linuxAdapter);
    if (appleAdapter) this.register(appleAdapter);
    if (rizinAdapter) this.register(rizinAdapter);
    if (dotnetAdapter) this.register(dotnetAdapter);
    if (sourceAdapter) this.register(sourceAdapter);
  }

  register(adapter: AnalysisAdapter): void {
    if (this.adapters.has(adapter.id)) {
      this.logger.warn(`Adapter with id ${adapter.id} already registered, replacing`);
    }
    this.adapters.set(adapter.id, adapter);
    this.logger.log(`Registered analysis adapter: ${adapter.id} (${adapter.name})`);
  }

  getAdapter(id: string): AnalysisAdapter | undefined {
    return this.adapters.get(id);
  }

  getAllAdapters(): AnalysisAdapter[] {
    return Array.from(this.adapters.values());
  }

  findAdapterForFormat(format: string): AnalysisAdapter | undefined {
    // Multiple adapters may understand a container format.  Dispatch must be
    // deterministic and format-specific rather than an accident of provider
    // registration order.
    const preferredAdapterByFormat: Record<string, string> = {
      zip_archive: 'source-analysis-adapter',
      tar_archive: 'source-analysis-adapter',
      windows_pe: 'windows-analysis-adapter',
      debian_package: 'linux-analysis-adapter',
      linux_elf: 'linux-analysis-adapter',
      macos_dmg: 'apple-analysis-adapter',
      macos_app_bundle: 'apple-analysis-adapter'
    };
    const preferredId = preferredAdapterByFormat[format];
    if (preferredId) {
      const preferred = this.adapters.get(preferredId);
      if (preferred?.supports({ kind: format, detectedType: format })) {
        return preferred;
      }
    }

    for (const adapter of this.adapters.values()) {
      if (adapter.supports({ kind: format, detectedType: format })) {
        return adapter;
      }
    }
    return undefined;
  }

  getSupportedFormats(): string[] {
    const candidateFormats = [
      'javascript_bundle',
      'electron_asar',
      'zip_archive',
      'tar_archive',
      'android_apk',
      'java_jar',
      'windows_pe',
      'debian_package',
      'macos_dmg',
      'macos_app_bundle'
    ];
    const formats = new Set<string>();
    for (const fmt of candidateFormats) {
      if (this.findAdapterForFormat(fmt)) {
        formats.add(fmt);
      }
    }
    return Array.from(formats);
  }

  async runPreflightChecks(): Promise<Map<string, { ready: boolean; diagnostics: string[]; version: string }>> {
    const results = new Map();
    for (const adapter of this.adapters.values()) {
      try {
        const result = await adapter.preflight();
        results.set(adapter.id, result);
        this.logger.log(`Preflight for ${adapter.id}: ${result.ready ? 'READY' : 'NOT READY'} (v${result.version})`);
      } catch (err: any) {
        this.logger.error(`Preflight failed for ${adapter.id}: ${err.message}`);
        results.set(adapter.id, { ready: false, diagnostics: [err.message], version: 'unknown' });
      }
    }
    return results;
  }
}
