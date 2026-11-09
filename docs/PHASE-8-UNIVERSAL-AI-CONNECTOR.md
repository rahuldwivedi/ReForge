# Phase 8 Specification: Universal AI Provider & Intelligent Key Detector Engine

**Goal:** Implement a zero-configuration, plug-and-play **Universal AI Connector** that takes a single generic `AI_API_KEY` from environment or project settings, automatically detects the underlying AI provider (NVIDIA NIM, OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, or Local Ollama/vLLM), configures the correct endpoints and models, and powers intelligent blueprint generation and architecture modernization.

---

## 1. Executive Summary & Problem Statement

ReForge transforms complex reverse-engineered evidence (ASTs, IPC channels, Android manifests, JPA entities, PE symbols) into modernization blueprints. 
While deterministic rule-based generation is implemented (`@reforge/blueprint`), enterprise users require high-performance LLM reasoning to:
- Synthesize complex business logic from raw decompiled symbols.
- Translate legacy architecture (e.g. Android Java Activities & Intents) into modern target stacks (e.g. Ruby on Rails + PostgreSQL).
- Generate production-grade starter code, migration scripts, and architecture narratives.

Users frequently rotate between different AI providers (NVIDIA NIM, Anthropic, OpenAI, Gemini, Groq, or self-hosted models). Forcing users to configure provider names, base URLs, and custom header schemas creates friction and configuration errors.

**Phase 8 delivers an Intelligent Key Detector & Universal AI Connector**:
1. Ingests a single generic `AI_API_KEY`.
2. Inspects key prefixes, length, entropy, and headers to auto-identify the target provider.
3. Automatically sets the base URL, authentication headers, default top-tier models, and request format.
4. Integrates with the blueprint generation pipeline under explicit user consent (`externalLlmEnabled`).

---

## 2. Provider Key Detection & Protocol Matrix

| Provider | Key Pattern / Signature | Default Base URL | Protocol | Recommended Default Models |
|---|---|---|---|---|
| **NVIDIA NIM** | Prefix `nvapi-` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible Chat Completions | `meta/llama-3.3-70b-instruct`<br>`mistralai/mixtral-8x22b-instruct`<br>`deepseek-ai/deepseek-r1` |
| **OpenAI** | Prefix `sk-proj-`, `sk-admin-`, or `sk-` (~51 chars) | `https://api.openai.com/v1` | OpenAI Chat Completions | `gpt-4o`<br>`gpt-4o-mini` |
| **Anthropic** | Prefix `sk-ant-api03-`, `sk-ant-` | `https://api.anthropic.com/v1` | Anthropic Messages API (`/v1/messages`) | `claude-3-5-sonnet-20241022`<br>`claude-3-5-haiku-20241022` |
| **Google Gemini** | Prefix `AIzaSy` (~39 chars) | `https://generativelanguage.googleapis.com/v1beta` | Google Generative Language API | `gemini-1.5-pro`<br>`gemini-2.0-flash` |
| **Groq** | Prefix `gsk_` | `https://api.groq.com/openai/v1` | OpenAI-compatible Chat Completions | `llama-3.3-70b-versatile`<br>`mixtral-8x7b-32768` |
| **OpenRouter** | Prefix `sk-or-v1-` | `https://openrouter.ai/api/v1` | OpenAI-compatible Chat Completions | `anthropic/claude-3.5-sonnet`<br>`meta-llama/llama-3.3-70b-instruct` |
| **DeepSeek** | Prefix `sk-` (with DeepSeek domain / config) | `https://api.deepseek.com/v1` | OpenAI-compatible Chat Completions | `deepseek-chat`<br>`deepseek-reasoner` |
| **Local Ollama / vLLM** | Value `ollama`, `local`, or `http(s)://` URL | `http://localhost:11434/v1` | OpenAI-compatible / Local REST | `llama3.2`<br>`mistral`<br>`qwen2.5-coder` |

---

## 3. Subphase Breakdown

