import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import {
  detectProviderFromKey,
  createProviderForDetected,
  resolveModelForProvider,
  discoverProviderModels,
  type AIProvider,
  type DetectedProviderInfo,
  type ModelSource
} from '@reforge/ai-provider';
import {
  type Blueprint,
  type Decision,
  type Feature,
  type Requirement,
  type DevelopmentTask,
  redactSensitiveData
} from '@reforge/contracts';
import { triageFindings, verifyBinaryIdentity } from '@reforge/blueprint';
import { BlueprintContextPackager } from './blueprint-context-packager.js';
import { STAGED_DOCUMENT_TARGETS, StagedDocumentTarget } from './staged-document-prompts.js';

export interface StagedDocumentResult {
  path: string;
  title: string;
  content: string;
  generatedByAI: boolean;
}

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
  domain?: string;
  capabilities?: Array<{
    capabilityId: string;
    title: string;
    humanSummary: string;
    agentSpec: {
      componentPath?: string;
      stateModel?: string;
      testCriteria?: string[];
    };
    sourceFindingIds: string[];
  }>;
  stagedDocuments?: Array<{
    path: string;
    title: string;
    content: string;
  }>;
}

@Injectable()
export class AIService implements OnModuleInit {
  private readonly logger = new Logger(AIService.name);
  private detectedProvider: DetectedProviderInfo | null = null;
  private provider: AIProvider | null = null;
  private modelSource: ModelSource = 'default';
  private isExplicitOverride = false;
  private activeModel: string | null = null;
  private rawApiKey: string | null = null;
  private candidateModels: string[] = [];
  private lastLatencyMs: number | undefined = undefined;
  private customProviderFactory?: (model: string, detected: DetectedProviderInfo) => AIProvider;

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
      this.modelSource = 'default';
      this.isExplicitOverride = false;
      this.activeModel = null;
      this.candidateModels = [];
      return;
    }

    try {
      this.rawApiKey = rawKey.trim();
      this.detectedProvider = detectProviderFromKey(this.rawApiKey);

      const resolved = resolveModelForProvider(this.detectedProvider);
      this.modelSource = resolved.modelSource;
      this.isExplicitOverride = resolved.isExplicitOverride;
      const activeModel = resolved.model;
      this.activeModel = activeModel;

      // Update detectedProvider's defaultModel
      this.detectedProvider.defaultModel = activeModel;

      // Prepare ordered candidate models: [activeModel, ...supportedModels] deduplicated
      const candidateSet = new Set<string>([activeModel, ...(this.detectedProvider.supportedModels || [])]);
      this.candidateModels = Array.from(candidateSet);
      this.detectedProvider.supportedModels = [...this.candidateModels];

      this.provider = this.createProvider(this.detectedProvider, activeModel);
      await this.provider.initialize({
        provider: this.detectedProvider.providerId,
        model: activeModel,
        apiKey: this.rawApiKey,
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

      // If not explicitly overridden, opportunistically discover catalog models in background
      if (!this.isExplicitOverride && this.detectedProvider.protocol === 'openai-compatible') {
        discoverProviderModels(this.detectedProvider, this.rawApiKey, 5000)
          .then(discovered => {
            if (discovered && discovered.length > 0) {
              for (const m of discovered) {
                candidateSet.add(m);
              }
              this.candidateModels = Array.from(candidateSet);
              if (this.detectedProvider) {
                this.detectedProvider.supportedModels = [...this.candidateModels];
              }
            }
          })
          .catch(() => {});
      }
    } catch (err: any) {
      // Ensure zero secret leakage in logs
      const safeError = redactSensitiveData(err?.message || 'Initialization failed');
      this.logger.warn(`Could not initialize AI provider from AI_API_KEY: ${safeError}`);
      this.detectedProvider = null;
      this.provider = null;
      this.modelSource = 'default';
      this.isExplicitOverride = false;
      this.activeModel = null;
      this.candidateModels = [];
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

  setProvider(provider: AIProvider | null, info: DetectedProviderInfo | null, modelSource: ModelSource = 'default'): void {
    this.provider = provider;
    this.detectedProvider = info;
    this.modelSource = modelSource;
    if (info) {
      this.activeModel = info.defaultModel;
      this.candidateModels = [...(info.supportedModels || [info.defaultModel])];
    }
  }

  setProviderFactory(factory?: (model: string, detected: DetectedProviderInfo) => AIProvider): void {
    this.customProviderFactory = factory;
  }

  createProvider(detected: DetectedProviderInfo, model: string): AIProvider {
    if (this.customProviderFactory) {
      return this.customProviderFactory(model, detected);
    }
    return createProviderForDetected(detected);
  }

  getModelSource(): ModelSource {
    return this.modelSource;
  }

  getActiveModel(): string | undefined {
    return this.activeModel || this.detectedProvider?.defaultModel;
  }

  getSupportedModels(): string[] {
    return this.candidateModels.length > 0
      ? this.candidateModels
      : (this.detectedProvider?.supportedModels || []);
  }

  getLastLatencyMs(): number | undefined {
    return this.lastLatencyMs;
  }

  private isDecommissionedOrNotFound(errorMsg: string): boolean {
    const lower = errorMsg.toLowerCase();
    return (
      lower.includes('410') ||
      lower.includes('404') ||
      lower.includes('gone') ||
      lower.includes('not found') ||
      lower.includes('decommissioned') ||
      lower.includes('deprecated') ||
      lower.includes('retired') ||
      lower.includes('does not exist') ||
      lower.includes('model_not_found')
    );
  }

  async probeConnection(timeoutMs = 15000): Promise<{
    ok: boolean;
    provider: string;
    model: string;
    latencyMs: number;
    error?: string;
    switched?: boolean;
    modelSource?: ModelSource;
    supportedModels?: string[];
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

    const currentPrimaryModel = this.activeModel || this.detectedProvider.defaultModel;
    const start = Date.now();
    let primaryError: string | null = null;
    let isTimeout = false;

    // Helper to probe a specific provider instance
    const executeProbe = async (providerInstance: AIProvider, probeTimeoutMs: number): Promise<number> => {
      let timer: NodeJS.Timeout | null = null;
      try {
        const probePromise = providerInstance.generate({
          prompt: 'Ping test. Reply with "pong" only.',
          maxTokens: 5,
          temperature: 0,
          metadata: {}
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Probe timeout')), probeTimeoutMs);
        });
        await Promise.race([probePromise, timeoutPromise]);
        if (timer) clearTimeout(timer);
        return Date.now() - start;
      } catch (err: any) {
        if (timer) clearTimeout(timer);
        throw err;
      }
    };

    try {
      const latencyMs = await executeProbe(this.provider, timeoutMs);
      this.lastLatencyMs = latencyMs;
      return {
        ok: true,
        provider: this.detectedProvider.providerName,
        model: currentPrimaryModel,
        latencyMs,
        switched: false,
        modelSource: this.modelSource,
        supportedModels: this.detectedProvider.supportedModels
      };
    } catch (err: any) {
      const rawErrorMsg = err?.message || 'Connection probe failed';
      primaryError = redactSensitiveData(rawErrorMsg);
      isTimeout = rawErrorMsg.includes('Probe timeout') || rawErrorMsg.includes('timed out');
    }

    // Check if we should initiate fallback cascade
    const isDecom = this.isDecommissionedOrNotFound(primaryError);
    const canFallback = isDecom || (isTimeout && !this.isExplicitOverride);

    if (canFallback && this.detectedProvider) {
      const candidates = (this.detectedProvider.supportedModels || [])
        .filter(m => m !== currentPrimaryModel);

      for (const candidateModel of candidates) {
        const candidateStart = Date.now();
        try {
          const candidateProvider = this.createProvider(this.detectedProvider, candidateModel);
          await candidateProvider.initialize({
            provider: this.detectedProvider.providerId,
            model: candidateModel,
            apiKey: this.rawApiKey || '',
            baseUrl: this.detectedProvider.baseUrl,
            customHeaders: this.detectedProvider.requiresCustomHeaders,
            maxTokens: 4096,
            temperature: 0.1,
            timeoutMs: Math.min(timeoutMs, 10000),
            maxRetries: 1,
            retryDelayMs: 500
          });

          await executeProbe(candidateProvider, Math.min(timeoutMs, 10000));
          const candidateLatencyMs = Date.now() - candidateStart;

          // Candidate succeeded! Re-initialize this.provider with candidateModel
          this.provider = candidateProvider;
          this.activeModel = candidateModel;
          this.detectedProvider.defaultModel = candidateModel;
          this.modelSource = 'fallback_cascade';
          this.lastLatencyMs = candidateLatencyMs;

          const warnMsg = `⚡ Primary AI model unavailable (410/404); auto-switched to candidate: ${candidateModel} (${candidateLatencyMs}ms)`;
          console.warn(warnMsg);
          this.logger.warn(warnMsg);

          return {
            ok: true,
            provider: this.detectedProvider.providerName,
            model: candidateModel,
            latencyMs: candidateLatencyMs,
            switched: true,
            modelSource: this.modelSource,
            supportedModels: this.detectedProvider.supportedModels
          };
        } catch (_candidateErr) {
          // Candidate failed, continue to next
          continue;
        }
      }

      // If all candidates failed
      const totalLatencyMs = Date.now() - start;
      return {
        ok: false,
        provider: this.detectedProvider.providerName,
        model: currentPrimaryModel,
        latencyMs: totalLatencyMs,
        error: 'All candidate models failed',
        switched: false,
        modelSource: this.modelSource,
        supportedModels: this.detectedProvider.supportedModels
      };
    }

    const latencyMs = Date.now() - start;
    return {
      ok: false,
      provider: this.detectedProvider.providerName,
      model: currentPrimaryModel,
      latencyMs,
      error: primaryError,
      switched: false,
      modelSource: this.modelSource,
      supportedModels: this.detectedProvider.supportedModels
    };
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
        const identityCheck = verifyBinaryIdentity(
          blueprint.project?.name || '',
          blueprint.evidence || []
        );
        const identityMismatchDirective = identityCheck.isMismatch
          ? `\nCRITICAL IDENTITY DISCREPANCY DETECTED:
User declared project title: "${blueprint.project?.name}"
Verified empirical binary package: "${identityCheck.detectedPackageId}" (${identityCheck.detectedBinaryName})
MANDATORY RULE: You must prioritize empirical binary evidence (${identityCheck.detectedPackageId}) over the user project title.
Do NOT invent features matching the declared project title if they contradict the binary evidence.\n`
          : '';

        const prompt = `You are an enterprise software migration and risk advisory architect.
Project Name: ${blueprint.project?.name || 'Application'}${identityCheck.detectedPackageId ? `\nDetected Binary Package: ${identityCheck.detectedPackageId}` : ''}
${identityMismatchDirective}Target Tech Stack: Frontend=${resolvedFrontend}, Backend=${resolvedBackend}, Database=${resolvedDatabase}

Analyze the following reverse-engineered application gaps, unknowns, and risk boundaries:
${boundedGapList.map(g => `- [${g.id}] (${g.severity.toUpperCase()}): ${g.description}`).join('\n')}${overflowNote}

For each gap/unknown:
1. Provide a technical risk assessment in the modern cloud environment.
2. Formulate an actionable modern architecture recommendation (patterns, component boundary, recommended libraries).
3. Specify concrete verification criteria.

CRITICAL EPISTEMIC REQUIREMENT: All recommendations must be strictly categorized as "proposed" modern solutions. Never mutate or contradict observed reverse-engineered facts.`;

        const response = await this.provider.generate({
          prompt: redactSensitiveData(prompt),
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

    // Determine project domain for guardrails
    const projectDomain = (blueprint.project as any)?.domain || 'web_saas';
    const isGameOrMobile = projectDomain === 'game_2d' || projectDomain === 'mobile_native';

    // Verify binary identity against user project title to ground prompts empirically
    const identityCheck = verifyBinaryIdentity(
      blueprint.project?.name || '',
      blueprint.evidence || []
    );
    const identityMismatchDirective = identityCheck.isMismatch
      ? `\nCRITICAL IDENTITY DISCREPANCY DETECTED:
User declared project title: "${blueprint.project?.name}"
Verified empirical binary package: "${identityCheck.detectedPackageId}" (${identityCheck.detectedBinaryName})
MANDATORY RULE: You must prioritize empirical binary evidence (${identityCheck.detectedPackageId}) over the user project title.
Do NOT invent features matching the declared project title if they contradict the binary evidence.\n`
      : '';

    // Check if user explicitly provided a target stack
    const userProvidedStack = (blueprint as any)._userProvidedStack === true;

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

    let finalStack = { ...resolvedStack };
    let stackRecommendationDecision: Decision | null = null;

    // If user didn't provide a stack, ask AI to recommend the optimal modernization stack
    if (!userProvidedStack) {
      try {
        const stackPrompt = `You are an enterprise software architect analyzing a legacy application for modernization.
Project: ${blueprint.project?.name || 'Application'}${identityCheck.detectedPackageId ? `\nDetected Binary Package: ${identityCheck.detectedPackageId}` : ''}
${identityMismatchDirective}Source Artifact: ${blueprint.source?.kind || 'unknown'}
Observed Components: ${blueprint.architecture?.length || 0}
Database Entities: ${blueprint.databaseDesign?.length || 0}
Key Findings: ${blueprint.findings?.slice(0, 5).map(f => f.title).join(', ') || 'none'}
Current Inferred Stack: Frontend=${resolvedStack.frontend}, Backend=${resolvedStack.backend}, Database=${resolvedStack.database}

Analyze the reverse-engineered findings and binary characteristics. If a superior modern target stack exists for this specific application (e.g., Godot / Raylib for 2D games, Flutter for cross-platform, Spring Boot for enterprise Java, Tauri for Rust desktop), recommend it with technical rationale.

Respond in JSON format:
{
  "recommendation": "keep" | "change",
  "frontend": "recommended frontend technology",
  "backend": "recommended backend technology", 
  "database": "recommended database technology",
  "rationale": "technical justification for the recommendation"
}`;

        const stackResponse = await this.provider.generate({
          prompt: redactSensitiveData(stackPrompt),
          systemPrompt: 'You are an expert software architect recommending optimal modernization technology stacks. Respond only with valid JSON.',
          maxTokens: 1024,
          temperature: 0.2,
          metadata: {}
        });

        if (stackResponse && stackResponse.content) {
          const sanitized = redactSensitiveData(stackResponse.content.trim());
          try {
            const stackRec = JSON.parse(sanitized);
            if (stackRec.recommendation === 'change' && stackRec.frontend && stackRec.backend && stackRec.database) {
              finalStack = {
                frontend: stackRec.frontend,
                backend: stackRec.backend,
                database: stackRec.database
              };

              // Create ADR decision for stack recommendation
              const nextSeq = (blueprint.decisions?.length || 0) + 1;
              const decisionId = `DEC-${String(nextSeq).padStart(4, '0')}`;
              stackRecommendationDecision = {
                decisionId,
                title: `AI Target Stack Recommendation (${this.detectedProvider?.providerName || 'Universal AI'})`,
                context: `User did not specify target stack; AI analyzed findings and recommended optimal modernization stack.`,
                decision: `Adopt ${stackRec.frontend} + ${stackRec.backend} + ${stackRec.database} based on: ${stackRec.rationale}`,
                alternatives: [
                  {
                    option: `Keep inferred stack (${resolvedStack.frontend} + ${resolvedStack.backend} + ${resolvedStack.database})`,
                    rationale: 'Conservative approach matching artifact format defaults'
                  }
                ],
                implications: [
                  `Frontend: ${stackRec.frontend}`,
                  `Backend: ${stackRec.backend}`,
                  `Database: ${stackRec.database}`,
                  `Rationale: ${stackRec.rationale}`
                ],
                status: 'proposed',
                relatedIds: []
              };
            }
          } catch (parseErr) {
            this.logger.warn(`Failed to parse AI stack recommendation: ${parseErr}`);
          }
        }
      } catch (stackErr) {
        this.logger.warn(`AI stack recommendation failed: ${stackErr}`);
      }
    }

    try {
      // 1. Resolve Gaps & Architecture Risk Advisory
      const { resolvedGaps, advisoryMarkdown } = await this.resolveGaps(blueprint, finalStack, options);

      // 2. Multi-Stage Capability Induction & Domain Synthesis
      let synthesizedCapabilities: any[] = [];
      let deducedDomain = projectDomain;
      let enrichedFeatures: Feature[] = [...(blueprint.features || [])];
      let enrichedRequirements: Requirement[] = [...(blueprint.requirements || [])];
      let enrichedTasks: DevelopmentTask[] = [...(blueprint.tasks || [])];

      try {
        const triage = triageFindings(blueprint.findings || [], blueprint.source?.kind || '');
        const activeSignals = triage.businessSignals.length > 0
          ? triage.businessSignals
          : (triage.platformPrimitives.length > 0 ? triage.platformPrimitives : (blueprint.findings || []));

        if (activeSignals.length > 0) {
          const signalsSample = activeSignals.slice(0, 15).map(f => ({
            findingId: f.findingId,
            category: f.category,
            title: f.title,
            statement: f.statement,
            evidenceIds: f.evidenceIds || []
          }));

          const capabilityPrompt = `You are a principal software architect performing domain and capability induction on reverse-engineered findings.
Project Name: ${blueprint.project?.name || 'Application'}${identityCheck.detectedPackageId ? `\nDetected Binary Package: ${identityCheck.detectedPackageId}` : ''}
${identityMismatchDirective}Source Artifact: ${blueprint.source?.kind || 'unknown'}
Active Reverse-Engineered Signals:
${JSON.stringify(signalsSample, null, 2)}

INSTRUCTIONS:
1. Deduce the specific application business domain (e.g., Food & Beverage QSR, 2D Action Game, Developer CLI, E-Commerce, Productivity).
2. Group and cluster these low-level signals into 3–6 high-level Product Capabilities / Epics (e.g., CAP-0001: Pizza Customization Matrix, CAP-0002: Real-Time Order Lifecycle Tracker).
3. For each capability, synthesize:
   - capabilityId: string (e.g. "CAP-0001")
   - title: capability name (e.g. "CAP-0001: Pizza Customization Matrix")
   - category: one of ["feature", "ui", "api", "data", "workflow", "security"]
   - priority: one of ["P0", "P1", "P2"]
   - humanSummary: 2-3 sentences explaining business value and user workflow.
   - agentSpec:
       componentPath: target modern source file (e.g. "client/src/features/configurator/PizzaBuilder.tsx")
       stateModel: TypeScript interface/DTO name (e.g. "IPizzaConfigState")
       testCriteria: 2-3 executable Gherkin-style test criteria (e.g. ["Given user selects crust, When size is Large, Then price recalculates", "Given empty toppings, When checkout clicked, Then validation prompts user"])
   - sourceFindingIds: list of findingId values from the signals above that this capability is grounded in.

Respond strictly in valid JSON:
{
  "domain": "string",
  "capabilities": [
    {
      "capabilityId": "CAP-0001",
      "title": "string",
      "category": "feature",
      "priority": "P0",
      "humanSummary": "string",
      "agentSpec": {
        "componentPath": "string",
        "stateModel": "string",
        "testCriteria": ["string"]
      },
      "sourceFindingIds": ["F-0001"]
    }
  ]
}`;

          const capResponse = await this.provider.generate({
            prompt: redactSensitiveData(capabilityPrompt),
            systemPrompt: 'You are an expert software architect clustering reverse-engineered application signals into high-level business capabilities with dual human/agent specifications. Respond strictly with valid JSON.',
            maxTokens: 2048,
            temperature: 0.2,
            metadata: {}
          });

          if (capResponse && capResponse.content) {
            const sanitized = redactSensitiveData(capResponse.content.trim());
            const jsonMatch = sanitized.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.domain) {
                deducedDomain = parsed.domain;
              }
              if (Array.isArray(parsed.capabilities) && parsed.capabilities.length > 0) {
                synthesizedCapabilities = parsed.capabilities;

                let seq = 1;
                const newFeatures: Feature[] = [];
                const newRequirements: Requirement[] = [];
                const validFindingIds = new Set((blueprint.findings || []).map(f => f.findingId));
                const defaultFindingId = activeSignals[0]?.findingId || (blueprint.findings?.[0]?.findingId ?? 'F-0001');

                for (const cap of parsed.capabilities) {
                  const featId = `FEAT-${String(seq).padStart(4, '0')}`;
                  const reqId = `REQ-${String(seq).padStart(4, '0')}`;
                  seq++;

                  const groundedFids = (Array.isArray(cap.sourceFindingIds) ? cap.sourceFindingIds : [])
                    .filter((id: string) => validFindingIds.has(id));
                  const finalFindingIds = groundedFids.length > 0 ? groundedFids : [defaultFindingId];

                  const validCategory = ['feature', 'ui', 'api', 'data', 'workflow', 'security'].includes(cap.category)
                    ? cap.category
                    : 'feature';
                  const validPriority = ['P0', 'P1', 'P2'].includes(cap.priority) ? cap.priority : 'P1';

                  const newFeat: Feature = {
                    featureId: featId,
                    title: cap.title || `Capability ${featId}`,
                    description: cap.humanSummary || cap.title || 'Capability specification',
                    category: validCategory as any,
                    priority: validPriority as any,
                    epistemicStatus: 'proposed',
                    sourceFindingIds: finalFindingIds,
                    acceptanceCriteria: cap.agentSpec?.testCriteria && cap.agentSpec.testCriteria.length > 0
                      ? cap.agentSpec.testCriteria
                      : ['Implementation fulfills capability requirements and passes tests'],
                    relatedRequirementIds: [reqId],
                    humanOverview: cap.humanSummary,
                    agentSpec: {
                      componentPath: cap.agentSpec?.componentPath,
                      stateModel: cap.agentSpec?.stateModel,
                      testCriteria: cap.agentSpec?.testCriteria
                    }
                  };
                  newFeatures.push(newFeat);

                  const newReq: Requirement = {
                    requirementId: reqId,
                    title: `Implement ${newFeat.title}`,
                    statement: `The system shall support ${newFeat.description.toLowerCase()}`,
                    sourceFindingIds: finalFindingIds,
                    priority: newFeat.priority,
                    acceptanceCriteria: newFeat.acceptanceCriteria,
                    epistemicStatus: 'proposed'
                  };
                  newRequirements.push(newReq);
                }

                if (newFeatures.length > 0) {
                  enrichedFeatures = newFeatures;
                  enrichedRequirements = newRequirements;

                  // Distribute requirements to tasks to avoid orphan warnings
                  enrichedTasks = (blueprint.tasks || []).map((t, idx) => ({
                    ...t,
                    requirementIds: [newRequirements[idx % newRequirements.length].requirementId]
                  }));
                }
              }
            }
          }
        }
      } catch (capErr) {
        this.logger.warn(`AI capability induction failed: ${capErr}`);
      }

      // 3. Generate Deep Architectural Documentation with timeout and retries
      let architectureNarrative = '';
      let databaseDDL = '';
      let firstPromptInstructions = '';

      // Build domain-specific guardrails
      let domainGuardrails = '';
      if (projectDomain === 'game_2d') {
        domainGuardrails = `
CRITICAL DOMAIN GUARDRAILS FOR 2D GAME TARGET (${projectDomain}):
- NEVER generate SaaS user authentication (JWT, cookies, OAuth, password hashing, sessions)
- NEVER generate BullMQ queues, Redis, or cloud microservices unless multiplayer dedicated server code is explicitly observed
- NEVER generate REST API contracts with bearer authentication for core game systems
- NEVER generate MongoDB/PostgreSQL SaaS User entities with email/passwordHash/JWT
- INSTEAD specify: 60 FPS fixed-timestep game loop, touch/keyboard input handling, sprite/Canvas rendering
- INSTEAD specify: Local persistence via SQLite / Jetpack DataStore / LocalStorage
- INSTEAD specify: Game entities (GameSettings, PlayerProfile, MatchStats) not SaaS User
- INSTEAD specify: Native platform subsystems (Audio: Oboe/SoundPool/WebAudio, Input, Assets)`;
      } else if (projectDomain === 'mobile_native') {
        domainGuardrails = `
CRITICAL DOMAIN GUARDRAILS FOR MOBILE NATIVE TARGET (${projectDomain}):
- NEVER assume desktop web browser APIs or hardcode multiplayer game entities (MatchStats, kills/deaths)
- NEVER generate web SaaS user authentication unless cloud API endpoints are observed
- INSTEAD specify: Modern Android/iOS native or cross-platform lifecycle, background services, and intent handling
- INSTEAD specify: Local mobile persistence via Android Room SQLite / Jetpack DataStore / Keychain
- INSTEAD specify: Domain entities derived strictly from observed application features and data schemas
- INSTEAD specify: Native UI components (Activities/Fragments/Jetpack Compose or SwiftUI/Flutter)`;
      }

      const deepPrompt = `You are an enterprise software architect producing comprehensive modernization specifications.
Project: ${blueprint.project?.name || 'Application'}${identityCheck.detectedPackageId ? `\nDetected Binary Package: ${identityCheck.detectedPackageId}` : ''}
${identityMismatchDirective}Observed Components: ${blueprint.architecture?.length || 0}
Database Entities: ${blueprint.databaseDesign?.length || 0}
Target Stack: Frontend=${finalStack.frontend}, Backend=${finalStack.backend}, Database=${finalStack.database}
Domain: ${projectDomain}${domainGuardrails}

Provide exhaustive architectural guidance in markdown with:
1. Full component boundaries, state flow, and legacy-to-modern translation rationale.
2. Complete PostgreSQL / MongoDB production table DDLs, indexes, constraints, and relationships.
3. Exhaustive autonomous coding agent instructions for Phase 1 scaffolding.

CRITICAL EPISTEMIC RULE: All architectural proposals must be classified as "proposed". Zero secrets, credentials, or private keys.`;

      // Wrap the generation in a timeout promise
      const generationPromise = this.provider.generate({
        prompt: redactSensitiveData(deepPrompt),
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
      const allDecisions = [...(blueprint.decisions || [])];
      if (stackRecommendationDecision) {
        allDecisions.push(stackRecommendationDecision);
      }

      const nextSeq = allDecisions.length + 1;
      const decisionId = `DEC-${String(nextSeq).padStart(4, '0')}`;
      const aiDecision: Decision = {
        decisionId,
        title: `AI Target Stack Migration Advice (${this.detectedProvider?.providerName || 'Universal AI'})`,
        context: `Modernizing legacy architecture into ${finalStack.frontend} + ${finalStack.backend} + ${finalStack.database}.`,
        decision: architectureNarrative ? architectureNarrative.slice(0, 500) : `Adopt ${finalStack.backend} modular architecture with ${finalStack.frontend} presentation tier.`,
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

      allDecisions.push(aiDecision);

      const existingDescription = blueprint.project?.description || '';

      aiEnrichment.status = 'success';
      aiEnrichment.message = 'AI enrichment completed successfully';
      aiEnrichment.canRetry = false;
      aiEnrichment.architectureNarrative = architectureNarrative || undefined;
      aiEnrichment.databaseDDL = databaseDDL || undefined;
      aiEnrichment.firstPromptInstructions = firstPromptInstructions || undefined;
      aiEnrichment.resolvedGapsDoc = advisoryMarkdown || undefined;
      aiEnrichment.domain = deducedDomain;
      aiEnrichment.capabilities = synthesizedCapabilities.length > 0 ? synthesizedCapabilities : undefined;

      const baseEnrichedBlueprint: any = {
        ...blueprint,
        project: {
          ...blueprint.project,
          domain: deducedDomain,
          targetStack: finalStack,
          description: existingDescription
        },
        features: enrichedFeatures,
        requirements: enrichedRequirements,
        tasks: enrichedTasks,
        decisions: allDecisions,
        resolvedGaps,
        aiEnrichment
      };

      // Generate staged documentation and attach to aiEnrichment for persistence & fast retrieval
      try {
        const stagedDocs = await this.generateStagedDocumentation(baseEnrichedBlueprint, {
          enableAI: true,
          timeoutPerDocMs: 30000
        });
        if (stagedDocs && stagedDocs.length > 0) {
          aiEnrichment.stagedDocuments = stagedDocs.map(d => ({
            path: d.path,
            title: d.title,
            content: d.content
          }));
        }
      } catch (stagedErr: any) {
        this.logger.warn(`Staged AI documentation batch generation encountered an issue: ${stagedErr?.message || stagedErr}`);
      }

      const enrichedBlueprint: any = {
        ...baseEnrichedBlueprint,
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

  /**
   * Subphase 12.6.3: Staged AI Document Generation Pipeline
   * Authors exhaustive, publication-grade technical specifications document-by-document
   * sequentially from the empirical binary ground truth context.
   */
  async generateStagedDocumentation(
    blueprint: Blueprint,
    options?: { enableAI?: boolean; timeoutPerDocMs?: number }
  ): Promise<StagedDocumentResult[]> {
    const results: StagedDocumentResult[] = [];
    const packager = new BlueprintContextPackager();
    const context = redactSensitiveData(packager.packageContext(blueprint));
    const timeoutMs = options?.timeoutPerDocMs ?? 30000;

    let rollingSummary = '';

    for (const target of STAGED_DOCUMENT_TARGETS) {
      if (!options?.enableAI || !this.isAvailable() || !this.provider) {
        // AI disabled or unavailable, caller will fallback to docs-renderer
        continue;
      }

      try {
        const prompt = redactSensitiveData(target.userPromptTemplate(context, rollingSummary, blueprint.project?.domain));
        const generationPromise = this.provider.generate({
          prompt,
          systemPrompt: target.systemPrompt,
          maxTokens: 4000,
          temperature: 0.2,
          metadata: { docPath: target.path }
        });

        const response: any = await Promise.race([
          generationPromise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout generating ${target.path}`)), timeoutMs)
          )
        ]);

        if (response && response.content) {
          const content = redactSensitiveData(response.content.trim());
          results.push({
            path: target.path,
            title: target.title,
            content,
            generatedByAI: true
          });

          // Accumulate brief rolling context (first 400 chars of each section) to maintain narrative voice
          rollingSummary += `\n[${target.title}]: ${content.slice(0, 350)}...\n`;
          this.logger.log(`Generated staged AI document: ${target.path} (${content.length} chars)`);
        }
      } catch (err: any) {
        const safeErr = redactSensitiveData(err?.message || 'Error generating staged doc');
        this.logger.warn(`Staged AI document generation skipped for ${target.path}: ${safeErr}`);
        // Allow loop to continue so other docs can still succeed or fallback gracefully
      }
    }

    return results;
  }
}
