/**
 * Subphase 12.6.2: Staged Document Prompts & Templates
 * Defines targeted prompts for generating exhaustive, human-grade technical documents
 * sequentially from empirical reverse-engineering context.
 */

export interface StagedDocumentTarget {
  path: string;
  title: string;
  systemPrompt: string;
  userPromptTemplate: (context: string, rollingSummary?: string, domain?: string) => string;
}

function getDomainSlaGuidance(domain?: string): string {
  if (domain === 'audio_dsp' || domain === 'desktop_audio' || domain?.includes('audio')) {
    return `(Detail concrete latency budgets e.g. < 20ms audio buffer processing, WASAPI / CoreAudio integration, memory thresholds < 150MB, CPU/GPU inference concurrency, and hardware fallback behavior).`;
  }
  if (domain === 'messaging' || domain === 'communication') {
    return `(Detail message delivery latency < 50ms, WebSocket/RTC connection stability, throughput thresholds >= 5,000 msg/sec, offline store-and-forward, and battery/memory constraints).`;
  }
  if (domain === 'web_saas' || domain === 'web_application') {
    return `(Detail API response p95 < 120ms, database query budgets < 25ms, concurrent user capacity, horizontal autoscaling thresholds, and fault-tolerant rate limiting).`;
  }
  if (domain === 'cli_tool' || domain === 'system_utility') {
    return `(Detail command execution latency < 200ms, peak RSS memory < 50MB, zero external runtime dependencies, fast startup, and cross-platform POSIX/Windows filesystem compatibility).`;
  }
  return `(Detail concrete latency budgets, throughput thresholds, memory limits < 200MB, CPU/GPU concurrency, failure recovery budgets, and hardware fallback behavior).`;
}

function getArchitectureSubsystemGuidance(domain?: string): string {
  if (domain === 'audio_dsp' || domain === 'desktop_audio' || domain?.includes('audio')) {
    return `## 4. Hardware Audio & Machine Learning Subsystems
(Detail the audio frame streaming ring buffers, sample rate conversions, ONNX model session initialization, CUDA/DirectML/CPU acceleration fallback, and virtual audio driver routing).`;
  }
  if (domain === 'web_saas' || domain === 'web_application') {
    return `## 4. Scalable Data Ingestion & Background Job Subsystems
(Detail asynchronous queue workers, database transaction isolation, caching hierarchies, and resilient external API integrations).`;
  }
  return `## 4. Core Execution Engine & Subsystem Specifications
(Detail execution pipelines, memory and resource management, worker concurrency, and hardware or OS-level integrations).`;
}