### Subphase 8.1: API Key Signature Recognition & Provider Detector
- Create `packages/ai-provider/src/detector.ts`.
- Implement `detectProviderFromKey(apiKey: string): DetectedProviderInfo`.
- Return metadata: `providerId`, `providerName`, `baseUrl`, `defaultModel`, `supportedModels`, `protocol` (`openai-compatible`, `anthropic`, `gemini`, `ollama`), and `requiresCustomHeaders`.
- Implement regex and prefix sniffers with fallback probe capability.
- Unit tests covering all key variants, invalid strings, whitespace handling, and ambiguous prefixes.

### Subphase 8.2: Universal OpenAI-Compatible HTTP Client
- Create `packages/ai-provider/src/openai-compatible-provider.ts`.
- Support standard `/chat/completions` payload format with streaming and non-streaming responses.
- Implement specialized presets for **NVIDIA NIM** (`https://integrate.api.nvidia.com/v1`), OpenAI, Groq, OpenRouter, and Ollama.
- Implement exponential backoff, retry handling (HTTP 429, 502, 503, 504), timeout limits, and token usage tracking.
- Adhere to the `AIProvider` interface in `packages/ai-provider/src/types.ts`.

### Subphase 8.3: Native Protocol Adapters (Anthropic & Gemini)
- Implement `AnthropicAIProvider` (`packages/ai-provider/src/anthropic-provider.ts`) using Anthropic's `/v1/messages` format (`x-api-key`, `anthropic-version: 2023-06-01`).
- Implement `GeminiAIProvider` (`packages/ai-provider/src/gemini-provider.ts`) using Google's `:generateContent` endpoint with `x-goog-api-key`.
- Register all providers dynamically in `ProviderRegistry` (`packages/ai-provider/src/registry.ts`).

### Subphase 8.4: Server AI Connector Service & Blueprint Enrichment Pipeline
- Update `server/src/blueprint/` and `server/src/capabilities/`:
  - Create `server/src/ai/ai.service.ts` connecting `AI_API_KEY` from `.env` or project settings.
  - Implement live connection probe (`probeConnection()`) returning provider health, active model, and latency.
  - Integrate AI generation into `BlueprintService.generateBlueprint()`:
    - Enrich architecture summary with LLM synthesis.
    - Generate target stack migration mappings (e.g. converting legacy components into target stack controllers/models).
    - Maintain strict epistemic separation: tag AI-synthesized suggestions as `proposed`, keeping `observed` reverse-engineering facts untouched.
  - Enforce legal and policy consent: verify `externalLlmConsent` before transmitting data outside the host.

### Subphase 8.5: Frontend AI Status, Model Selector & Live Diagnostics
- Update `client/src/components/CapabilityBadge.tsx` and Blueprint Generation Modal:
  - Display current AI provider status (e.g. `⚡ AI: NVIDIA NIM (meta/llama-3.3-70b-instruct) Ready`).
  - Allow selecting target model or testing API key connectivity live.
  - Provide a toggle for deterministic offline generation vs. AI-enriched generation with clear privacy indicators.

### Subphase 8.6: Comprehensive Test Suite & Live Probe E2E
- Create `packages/ai-provider/src/__tests__/detector.spec.ts` (unit tests for key pattern matching).
- Create `packages/ai-provider/src/__tests__/universal-provider.spec.ts` (mocked HTTP completions, retries, and errors).
- Create `server/test/ai-enrichment.e2e-spec.ts` (end-to-end test verifying key detection, provider registration, blueprint enrichment, and opt-out policy).

### Subphase 8.10: Dynamic Model Discovery & Resilient Auto-Selection Engine
- **Goal:** Protect against provider-side model retirement (HTTP 410 Gone) and catalog churn across NVIDIA NIM and OpenAI-compatible providers by automatically discovering, validating, and selecting working active models.
- **Dynamic Model Catalog Discovery:**
  - Query provider catalog endpoint (`GET /v1/models`) during initialization or on detection of HTTP 410/404 retirement.
  - Automatically filter and score available models by suitability for software architecture and code generation (e.g. prioritizing active Nemotron, Mistral, and Llama series).
