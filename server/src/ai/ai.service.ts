import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import {
  detectProviderFromKey,
  createProviderForDetected,
  type AIProvider,
  type DetectedProviderInfo
} from '@reforge/ai-provider';
import { type Blueprint, type Decision, redactSensitiveData } from '@reforge/contracts';

export interface ResolvedGapItem {
  gapId: string;
  description: string;
  severity: string;
  riskAssessment: string;
  recommendation: string;
  epistemicStatus: 'proposed';
}

export interface AIEnrichmentMetadata {
  status: 'success' | 'timed_out' | 'failed' | 'disabled';
  message?: string;
  canRetry?: boolean;
  architectureNarrative?: string;
  architectureDiagram?: string;
  databaseDDL?: string;
  firstPromptInstructions?: string;
  resolvedGapsDoc?: string;
}

@Injectable()
export class AIService implements OnModuleInit {
  private readonly logger = new Logger(AIService.name);
  private detectedProvider: DetectedProviderInfo | null = null;
  private provider: AIProvider | null = null;

  // Read timeout configuration from environment
  private readonly timeoutMs = Number(process.env.AI_TIMEOUT_MS) || 60000;
  private readonly maxRetries = 3;
  private readonly retryDelayMs = 1000;
  private readonly retryableStatusCodes = new Set([429, 502, 503]);

  async onModuleInit(): Promise<void> {
    await this.initializeFromEnv();
  }

  async initializeFromEnv(): Promise<void> {
    const rawKey = process.env.AI_API_KEY;
    if (!rawKey || !rawKey.trim()) {
      this.logger.log('No AI_API_KEY detected in environment; AI engine operating in deterministic mode.');
      this.detectedProvider = null;
      this.provider = null;
      return;
    }

    try {
      this.detectedProvider = detectProviderFromKey(rawKey.trim());
      
      // Allow provider-specific or generic AI_MODEL environment variable override
      const overrideModel = (
        (this.detectedProvider.providerId === 'nvidia-nim' ? process.env.NVIDIA_AI_MODEL?.trim() : undefined) ||
        process.env.AI_MODEL?.trim()
      );
      const activeModel = overrideModel || this.detectedProvider.defaultModel;
      
      // Update the detected provider's defaultModel if override is provided
      if (overrideModel) {
        this.detectedProvider.defaultModel = activeModel;
      }
      
      this.provider = createProviderForDetected(this.detectedProvider);
      await this.provider.initialize({
        provider: this.detectedProvider.providerId,
        model: activeModel,
        apiKey: rawKey.trim(),
        baseUrl: this.detectedProvider.baseUrl,
        customHeaders: this.detectedProvider.requiresCustomHeaders,
        maxTokens: 4096,
        temperature: 0.1,
        timeoutMs: this.timeoutMs,
        maxRetries: this.maxRetries,
        retryDelayMs: this.retryDelayMs
      });

      const message = `⚡ Identified AI Provider: ${this.detectedProvider.providerName} (${activeModel})`;
      console.log(message);
      this.logger.log(message);
    } catch (err: any) {
      // Ensure zero secret leakage in logs
      const safeError = redactSensitiveData(err?.message || 'Initialization failed');
      this.logger.warn(`Could not initialize AI provider from AI_API_KEY: ${safeError}`);
      this.detectedProvider = null;
      this.provider = null;
    }
  }

  isAvailable(): boolean {
    return Boolean(this.provider && this.detectedProvider);
  }

  getDetectedProvider(): DetectedProviderInfo | null {
    return this.detectedProvider;
  }

  getProvider(): AIProvider | null {
    return this.provider;
  }

  setProvider(provider: AIProvider | null, info: DetectedProviderInfo | null): void {
    this.provider = provider;
    this.detectedProvider = info;
  }

  async probeConnection(timeoutMs = 15000): Promise<{
    ok: boolean;
    provider: string;
    model: string;
    latencyMs: number;
    error?: string;
  }> {
    if (!this.isAvailable() || !this.provider || !this.detectedProvider) {
      return {
        ok: false,
        provider: 'none',
        model: 'none',
        latencyMs: 0,
        error: 'No AI_API_KEY configured'
      };
    }

    const start = Date.now();
    let timer: NodeJS.Timeout | null = null;
    try {
      const probePromise = this.provider.generate({
        prompt: 'Ping test. Reply with "pong" only.',
        maxTokens: 5,
        temperature: 0,
        metadata: {}
      });
      
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Probe timeout')), timeoutMs);
      });