export const STAGED_DOCUMENT_TARGETS: StagedDocumentTarget[] = [
  {
    path: '02-REQUIREMENTS/PRD.md',
    title: 'Product Requirements Document',
    systemPrompt: `You are a principal product manager authoring a comprehensive, production-grade Product Requirements Document (PRD).
Write exhaustive, highly specific technical documentation in natural professional English.
Do NOT output generic one-liners or placeholders like "TBD".
Base all features, personas, non-functional requirements, and domain SLAs strictly on the provided reverse-engineered ground truth.`,
    userPromptTemplate: (context: string, _rollingSummary?: string, domain?: string) => `Generate a complete, exhaustive, publication-grade Product Requirements Document (PRD) in Markdown.

${context}

REQUIRED SECTIONS:
# Product Requirements Document (PRD)

## 1. Executive Summary & Product Vision
(Provide 3 detailed paragraphs explaining what this application is, the user workflow, core processing mechanics, and modern architecture goals).

## 2. Target User Personas & Use Case Scenarios
(Provide at least 3 distinct personas with archetype, technical environment, primary goals, pain points, and concrete day-to-day user journeys).

## 3. Core Functional Capabilities
(Detail every observed capability grounded in the empirical findings: IPC/API communication, data processing workflows, device or environmental configuration, preset profiles, and background execution).

## 4. Latency, Throughput & Hardware Performance SLAs
${getDomainSlaGuidance(domain)}

## 5. Security, Privacy & Local Device Boundaries
(Specify zero telemetry leakage, sandboxed local IPC/API permissions, secure data handling, and process isolation).`
  },
  {
    path: '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md',
    title: 'System Architecture Specification',
    systemPrompt: `You are a staff systems architect authoring an exhaustive System Architecture Specification.
Provide deep technical prose, concrete component interfaces, threading models, failure modes, and valid Mermaid sequence diagrams.
Do NOT use generic boilerplate. Ground everything in the observed multi-process architecture and component bindings.`,
    userPromptTemplate: (context: string, rollingSummary?: string, domain?: string) => `Generate an exhaustive, publication-grade System Architecture Specification in Markdown.

${context}
${rollingSummary ? `\nPREVIOUS SPECIFICATION CONTEXT:\n${rollingSummary}\n` : ''}

REQUIRED SECTIONS:
# System Architecture Specification

## 1. Architectural Philosophy & Tier Decomposition
(Explain the separation of concerns between presentation, execution engine, data processing, and persistence).

## 2. Multi-Process Interaction & IPC / API Sequence Diagram
(Include a complete Mermaid sequence diagram \`\`\`mermaid sequenceDiagram ... \`\`\` showing client presentation -> boundary interface -> native/worker execution engine -> persistence/external subsystems).

## 3. Detailed Component Specifications
(For each observed component: responsibility, public interface signatures, error handling, thread safety, and lifecycle management).

${getArchitectureSubsystemGuidance(domain)}

## 5. Failure Recovery & Error Budgets
(Detail resource starvation mitigation, worker crash recovery, interface timeout handling, and graceful degradation).`
  },
  {
    path: '04-ARCHITECTURE/API-CONTRACTS.md',
    title: 'API & IPC Contracts Specification',
    systemPrompt: `You are a principal API architect specifying exhaustive interface contracts.
Document every observed IPC channel and API endpoint with fully typed request bodies, responses, error payloads, and JSON examples.
Forbid "TBD" schemas. All types must be written in TypeScript interface syntax.`,
    userPromptTemplate: (context: string, rollingSummary?: string) => `Generate an exhaustive API and IPC Contracts Specification in Markdown.

${context}
${rollingSummary ? `\nPREVIOUS SPECIFICATION CONTEXT:\n${rollingSummary}\n` : ''}

REQUIRED SECTIONS:
# API & IPC Contracts Specification

## 1. IPC & API Communication Protocol & Bridge
(Explain the interface boundary design, asynchronous request/response semantics, event stream listeners, and serialization formats).

## 2. Comprehensive IPC Channel & API Catalog
(For EVERY observed IPC channel or endpoint in the context, provide:
- Channel Name & Method
- TypeScript Request Interface
- TypeScript Response Interface
- Error Codes & Failure Schemas
- Concrete JSON Example Payloads)

## 3. Local Hardware & Device / Resource Control Interfaces
(Specify device or resource enumeration contracts, configuration negotiation, and operational preset models).`
  },
  {
    path: '08-TESTING/TEST-PLAN.md',
    title: 'Test Plan & Quality Engineering Specification',
    systemPrompt: `You are a QA engineering director authoring an exhaustive Test Plan and Benchmarking Strategy.
Provide detailed test matrices, real-time performance benchmarks, automated unit test code examples, and CI/CD test automation plans.`,
    userPromptTemplate: (context: string, rollingSummary?: string, domain?: string) => `Generate an exhaustive, publication-grade Test Plan in Markdown.

${context}
${rollingSummary ? `\nPREVIOUS SPECIFICATION CONTEXT:\n${rollingSummary}\n` : ''}

REQUIRED SECTIONS:
# Quality Engineering & Test Plan

## 1. Testing Strategy & Pyramid
(Unit, integration, boundary/IPC interface, and end-to-end testing strategy).

## 2. Real-Time Latency & Resource Benchmarks
${getDomainSlaGuidance(domain)}

## 3. Automated Test Suite Specifications & Concrete Code
(Provide runnable Vitest/Jest and native test examples verifying request validation, timeout detection, and state machine transitions).

## 4. Mocking Strategy & Headless CI Simulation
(How to test the pipeline in headless CI environments without physical hardware or live external dependencies using synthetic fixtures).`
  },
  {
    path: '00-START-HERE/FIRST-PROMPT.md',
    title: 'Autonomous Coding Agent First Prompt',
    systemPrompt: `You are a lead engineer preparing a comprehensive master instruction prompt for an autonomous coding agent (Claude Code, Cursor, Devin) to implement Phase 1 of this application.
Provide clear step-by-step instructions, directory structure, commands, and non-negotiables.`,
    userPromptTemplate: (context: string, rollingSummary?: string) => `Generate an exhaustive, publication-grade FIRST-PROMPT.md in Markdown.

${context}
${rollingSummary ? `\nPREVIOUS SPECIFICATION CONTEXT:\n${rollingSummary}\n` : ''}

REQUIRED SECTIONS:
# Autonomous Coding Agent — Master Implementation Prompt

## 1. Mission Briefing
(State the application identity, modernized target stack, and core architectural responsibilities).

## 2. Directory Layout & Scaffolding
(Provide the exact project directory layout with every module, service, and component file path).

## 3. Phase 1 Implementation Steps
(Provide step-by-step terminal commands, package installs, and file implementations required to achieve a verified working prototype).

## 4. Verification & Non-Negotiable Engineering Rules
(Specify test commands, linting rules, epistemic rigor, and worker safety boundaries).`
  }
];