- **Candidate Fallback Cascade:**
  - Maintain an ordered array of candidate models per provider (e.g. for NVIDIA NIM: `['nvidia/nemotron-3.5-bolt-e4b', 'nvidia/nemotron-3.5-lightning-30b-a3b', 'mistralai/mistral-large-4-1t-a52b']`).
  - If the configured default model fails the health probe or returns HTTP 410 Gone, sequentially probe the next candidate before falling back to the Deterministic Engine.
- **Provider-Specific Model Overrides:**
  - Support granular environment variables (`NVIDIA_AI_MODEL`, `GROQ_AI_MODEL`, `OPENAI_AI_MODEL`, `GEMINI_AI_MODEL`) with fallback to global `AI_MODEL`.
- **Operator Observability:**
  - Log active model selection and deprecation warnings with redacted, privacy-safe diagnostics.

### Subphase 8.11: Multi-Stage Capability Induction & Dual-Perspective Blueprint Synthesis (Human & Agent)
- **Goal:** Eliminate mechanical 1:1 finding transposition (e.g., turning Android OS permissions, Win32 mutexes, or compilation DEX chunks into user-facing features). Implement a 4-stage semantic synthesis pipeline that produces human-friendly product documentation (PRDs, user stories, Mermaid workflows) and agent-executable software contracts (TypeScript DTOs, file boundaries, Gherkin acceptance criteria) across all 7 supported formats.
- **Stage 1 — Deterministic Pre-LLM Noise Filter & Triage (`packages/blueprint/src/triage.ts`):**
  - Implement `triageFindings(findings, artifactFormat)` to categorize findings into `businessSignals`, `platformPrimitives`, and `excludedBoilerplate`.
  - Strip framework plumbing, compiler artifacts, and advertising SDKs (e.g., `com.braze.*`, `com.adjust.*`, `com.google.android.gms.*`, `classes.dex`, `pe section:`, `__webpack_require__`).
- **Stage 2 — Domain & Capability Induction (LLM):**
  - Deduce high-level application domain (e.g., Food & Beverage QSR, 2D Retro Game, IDE Developer Tool, FinTech Ledger).
  - Cluster low-level reverse-engineered signals into 3–6 cohesive "Product Capabilities / Epics" (`CAP-0001`, `CAP-0002`).
- **Stage 3 — Feature & Architecture Synthesis (Evidence Grounding):**
  - Elevate technical signals into real user capabilities (e.g., Pizza Configurator, Real-time Delivery Tracker, Sprite Animation Engine).
  - Ground each synthesized capability back to low-level evidence IDs (`EV-xxxx`) to preserve strict epistemic traceability.
- **Stage 4 — Dual-Perspective Document Generation:**
  - **Human Deliverables:** High-level PRD narrative, user journeys, executive summaries, and Mermaid sequence/state diagrams.
  - **Agent Deliverables:** Machine-readable component boundaries, typed TypeScript models/DTOs, explicit target file paths, and verifiable Gherkin acceptance criteria.
- **Offline Deterministic Fallback:**
  - When AI is disabled or unavailable, cluster remaining business signals into cohesive functional categories with meaningful names rather than dumping raw compiler tokens.

---

## 4. Security & Epistemic Boundaries

1. **Zero Secret Leakage:**
   - `AI_API_KEY` is never exposed in client API responses, never logged in server logs (sanitized via `redactSensitive()`), and never written to blueprint artifacts.
2. **Epistemic Invariant:**
   - Raw reverse-engineering facts (AST nodes, permissions, symbols) remain strictly `observed`.
   - LLM-generated code, architecture designs, and modernization suggestions are strictly tagged `proposed`.
3. **Offline First:**
   - If no `AI_API_KEY` is provided, the entire platform continues to function 100% offline using deterministic rule-based blueprint generation.