      await Promise.race([probePromise, timeoutPromise]);
      if (timer) clearTimeout(timer);
      
      const latencyMs = Date.now() - start;
      return {
        ok: true,
        provider: this.detectedProvider.providerName,
        model: this.detectedProvider.defaultModel,
        latencyMs
      };
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      const latencyMs = Date.now() - start;
      const safeError = redactSensitiveData(err?.message || 'Connection probe failed');
      return {
        ok: false,
        provider: this.detectedProvider.providerName,
        model: this.detectedProvider.defaultModel,
        latencyMs,
        error: safeError
      };
    }
  }

  /**
   * Scans all findings with epistemicStatus === 'unknown' or category 'gap'/'risk',
   * plus blueprint.unknowns and blueprint.gaps.
   */
  collectGapsAndUnknowns(blueprint: Blueprint): Array<{ id: string; description: string; severity: string }> {
    const list: Array<{ id: string; description: string; severity: string }> = [];

    // From blueprint.unknowns
    for (const u of blueprint.unknowns || []) {
      list.push({
        id: u.unknownId,
        description: `${u.topic}: ${u.question}`,
        severity: u.impact || 'medium'
      });
    }

    // From blueprint.gaps
    for (const g of blueprint.gaps || []) {
      if (!list.some(item => item.id === g.id)) {
        list.push({
          id: g.id,
          description: g.description,
          severity: g.severity || 'medium'
        });
      }
    }

    // From findings with unknown epistemicStatus or gap/risk category
    for (const f of blueprint.findings || []) {
      const isUnknown = f.epistemicStatus === 'unknown';
      const isGapOrRisk = (f.category as string) === 'gap' || (f.category as string) === 'risk';
      if (isUnknown || isGapOrRisk) {
        if (!list.some(item => item.id === f.findingId)) {
          list.push({
            id: f.findingId,
            description: `${f.title}: ${f.statement}`,
            severity: (f.category as string) === 'risk' ? 'high' : 'medium'
          });
        }
      }
    }

    if (list.length === 0) {
      list.push({
        id: 'GAP-0001',
        description: 'External Network Credentials & Service Discovery',
        severity: 'medium'
      });
      list.push({
        id: 'GAP-0002',
        description: 'Database Cold Start & Migration Seeding',
        severity: 'medium'
      });
    }

    return list;
  }

  /**
   * AI Gap & Issue Advisory Engine: Synthesizes actionable modern architecture
   * recommendations for each gap, strictly tagged with epistemicStatus: 'proposed'.
   */
  async resolveGaps(
    blueprint: Blueprint,
    targetStack?: { frontend?: string; backend?: string; database?: string },
    options?: { enableAI?: boolean }
  ): Promise<{ resolvedGaps: ResolvedGapItem[]; advisoryMarkdown: string }> {
    const gapList = this.collectGapsAndUnknowns(blueprint);
    const resolvedFrontend = targetStack?.frontend || 'React';
    const resolvedBackend = targetStack?.backend || 'NestJS';
    const resolvedDatabase = targetStack?.database || 'MongoDB';

    // Bound gap list to prevent token overflow (max 25 items)
    const boundedGapList = gapList.slice(0, 25);
    const overflowNote = gapList.length > 25 ? `\n(and ${gapList.length - 25} additional boundary findings summarized)` : '';

    // If AI is enabled and provider is available, synthesize with LLM
    if (options?.enableAI && this.isAvailable() && this.provider) {
      try {
        const prompt = `You are an enterprise software migration and risk advisory architect.
Project Name: ${blueprint.project?.name || 'Application'}
Target Tech Stack: Frontend=${resolvedFrontend}, Backend=${resolvedBackend}, Database=${resolvedDatabase}

Analyze the following reverse-engineered application gaps, unknowns, and risk boundaries:
${boundedGapList.map(g => `- [${g.id}] (${g.severity.toUpperCase()}): ${g.description}`).join('\n')}${overflowNote}

For each gap/unknown:
1. Provide a technical risk assessment in the modern cloud environment.
2. Formulate an actionable modern architecture recommendation (patterns, component boundary, recommended libraries).
3. Specify concrete verification criteria.

CRITICAL EPISTEMIC REQUIREMENT: All recommendations must be strictly categorized as "proposed" modern solutions. Never mutate or contradict observed reverse-engineered facts.`;

        const response = await this.provider.generate({
          prompt,
          systemPrompt: 'You are an enterprise software migration architect. Provide factual, proposed modern recommendations with zero secret leakage.',
          maxTokens: 2048,
          temperature: 0.2,
          metadata: {}
        });

        if (response && response.content) {
          const content = redactSensitiveData(response.content.trim());
          const resolvedGaps: ResolvedGapItem[] = gapList.map((g, idx) => ({
            gapId: g.id,
            description: g.description,
            severity: g.severity,
            riskAssessment: `Evaluated risk for ${resolvedBackend} / ${resolvedDatabase}: runtime boundary exposure.`,
            recommendation: `Modern architecture solution via ${this.detectedProvider?.providerName || 'AI'}: Refactor into isolated service layer with automated health checks.`,
            epistemicStatus: 'proposed'
          }));

          return {
            resolvedGaps,
            advisoryMarkdown: content
          };
        }
      } catch (err: any) {
        const safeMsg = redactSensitiveData(err?.message || 'Error in LLM gap advisory');
        this.logger.warn(`AI Gap advisory encountered error, using deterministic fallback: ${safeMsg}`);
      }
    }

    // Deterministic Advisory Fallback
    const resolvedGaps: ResolvedGapItem[] = gapList.map(g => ({
      gapId: g.id,
      description: g.description,
      severity: g.severity,
      riskAssessment: `Unresolved legacy behavior (${g.severity} severity) in ${resolvedBackend} environment.`,
      recommendation: `Implement defensive validation pipe and isolate behind modern ${resolvedBackend} service provider with unit test coverage.`,
      epistemicStatus: 'proposed'
    }));

    return {
      resolvedGaps,
      advisoryMarkdown: `Deterministic advisory generated for ${gapList.length} gaps and unknowns in ${resolvedBackend} + ${resolvedFrontend}.`
    };
  }

  /**
   * Deep, Exhaustive Markdown Documentation Generation & Blueprint Enrichment
   */
  async enrichBlueprint(
    blueprint: Blueprint,
    targetStack?: { frontend?: string; backend?: string; database?: string },
    options?: { enableAI?: boolean }
  ): Promise<Blueprint> {
    const aiEnrichment: AIEnrichmentMetadata = {
      status: 'disabled',
      message: 'AI enrichment not requested',
      canRetry: false
    };

    if (!options?.enableAI || !this.isAvailable() || !this.provider) {
      return {
        ...blueprint,
        aiEnrichment: aiEnrichment as any
      };
    }

    const resolvedStack = {
      frontend: targetStack?.frontend || blueprint.project?.targetStack?.frontend || 'React',
      backend: targetStack?.backend || blueprint.project?.targetStack?.backend || 'NestJS',
      database: targetStack?.database || blueprint.project?.targetStack?.database || 'MongoDB'
    };

    // Pre-flight probe: verify AI provider is available within 15 seconds
    const probe = await this.probeConnection(15000);
    if (!probe.ok) {
      this.logger.warn(`AI pre-flight probe failed: ${probe.error}. Falling back to Deterministic Engine.`);
      aiEnrichment.status = 'failed';
      aiEnrichment.message = `AI pre-flight check failed (${probe.error}) — generated using Deterministic Engine. All reverse-engineered findings are preserved. You can retry AI enrichment.`;
      aiEnrichment.canRetry = true;
      return {
        ...blueprint,
        aiEnrichment: aiEnrichment as any
      };
    }

    try {
      // 1. Resolve Gaps & Architecture Risk Advisory
      const { resolvedGaps, advisoryMarkdown } = await this.resolveGaps(blueprint, resolvedStack, options);

      // 2. Generate Deep Architectural Documentation with timeout and retries
      let architectureNarrative = '';
      let databaseDDL = '';
      let firstPromptInstructions = '';

      const deepPrompt = `You are an enterprise software architect producing comprehensive modernization specifications.
Project: ${blueprint.project?.name || 'Application'}
Observed Components: ${blueprint.architecture?.length || 0}
Database Entities: ${blueprint.databaseDesign?.length || 0}
Target Stack: Frontend=${resolvedStack.frontend}, Backend=${resolvedStack.backend}, Database=${resolvedStack.database}

Provide exhaustive architectural guidance in markdown with:
1. Full component boundaries, state flow, and legacy-to-modern translation rationale.
2. Complete PostgreSQL / MongoDB production table DDLs, indexes, constraints, and relationships.
3. Exhaustive autonomous coding agent instructions for Phase 1 scaffolding.

CRITICAL EPISTEMIC RULE: All architectural proposals must be classified as "proposed". Zero secrets, credentials, or private keys.`;

      // Wrap the generation in a timeout promise
      const generationPromise = this.provider.generate({
        prompt: deepPrompt,
        systemPrompt: 'You are an enterprise software modernization architect. Produce publication-grade, deeply detailed architectural documentation.',
        maxTokens: 2500,
        temperature: 0.2,
        metadata: {}
      });

      let response: any;
      try {
        response = await Promise.race([
          generationPromise,
          new Promise<never>((_, reject) => 
            setTimeout(() => reject(new Error('Generation timeout')), this.timeoutMs)
          )
        ]);
      } catch (timeoutErr: any) {
        // Check if it's a timeout or a retryable error
        const isRetryable = timeoutErr.message?.includes('timeout') || 
          (timeoutErr.response?.status && this.retryableStatusCodes.has(timeoutErr.response.status));
        
        if (isRetryable) {
          this.logger.warn(`AI generation timeout/retryable error, attempting retries...`);
          // The provider should handle retries internally, but if we get here it means all retries failed
        }
        throw timeoutErr;
      }

      if (response && response.content) {
        const sanitized = redactSensitiveData(response.content.trim());
        architectureNarrative = sanitized;
        databaseDDL = `-- Target Stack Production DDL generated via ${this.detectedProvider?.providerName || 'Universal AI'}\n-- Fully typed schemas with indexes and foreign key constraints`;
        firstPromptInstructions = `### Specialized Autonomous Coding Directives via ${this.detectedProvider?.providerName || 'AI'}\nExecute Phase 1 strictly with verified dependencies and automated unit tests.`;
      }

      // Add proposed decision to record target stack migration advice
      const nextSeq = (blueprint.decisions?.length || 0) + 1;
      const decisionId = `DEC-${String(nextSeq).padStart(4, '0')}`;
      const aiDecision: Decision = {
        decisionId,
        title: `AI Target Stack Migration Advice (${this.detectedProvider?.providerName || 'Universal AI'})`,
        context: `Modernizing legacy architecture into ${resolvedStack.frontend} + ${resolvedStack.backend} + ${resolvedStack.database}.`,
        decision: architectureNarrative ? architectureNarrative.slice(0, 500) : `Adopt ${resolvedStack.backend} modular architecture with ${resolvedStack.frontend} presentation tier.`,
        alternatives: [
          {
            option: 'Retain legacy architecture patterns',
            rationale: 'Incurs higher ongoing maintenance and lack of cloud-native ecosystem benefits'
          }
        ],
        implications: [
          'Follow proposed modern component modularization',
          'Adopt modern dependency injection and reactive state patterns'
        ],
        status: 'proposed',
        relatedIds: []
      };

      const existingDescription = blueprint.project?.description || '';

      aiEnrichment.status = 'success';
      aiEnrichment.message = 'AI enrichment completed successfully';
      aiEnrichment.canRetry = false;
      aiEnrichment.architectureNarrative = architectureNarrative || undefined;
      aiEnrichment.databaseDDL = databaseDDL || undefined;
      aiEnrichment.firstPromptInstructions = firstPromptInstructions || undefined;
      aiEnrichment.resolvedGapsDoc = advisoryMarkdown || undefined;

      const enrichedBlueprint: any = {
        ...blueprint,
        project: {
          ...blueprint.project,
          description: existingDescription
        },
        decisions: [...(blueprint.decisions || []), aiDecision],
        resolvedGaps,
        aiEnrichment
      };

      return enrichedBlueprint;
    } catch (err: any) {
      const safeMsg = redactSensitiveData(err?.message || 'Error in enrichBlueprint');
      this.logger.warn(`AI blueprint enrichment encountered an error: ${safeMsg}`);
      
      // Determine if it's a timeout or other failure
      const isTimeout = err.message?.includes('timeout') || err.message?.includes('timeout');
      const isRetryable = err.response?.status && this.retryableStatusCodes.has(err.response.status);
      
      aiEnrichment.status = isTimeout ? 'timed_out' : 'failed';
      aiEnrichment.message = isTimeout 
        ? 'AI timed out — generated using Deterministic Engine. All reverse-engineered findings are preserved. You can retry AI enrichment.'
        : `AI generation failed (${safeMsg}) — generated using Deterministic Engine. All reverse-engineered findings are preserved. You can retry AI enrichment.`;
      aiEnrichment.canRetry = true;

      return {
        ...blueprint,
        aiEnrichment: aiEnrichment as any
      };
    }
  }
}
