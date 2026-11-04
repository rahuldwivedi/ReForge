import type {
  Blueprint,
  Feature,
  Requirement,
  ScreenSpec,
  UserWorkflow,
  ArchitectureComponent,
  DatabaseEntity,
  APIContract,
  BusinessRule,
  Phase,
  DevelopmentTask,
  TestSpecification,
  Decision,
  Blocker,
  Unknown,
  Gap,
  Finding,
  EvidenceRecord
} from '@reforge/contracts';

export interface RenderedDocument {
  path: string;
  content: string;
}

function escapeMarkdown(text: string): string {
  return text
    .replace(/[\\`*_{}[\]()#+-.!]/g, '\\$&');
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

function renderTable(headers: string[], rows: string[][]): string {
  const lines: string[] = [];
  lines.push('| ' + headers.join(' | ') + ' |');
  lines.push('| ' + headers.map(() => '---').join(' | ') + ' |');
  for (const row of rows) {
    lines.push('| ' + row.join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function renderBlueprintReadme(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# ${blueprint.project.name} — Development Blueprint`);
  lines.push(`**Generated:** ${formatDate(blueprint.generation?.generatedAt || new Date().toISOString())} | **Schema Version:** ${blueprint.schemaVersion} | **Blueprint ID:** ${blueprint.blueprintId}`);
  lines.push('');
  lines.push(`> This blueprint reflects authorized analysis of the submitted source and independent recommendations for a new product. It does not contain the original server-side implementation, promise feature parity, or convey rights to reuse third-party assets.`);
  lines.push('');
  lines.push(`## Description`);
  lines.push(blueprint.project.description || 'No description provided.');
  lines.push('');
  lines.push(`## Target Stack`);
  for (const [key, val] of Object.entries(blueprint.project.targetStack || {})) {
    lines.push(`- **${key}:** ${val}`);
  }
  lines.push('');
  lines.push(`## Source Application`);
  lines.push(`- **Type:** ${blueprint.source.kind}`);
  lines.push(`- **SHA-256:** \`${blueprint.source.sha256}\``);
  lines.push(`- **Analysis Status:** ${blueprint.source.analysisStatus}`);
  lines.push(`- **REA Version:** ${blueprint.source.reaVersion || 'N/A'}`);
  lines.push('');
  lines.push(`## Phased Roadmap`);
  for (const p of blueprint.phases) {
    lines.push(`### ${p.id}: ${p.name}`);
    if (p.description) lines.push(p.description);
    const phaseTasks = blueprint.tasks.filter((t) => t.phaseId === p.id);
    for (const t of phaseTasks) {
      const statusIcon = t.status === 'done' ? '✅' : t.status === 'in_progress' ? '🔄' : t.status === 'blocked' ? '⛔' : '☐';
      lines.push(`- ${statusIcon} **${t.taskId}** ${t.title}`);
    }
  }
  lines.push('');
  lines.push(`## Quick Start`);
  lines.push(`1. Review the [Product Requirements](./02-REQUIREMENTS/PRD.md)`);
  lines.push(`2. Understand the [Architecture](./04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md)`);
  lines.push(`3. Follow the [Implementation Roadmap](./06-ROADMAP/PHASES.md)`);
  lines.push(`4. Use the [Agent Handoff](./00-START-HERE/FIRST-PROMPT.md) to begin development`);
  return lines.join('\n');
}

export function renderHowToUse(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# How to Use This Blueprint`);
  lines.push('');
  lines.push(`This document explains how to use the generated development blueprint for **${blueprint.project.name}**.`);
  lines.push('');
  lines.push(`## Blueprint Structure`);
  lines.push(`The blueprint is organized into the following directories:`);
  lines.push('');
  lines.push(`| Directory | Purpose |`);
  lines.push(`|-----------|---------|`);
  lines.push(`| \`00-START-HERE/\` | Entry points, first prompts, and usage instructions |`);
  lines.push(`| \`01-ANALYSIS/\` | Investigation findings, evidence register, and unknowns |`);
  lines.push(`| \`02-REQUIREMENTS/\` | Product requirements, functional/non-functional specs |`);
  lines.push(`| \`03-UI-UX/\` | Screen specifications, navigation, design system |`);
  lines.push(`| \`04-ARCHITECTURE/\` | System architecture, modules, security design |`);
  lines.push(`| \`05-DATA-AND-API/\` | Database schema, API contracts, integrations |`);
  lines.push(`| \`06-ROADMAP/\` | Implementation phases, tasks, dependencies |`);
  lines.push(`| \`07-PROGRESS/\` | Progress tracker, decisions, blockers |`);
  lines.push(`| \`08-TESTING/\` | Acceptance criteria, test plan |`);
  lines.push(`| \`09-AGENT-HANDOFF/\` | Coding agent instructions and prompts |`);
  lines.push('');
  lines.push(`## Getting Started`);
  lines.push(`1. **Read \`FIRST-PROMPT.md\`** — This is the first prompt to give your AI coding agent.`);
  lines.push(`2. **Review \`AGENTS.md\`** — General instructions for all coding agents.`);
  lines.push(`3. **Check \`CLAUDE.md\`** — Specific instructions for Claude Code.`);
  lines.push(`4. **Start with Phase 1** — Begin implementation following the roadmap.`);
  lines.push('');
  lines.push(`## Working with the Blueprint`);
  lines.push(`- All requirement IDs (\`REQ-XXXX\`), task IDs (\`T-XXXX\`), and finding IDs (\`F-XXXX\`) are stable across regenerations.`);
  lines.push(`- Evidence references (\`EV-XXXX\`) link back to the original investigation.`);
  lines.push(`- Epistemic status (\`observed\`, \`inferred\`, \`proposed\`, \`unknown\`) indicates confidence level.`);
  lines.push(`- Check \`quality-report.json\` for validation status before starting.`);
  lines.push('');
  lines.push(`## Regenerating the Blueprint`);
  lines.push(`If the source application changes or new findings are accepted, regenerate the blueprint:`);
  lines.push(`1. Review new findings in the ReForge dashboard.`);
  lines.push(`2. Accept or reject findings as appropriate.`);
  lines.push(`3. Trigger blueprint regeneration.`);
  lines.push(`4. Compare the new version with the previous one using the version history.`);
  return lines.join('\n');
}

export function renderFirstPrompt(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# First Prompt for AI Coding Agent`);
  lines.push('');
  lines.push(`Copy the text below and paste into your coding agent (Claude Code, Codex, Cursor, etc.) at the root directory containing this REForge blueprint.`);
  lines.push('');
  lines.push(`---`);
  lines.push('');
  lines.push(`You are the lead engineer building **${blueprint.project.name}**, a ${blueprint.project.targetStack.frontend || 'React'} + ${blueprint.project.targetStack.backend || 'Node.js'} application with ${blueprint.project.targetStack.database || 'MongoDB'} persistence. **This is NOT an automated app cloning/coding product.**`);
  lines.push('');
  lines.push(`Before coding:`);
  lines.push(`1. Read \`00-START-HERE/README.md\`, \`00-START-HERE/AGENTS.md\`, \`01-ANALYSIS/APP-ANALYSIS.md\`, \`02-REQUIREMENTS/PRD.md\`, \`03-UI-UX/DESIGN-SYSTEM.md\`, \`04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md\`, \`06-ROADMAP/PHASES.md\`, \`07-PROGRESS/PROGRESS_TRACKER.md\`, \`08-TESTING/TEST-STRATEGY.md\`, and \`09-AGENT-HANDOFF/IMPLEMENTATION-RULES.md\`.`);
  lines.push(`2. Review all other docs relevant to Phase 1; identify contradictions and missing assumptions.`);
  lines.push(`3. Check the installed runtime and available tools. Verify commands from the actual pinned versions. Never invent CLI flags or tool names.`);
  lines.push(`4. Present a short **Phase 1 execution plan** with exact tasks, proposed file structure, tests, dependencies and risks. Mark what can be tested locally.`);
  lines.push(`5. Do **not** implement application features or install dependencies before I approve the plan.`);
  lines.push('');
  lines.push(`After approval, execute only the first small verified task. Use TypeScript, ${blueprint.project.targetStack.frontend || 'React'} (\`client/\`), ${blueprint.project.targetStack.backend || 'NestJS'} (\`server/\`), ${blueprint.project.targetStack.database || 'MongoDB'} + Mongoose as specified unless you document a justified ADR. Preserve secure-by-default boundaries. Record completed tests and update \`07-PROGRESS/PROGRESS_TRACKER.md\` after every task.`);
  lines.push('');
  lines.push(`When finished, report: task ID, files changed, what works, exact validation commands/results, blockers, and next task. Do not claim the whole MVP is complete.`);
  lines.push('');
  lines.push(`---`);
  lines.push('');
  lines.push(`## Project Context`);
  lines.push(`- **Project:** ${blueprint.project.name}`);
  lines.push(`- **Description:** ${blueprint.project.description || 'No description'}`);
  lines.push(`- **Target Stack:** ${Object.entries(blueprint.project.targetStack).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
  lines.push(`- **Source:** ${blueprint.source.kind} (SHA-256: \`${blueprint.source.sha256.slice(0, 16)}...\`)`);
  lines.push(`- **Blueprint Version:** ${blueprint.blueprintId} (${blueprint.schemaVersion})`);
  lines.push(`- **Generated:** ${formatDate(blueprint.generation?.generatedAt || new Date().toISOString())}`);
  lines.push('');
  lines.push(`## Phase 1 Tasks`);
  const phase1Tasks = blueprint.tasks.filter(t => t.phaseId === 'P1');
  for (const task of phase1Tasks) {
    lines.push(`- [ ] **${task.taskId}** ${task.title}`);
    if (task.description) lines.push(`  - ${task.description}`);
    lines.push(`  - Acceptance: ${task.acceptanceCriteria.join('; ')}`);
  }
  return lines.join('\n');
}

export function renderAppAnalysis(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Application Analysis Summary`);
  lines.push('');
  lines.push(`## Source Application`);
  lines.push(`- **Type:** ${blueprint.source.kind}`);
  lines.push(`- **SHA-256:** \`${blueprint.source.sha256}\``);
  lines.push(`- **Analysis Status:** ${blueprint.source.analysisStatus}`);
  lines.push(`- **REA Version:** ${blueprint.source.reaVersion || 'N/A'}`);
  lines.push(`- **Analysis Date:** ${formatDate(blueprint.generation?.generatedAt || new Date().toISOString())}`);
  lines.push('');
  lines.push(`## Findings Summary`);
  const counts = {
    total: blueprint.findings.length,
    observed: blueprint.findings.filter(f => f.epistemicStatus === 'observed').length,
    inferred: blueprint.findings.filter(f => f.epistemicStatus === 'inferred').length,
    proposed: blueprint.findings.filter(f => f.epistemicStatus === 'proposed').length,
    unknown: blueprint.findings.filter(f => f.epistemicStatus === 'unknown').length
  };
  lines.push(`| Status | Count |`);
  lines.push(`|--------|-------|`);
  lines.push(`| Observed | ${counts.observed} |`);
  lines.push(`| Inferred | ${counts.inferred} |`);
  lines.push(`| Proposed | ${counts.proposed} |`);
  lines.push(`| Unknown | ${counts.unknown} |`);
  lines.push(`| **Total** | **${counts.total}** |`);
  lines.push('');
  lines.push(`## Findings by Category`);
  const categories = [...new Set(blueprint.findings.map(f => f.category))];
  for (const cat of categories) {
    const catFindings = blueprint.findings.filter(f => f.category === cat);
    lines.push(`### ${cat.charAt(0).toUpperCase() + cat.slice(1)} (${catFindings.length})`);
    for (const f of catFindings) {
      lines.push(`- **${f.findingId}** [${f.epistemicStatus}] ${f.title}`);
      lines.push(`  - ${f.statement}`);
      if (f.evidenceIds.length > 0) {
        lines.push(`  - Evidence: ${f.evidenceIds.map(e => `\`${e}\``).join(', ')}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderFeatureInventory(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Feature Inventory`);
  lines.push('');
  lines.push(`Total features: ${blueprint.features.length}`);
  lines.push('');
  for (const feature of blueprint.features) {
    lines.push(`## ${feature.featureId}: ${feature.title}`);
    lines.push(`- **Category:** ${feature.category}`);
    lines.push(`- **Priority:** ${feature.priority}`);
    lines.push(`- **Epistemic Status:** ${feature.epistemicStatus}`);
    lines.push(`- **Description:** ${feature.description}`);
    lines.push(`- **Source Findings:** ${feature.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    lines.push(`- **Related Requirements:** ${feature.relatedRequirementIds.map(r => `\`${r}\``).join(', ') || 'None'}`);
    if (feature.acceptanceCriteria.length > 0) {
      lines.push(`- **Acceptance Criteria:**`);
      for (const ac of feature.acceptanceCriteria) {
        lines.push(`  - ${ac}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderScreenInventory(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Screen Inventory`);
  lines.push('');
  lines.push(`Total screens: ${blueprint.screenSpecs.length}`);
  lines.push('');
  for (const screen of blueprint.screenSpecs) {
    lines.push(`## ${screen.screenId}: ${screen.name}`);
    lines.push(`- **Route:** ${screen.route || 'Not defined'}`);
    lines.push(`- **Component:** ${screen.componentName || 'Not defined'}`);
    lines.push(`- **Epistemic Status:** ${screen.epistemicStatus}`);
    lines.push(`- **Description:** ${screen.description}`);
    lines.push(`- **Source Findings:** ${screen.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    if (screen.uiElements.length > 0) {
      lines.push(`- **UI Elements:**`);
      for (const el of screen.uiElements) {
        lines.push(`  - \`${el.elementId}\` (${el.type}): ${el.label || 'No label'} ${el.validation.length ? ` [${el.validation.join(', ')}]` : ''}`);
      }
    }
    if (screen.navigation.length > 0) {
      lines.push(`- **Navigation:**`);
      for (const nav of screen.navigation) {
        lines.push(`  - ${nav.from} → ${nav.to} (${nav.trigger})`);
      }
    }
    if (screen.states.length > 0) {
      lines.push(`- **States:**`);
      for (const state of screen.states) {
        lines.push(`  - ${state.stateId}: ${state.name} — ${state.description}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderUserFlows(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# User Workflows`);
  lines.push('');
  lines.push(`Total workflows: ${blueprint.userWorkflows.length}`);
  lines.push('');
  for (const wf of blueprint.userWorkflows) {
    lines.push(`## ${wf.workflowId}: ${wf.name}`);
    lines.push(`- **Actor:** ${wf.actor}`);
    lines.push(`- **Epistemic Status:** ${wf.epistemicStatus}`);
    lines.push(`- **Description:** ${wf.description}`);
    lines.push(`- **Source Findings:** ${wf.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    if (wf.preconditions.length > 0) {
      lines.push(`- **Preconditions:**`);
      for (const pc of wf.preconditions) lines.push(`  - ${pc}`);
    }
    lines.push(`- **Steps:**`);
    for (const step of wf.steps) {
      lines.push(`  ${step.stepId}: ${step.description}${step.screenId ? ` [Screen: ${step.screenId}]` : ''}${step.apiCall ? ` [API: ${step.apiCall}]` : ''}`);
      lines.push(`    → Expected: ${step.expectedOutcome}`);
    }
    if (wf.postconditions.length > 0) {
      lines.push(`- **Postconditions:**`);
      for (const pc of wf.postconditions) lines.push(`  - ${pc}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderEvidenceRegister(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Evidence Register`);
  lines.push('');
  lines.push(`Total evidence records: ${blueprint.evidence.length}`);
  lines.push('');
  for (const ev of blueprint.evidence) {
    lines.push(`## ${ev.evidenceId}`);
    lines.push(`- **Source Artifact:** \`${ev.sourceArtifactId}\``);
    lines.push(`- **Type:** ${ev.observationType}`);
    lines.push(`- **Tool:** ${ev.tool} v${ev.toolVersion}`);
    lines.push(`- **File:** \`${ev.sourceLocator.filePath}\``);
    if (ev.sourceLocator.symbol) lines.push(`- **Symbol:** \`${ev.sourceLocator.symbol}\``);
    if (ev.sourceLocator.startOffset !== undefined) lines.push(`- **Start Offset:** ${ev.sourceLocator.startOffset}`);
    if (ev.sourceLocator.endOffset !== undefined) lines.push(`- **End Offset:** ${ev.sourceLocator.endOffset}`);
    lines.push(`- **Digest:** \`${ev.digest}\``);
    if (ev.limitations.length > 0) {
      lines.push(`- **Limitations:**`);
      for (const lim of ev.limitations) lines.push(`  - ${lim}`);
    }
    lines.push(`- **Data Snippet:**`);
    lines.push('\`\`\`');
    lines.push(ev.dataSnippet.slice(0, 500));
    lines.push('\`\`\`');
    lines.push('');
  }
  return lines.join('\n');
}

export function renderUnknownsAndAssumptions(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Unknowns and Assumptions`);
  lines.push('');
  lines.push(`## Unknowns (${blueprint.unknowns.length})`);
  for (const unk of blueprint.unknowns) {
    lines.push(`### ${unk.unknownId}: ${unk.topic}`);
    lines.push(`- **Question:** ${unk.question}`);
    lines.push(`- **Impact:** ${unk.impact}`);
    if (unk.suggestedInvestigation) lines.push(`- **Suggested Investigation:** ${unk.suggestedInvestigation}`);
    lines.push(`- **Related Findings:** ${unk.relatedFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    lines.push(`- **Related Requirements:** ${unk.relatedRequirementIds.map(r => `\`${r}\``).join(', ') || 'None'}`);
    lines.push('');
  }
  lines.push(`## Gaps (${blueprint.gaps.length})`);
  for (const gap of blueprint.gaps) {
    lines.push(`### ${gap.id}: ${gap.severity.toUpperCase()}`);
    lines.push(`- ${gap.description}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderPRD(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Product Requirements Document (PRD)`);
  lines.push('');
  lines.push(`## Product Overview`);
  lines.push(`**${blueprint.project.name}** — ${blueprint.project.description || 'No description provided.'}`);
  lines.push('');
  lines.push(`## Target Users`);
  lines.push(`- Primary: End users of the modernized application`);
  lines.push(`- Secondary: System administrators and support staff`);
  lines.push('');
  lines.push(`## User Roles`);
  lines.push(`| Role | Description | Permissions |`);
  lines.push(`|------|-------------|-------------|`);
  lines.push(`| User | Standard application user | Read/write own data |`);
  lines.push(`| Admin | System administrator | Full access, user management |`);
  lines.push(`| Guest | Unauthenticated visitor | Limited read access |`);
  lines.push('');
  lines.push(`## User Journeys`);
  for (const wf of blueprint.userWorkflows) {
    lines.push(`### ${wf.workflowId}: ${wf.name}`);
    lines.push(`${wf.description}`);
    lines.push('');
  }
  lines.push(`## Feature Specifications`);
  for (const feature of blueprint.features) {
    lines.push(`### ${feature.featureId}: ${feature.title} [${feature.priority}]`);
    lines.push(`${feature.description}`);
    if (feature.acceptanceCriteria.length > 0) {
      lines.push(`**Acceptance Criteria:**`);
      for (const ac of feature.acceptanceCriteria) lines.push(`- ${ac}`);
    }
    lines.push('');
  }
  lines.push(`## Assumptions`);
  for (const unk of blueprint.unknowns.filter(u => u.impact === 'low' || u.impact === 'medium')) {
    lines.push(`- ${unk.topic}: ${unk.question}`);
  }
  lines.push('');
  lines.push(`## Open Questions`);
  for (const unk of blueprint.unknowns.filter(u => u.impact === 'high' || u.impact === 'critical')) {
    lines.push(`- ${unk.topic}: ${unk.question}`);
  }
  return lines.join('\n');
}

export function renderFunctionalRequirements(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Functional Requirements`);
  lines.push('');
  lines.push(`Total requirements: ${blueprint.requirements.length}`);
  lines.push('');
  const byPriority = {
    P0: blueprint.requirements.filter(r => r.priority === 'P0'),
    P1: blueprint.requirements.filter(r => r.priority === 'P1'),
    P2: blueprint.requirements.filter(r => r.priority === 'P2')
  };
  for (const [priority, reqs] of Object.entries(byPriority)) {
    if (reqs.length === 0) continue;
    lines.push(`## ${priority} Requirements (${reqs.length})`);
    for (const req of reqs) {
      lines.push(`### ${req.requirementId}: ${req.title} [${req.epistemicStatus}]`);
      lines.push(`**Statement:** ${req.statement}`);
      lines.push(`**Source Findings:** ${req.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
      lines.push(`**Acceptance Criteria:**`);
      for (const ac of req.acceptanceCriteria) lines.push(`- ${ac}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function renderNonFunctionalRequirements(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Non-Functional Requirements`);
  lines.push('');
  lines.push(`## Performance`);
  lines.push(`- Page load time < 2 seconds`);
  lines.push(`- API response time < 500ms (p95)`);
  lines.push(`- Support 10,000 concurrent users`);
  lines.push('');
  lines.push(`## Security`);
  lines.push(`- All communication over TLS 1.3`);
  lines.push(`- JWT-based authentication with refresh tokens`);
  lines.push(`- Role-based access control (RBAC)`);
  lines.push(`- Input validation and sanitization on all endpoints`);
  lines.push(`- Audit logging for sensitive operations`);
  lines.push('');
  lines.push(`## Reliability`);
  lines.push(`- 99.9% uptime SLA`);
  lines.push(`- Automated failover for database`);
  lines.push(`- Circuit breakers for external dependencies`);
  lines.push('');
  lines.push(`## Scalability`);
  lines.push(`- Horizontal scaling for stateless services`);
  lines.push(`- Database read replicas for query distribution`);
  lines.push(`- CDN for static assets`);
  lines.push('');
  lines.push(`## Accessibility`);
  lines.push(`- WCAG 2.1 AA compliance`);
  lines.push(`- Keyboard navigation support`);
  lines.push(`- Screen reader compatibility`);
  lines.push('');
  lines.push(`## Maintainability`);
  lines.push(`- TypeScript strict mode`);
  lines.push(`- ESLint + Prettier enforced`);
  lines.push(`- Unit test coverage > 80%`);
  lines.push(`- Integration test coverage for critical paths`);
  return lines.join('\n');
}

export function renderRolesAndPermissions(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Roles and Permissions`);
  lines.push('');
  lines.push(`## Role Definitions`);
  lines.push(`| Role | Description |`);
  lines.push(`|------|-------------|`);
  lines.push(`| user | Authenticated application user |`);
  lines.push(`| admin | System administrator with elevated privileges |`);
  lines.push(`| guest | Unauthenticated visitor with limited access |`);
  lines.push('');
  lines.push(`## Permission Matrix`);
  lines.push(`| Resource | guest | user | admin |`);
  lines.push(`|----------|-------|------|-------|`);
  lines.push(`| Read public data | ✅ | ✅ | ✅ |`);
  lines.push(`| Create account | ✅ | ❌ | ✅ |`);
  lines.push(`| Read own data | ❌ | ✅ | ✅ |`);
  lines.push(`| Write own data | ❌ | ✅ | ✅ |`);
  lines.push(`| Read all data | ❌ | ❌ | ✅ |`);
  lines.push(`| Write all data | ❌ | ❌ | ✅ |`);
  lines.push(`| User management | ❌ | ❌ | ✅ |`);
  lines.push(`| System configuration | ❌ | ❌ | ✅ |`);
  return lines.join('\n');
}

export function renderScreenSpecifications(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Screen Specifications`);
  lines.push('');
  for (const screen of blueprint.screenSpecs) {
    lines.push(`## ${screen.screenId}: ${screen.name}`);
    lines.push(`- **Route:** ${screen.route || 'TBD'}`);
    lines.push(`- **Component:** ${screen.componentName || 'TBD'}`);
    lines.push(`- **Epistemic Status:** ${screen.epistemicStatus}`);
    lines.push(`- **Description:** ${screen.description}`);
    lines.push(`- **Source Findings:** ${screen.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    if (screen.uiElements.length > 0) {
      lines.push(`### UI Elements`);
      lines.push(renderTable(['Element ID', 'Type', 'Label', 'Validation'], 
        screen.uiElements.map(el => [el.elementId, el.type, el.label || '-', el.validation.join(', ') || '-'])));
    }
    if (screen.navigation.length > 0) {
      lines.push(`### Navigation`);
      lines.push(renderTable(['From', 'To', 'Trigger'],
        screen.navigation.map(n => [n.from, n.to, n.trigger])));
    }
    if (screen.states.length > 0) {
      lines.push(`### States`);
      lines.push(renderTable(['State ID', 'Name', 'Description'],
        screen.states.map(s => [s.stateId, s.name, s.description])));
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderNavigation(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Navigation Structure`);
  lines.push('');
  lines.push(`## Screen Map`);
  for (const screen of blueprint.screenSpecs) {
    lines.push(`- ${screen.screenId} (${screen.route || 'no route'}): ${screen.name}`);
  }
  lines.push('');
  lines.push(`## Navigation Flows`);
  for (const screen of blueprint.screenSpecs) {
    if (screen.navigation.length > 0) {
      lines.push(`### From ${screen.screenId} (${screen.name})`);
      for (const nav of screen.navigation) {
        lines.push(`- → ${nav.to} via "${nav.trigger}"`);
      }
    }
  }
  return lines.join('\n');
}

export function renderDesignSystem(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Design System Recommendations`);
  lines.push('');
  lines.push(`## Color Palette`);
  lines.push(`| Role | Hex | Usage |`);
  lines.push(`|------|-----|-------|`);
  lines.push(`| Primary | #2563EB | Primary actions, links |`);
  lines.push(`| Secondary | #64748B | Secondary actions |`);
  lines.push(`| Success | #059669 | Success states |`);
  lines.push(`| Warning | #D97706 | Warning states |`);
  lines.push(`| Error | #DC2626 | Error states |`);
  lines.push(`| Background | #FFFFFF / #0F172A | Light / Dark mode |`);
  lines.push(`| Surface | #F8FAFC / #1E293B | Cards, panels |`);
  lines.push(`| Text Primary | #1E293B / #F8FAFC | Main text |`);
  lines.push(`| Text Secondary | #64748B / #94A3B8 | Secondary text |`);
  lines.push('');
  lines.push(`## Typography`);
  lines.push(`| Element | Font | Size | Weight |`);
  lines.push(`|---------|------|------|--------|`);
  lines.push(`| Heading 1 | Inter | 32px | 700 |`);
  lines.push(`| Heading 2 | Inter | 24px | 600 |`);
  lines.push(`| Heading 3 | Inter | 20px | 600 |`);
  lines.push(`| Body Large | Inter | 16px | 400 |`);
  lines.push(`| Body | Inter | 14px | 400 |`);
  lines.push(`| Small | Inter | 12px | 400 |`);
  lines.push(`| Code | JetBrains Mono | 13px | 400 |`);
  lines.push('');
  lines.push(`## Spacing`);
  lines.push(`Base unit: 4px. Scale: 4, 8, 12, 16, 24, 32, 48, 64px.`);
  lines.push('');
  lines.push(`## Components`);
  lines.push(`- Button (Primary, Secondary, Ghost, Destructive)`);
  lines.push(`- Input (Text, Textarea, Select, Checkbox, Radio)`);
  lines.push(`- Card, Modal, Dropdown, Tooltip, Toast`);
  lines.push(`- Table, Pagination, Tabs, Accordion`);
  lines.push(`- Form Layout, Field Group, Validation Messages`);
  return lines.join('\n');
}

export function renderSystemArchitecture(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# System Architecture`);
  lines.push('');
  lines.push(`## Overview`);
  lines.push(`The ${blueprint.project.name} follows a modular architecture with clear separation of concerns.`);
  lines.push('');
  lines.push(`## Components`);
  lines.push(renderTable(['Component ID', 'Name', 'Type', 'Responsibility', 'Technology', 'Status'],
    blueprint.architecture.map(c => [
      c.componentId,
      c.name,
      c.type,
      c.responsibility,
      c.technology || 'TBD',
      c.epistemicStatus
    ])));
  lines.push('');
  lines.push(`## Component Interactions`);
  for (const comp of blueprint.architecture) {
    if (comp.interfaces.length > 0) {
      lines.push(`### ${comp.componentId}: ${comp.name}`);
      for (const iface of comp.interfaces) {
        lines.push(`- **${iface.name}** (${iface.protocol})${iface.contract ? ` → ${iface.contract}` : ''}`);
      }
    }
  }
  lines.push('');
  lines.push(`## Dependencies`);
  for (const comp of blueprint.architecture) {
    if (comp.dependsOn.length > 0) {
      lines.push(`- ${comp.componentId} depends on: ${comp.dependsOn.join(', ')}`);
    }
  }
  return lines.join('\n');
}

export function renderDatabaseSchema(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Database Schema`);
  lines.push('');
  for (const entity of blueprint.databaseDesign) {
    lines.push(`## ${entity.entityId}: ${entity.name} [${entity.epistemicStatus}]`);
    lines.push(`${entity.description}`);
    lines.push('');
    lines.push(`### Attributes`);
    lines.push(renderTable(['Name', 'Type', 'Required', 'Description'],
      entity.attributes.map(a => [a.name, a.type, a.required ? 'Yes' : 'No', a.description || '-'])));
    if (entity.relationships.length > 0) {
      lines.push(`### Relationships`);
      lines.push(renderTable(['Type', 'Target Entity', 'Description'],
        entity.relationships.map(r => [r.type, r.targetEntityId, r.description])));
    }
    if (entity.indexes.length > 0) {
      lines.push(`### Indexes`);
      for (const idx of entity.indexes) lines.push(`- ${idx}`);
    }
    lines.push(`### Source Findings: ${entity.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderAPIContracts(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# API Contracts`);
  lines.push('');
  for (const contract of blueprint.apiContracts) {
    lines.push(`## ${contract.contractId}: ${contract.method} ${contract.path} [${contract.epistemicStatus}]`);
    lines.push(`**Summary:** ${contract.summary}`);
    lines.push(`**Authentication:** ${contract.authentication}`);
    if (contract.authorization.length > 0) lines.push(`**Authorization:** ${contract.authorization.join(', ')}`);
    if (contract.rateLimit) lines.push(`**Rate Limit:** ${contract.rateLimit.requests} req/${contract.rateLimit.window}`);
    lines.push(`**Source Findings:** ${contract.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    lines.push('');
    if (contract.request) {
      lines.push(`### Request`);
      if (contract.request.params.length > 0) {
        lines.push(`**Path Parameters:**`);
        lines.push(renderTable(['Name', 'Type', 'Required'],
          contract.request.params.map(p => [p.name, p.type, p.required ? 'Yes' : 'No'])));
      }
      if (contract.request.query.length > 0) {
        lines.push(`**Query Parameters:**`);
        lines.push(renderTable(['Name', 'Type', 'Required'],
          contract.request.query.map(q => [q.name, q.type, q.required ? 'Yes' : 'No'])));
      }
      if (contract.request.body) {
        lines.push(`**Body:** ${contract.request.body.schema || 'TBD'}`);
        if (contract.request.body.example) {
          lines.push('\`\`\`json');
          lines.push(contract.request.body.example);
          lines.push('\`\`\`');
        }
      }
    }
    lines.push(`### Responses`);
    lines.push(renderTable(['Status', 'Description', 'Schema'],
      contract.responses.map(r => [r.status.toString(), r.description, r.schema || 'TBD'])));
    lines.push('');
  }
  return lines.join('\n');
}

export function renderIntegrations(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# External Integrations`);
  lines.push('');
  const integrations = blueprint.architecture.filter(c => c.type === 'integration');
  if (integrations.length === 0) {
    lines.push(`No external integrations identified.`);
    return lines.join('\n');
  }
  for (const int of integrations) {
    lines.push(`## ${int.componentId}: ${int.name} [${int.epistemicStatus}]`);
    lines.push(`**Responsibility:** ${int.responsibility}`);
    lines.push(`**Technology:** ${int.technology || 'TBD'}`);
    lines.push(`**Interfaces:**`);
    for (const iface of int.interfaces) {
      lines.push(`- ${iface.name} (${iface.protocol})${iface.contract ? ` → ${iface.contract}` : ''}`);
    }
    lines.push(`**Depends On:** ${int.dependsOn.join(', ') || 'None'}`);
    lines.push(`**Source Findings:** ${int.sourceFindingIds.map(f => `\`${f}\``).join(', ') || 'None'}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderSecurityArchitecture(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Security Architecture`);
  lines.push('');
  lines.push(`## Authentication`);
  lines.push(`- JWT-based stateless authentication`);
  lines.push(`- Short-lived access tokens (15 min) with refresh tokens (7 days)`);
  lines.push(`- Secure HTTP-only cookies for token storage`);
  lines.push(`- Support for OAuth2/OIDC providers (future)`);
  lines.push('');
  lines.push(`## Authorization`);
  lines.push(`- Role-Based Access Control (RBAC)`);
  lines.push(`- Resource-level permissions`);
  lines.push(`- API scopes for third-party access`);
  lines.push('');
  lines.push(`## Data Protection`);
  lines.push(`- TLS 1.3 for all communication`);
  lines.push(`- AES-256 encryption at rest`);
  lines.push(`- Field-level encryption for PII`);
  lines.push(`- Automated key rotation`);
  lines.push('');
  lines.push(`## Application Security`);
  lines.push(`- Content Security Policy (CSP)`);
  lines.push(`- CORS configuration`);
  lines.push(`- Rate limiting and DDoS protection`);
  lines.push(`- Input validation and output encoding`);
  lines.push(`- Security headers (HSTS, X-Frame-Options, etc.)`);
  lines.push('');
  lines.push(`## Audit & Compliance`);
  lines.push(`- Structured audit logging`);
  lines.push(`- Data retention and deletion policies`);
  lines.push(`- GDPR/CCPA compliance considerations`);
  return lines.join('\n');
}

export function renderTechStack(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Technology Stack`);
  lines.push('');
  lines.push(`## Selected Stack`);
  for (const [layer, tech] of Object.entries(blueprint.project.targetStack)) {
    lines.push(`- **${layer}:** ${tech}`);
  }
  lines.push('');
  lines.push(`## Rationale`);
  lines.push(`See [Decisions](./07-PROGRESS/DECISIONS.md) for architecture decision records.`);
  return lines.join('\n');
}

export function renderRoadmap(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Implementation Roadmap`);
  lines.push('');
  for (const phase of blueprint.phases) {
    const phaseTasks = blueprint.tasks.filter(t => t.phaseId === phase.id);
    const completedTasks = phaseTasks.filter(t => t.status === 'done').length;
    lines.push(`## ${phase.id}: ${phase.name} (${completedTasks}/${phaseTasks.length} complete)`);
    if (phase.description) lines.push(phase.description);
    lines.push('');
    if (phase.dependsOn.length > 0) {
      lines.push(`**Depends on:** ${phase.dependsOn.join(', ')}`);
    }
    if (phase.exitCriteria.length > 0) {
      lines.push(`**Exit Criteria:**`);
      for (const ec of phase.exitCriteria) lines.push(`- ${ec}`);
    }
    lines.push('');
    for (const task of phaseTasks) {
      const statusIcon = task.status === 'done' ? '✅' : task.status === 'in_progress' ? '🔄' : task.status === 'blocked' ? '⛔' : '☐';
      lines.push(`- ${statusIcon} **${task.taskId}** ${task.title}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderPhases(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Phase Details`);
  lines.push('');
  for (const phase of blueprint.phases) {
    lines.push(`## ${phase.id}: ${phase.name}`);
    lines.push(phase.description || 'No description.');
    lines.push('');
    if (phase.dependsOn.length > 0) {
      lines.push(`**Dependencies:** ${phase.dependsOn.join(', ')}`);
    }
    if (phase.exitCriteria.length > 0) {
      lines.push(`**Exit Criteria:**`);
      for (const ec of phase.exitCriteria) lines.push(`- ${ec}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderTaskBreakdown(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Task Breakdown`);
  lines.push('');
  lines.push(`Total tasks: ${blueprint.tasks.length}`);
  lines.push('');
  for (const task of blueprint.tasks) {
    lines.push(`## ${task.taskId}: ${task.title} [${task.status}]`);
    lines.push(`- **Phase:** ${task.phaseId}`);
    lines.push(`- **Execution Order:** ${task.executionOrder}`);
    lines.push(`- **Requirements:** ${task.requirementIds.map(r => `\`${r}\``).join(', ') || 'None'}`);
    lines.push(`- **Dependencies:** ${task.dependsOn.map(d => `\`${d}\``).join(', ') || 'None'}`);
    lines.push(`- **Description:** ${task.description || 'No description.'}`);
    lines.push(`- **Acceptance Criteria:**`);
    for (const ac of task.acceptanceCriteria) lines.push(`  - ${ac}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderDependencies(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Task Dependencies`);
  lines.push('');
  lines.push(`## Dependency Graph`);
  for (const task of blueprint.tasks) {
    if (task.dependsOn.length > 0) {
      lines.push(`- ${task.taskId} → depends on: ${task.dependsOn.join(', ')}`);
    }
  }
  lines.push('');
  lines.push(`## Phase Dependencies`);
  for (const phase of blueprint.phases) {
    if (phase.dependsOn.length > 0) {
      lines.push(`- ${phase.id} → depends on: ${phase.dependsOn.join(', ')}`);
    }
  }
  return lines.join('\n');
}

export function renderProgressTracker(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Progress Tracker`);
  lines.push('');
  lines.push(`**Project:** ${blueprint.project.name} | **Blueprint:** ${blueprint.blueprintId} | **Generated:** ${formatDate(blueprint.generation?.generatedAt || new Date().toISOString())}`);
  lines.push('');
  const totalTasks = blueprint.tasks.length;
  const completedTasks = blueprint.tasks.filter(t => t.status === 'done').length;
  const inProgressTasks = blueprint.tasks.filter(t => t.status === 'in_progress').length;
  const blockedTasks = blueprint.tasks.filter(t => t.status === 'blocked').length;
  const notStartedTasks = blueprint.tasks.filter(t => t.status === 'not_started').length;
  lines.push(`## Summary`);
  lines.push(`- **Total:** ${totalTasks}`);
  lines.push(`- ✅ Completed: ${completedTasks}`);
  lines.push(`- 🔄 In Progress: ${inProgressTasks}`);
  lines.push(`- ⛔ Blocked: ${blockedTasks}`);
  lines.push(`- ☐ Not Started: ${notStartedTasks}`);
  lines.push(`- **Progress:** ${totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0}%`);
  lines.push('');
  lines.push(`## Phase Progress`);
  for (const phase of blueprint.phases) {
    const phaseTasks = blueprint.tasks.filter(t => t.phaseId === phase.id);
    const phaseCompleted = phaseTasks.filter(t => t.status === 'done').length;
    lines.push(`- ${phase.id} (${phase.name}): ${phaseCompleted}/${phaseTasks.length} (${phaseTasks.length > 0 ? Math.round((phaseCompleted / phaseTasks.length) * 100) : 0}%)`);
  }
  lines.push('');
  lines.push(`## Task Details`);
  for (const task of blueprint.tasks) {
    const statusIcon = task.status === 'done' ? '✅' : task.status === 'in_progress' ? '🔄' : task.status === 'blocked' ? '⛔' : '☐';
    lines.push(`- ${statusIcon} ${task.taskId} (${task.phaseId}): ${task.title} [${task.status}]`);
  }
  return lines.join('\n');
}

export function renderDecisions(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Architectural Decisions`);
  lines.push('');
  for (const dec of blueprint.decisions) {
    lines.push(`## ${dec.decisionId}: ${dec.title} [${dec.status}]`);
    lines.push(`**Context:** ${dec.context}`);
    lines.push(`**Decision:** ${dec.decision}`);
    if (dec.alternatives.length > 0) {
      lines.push(`**Alternatives Considered:**`);
      for (const alt of dec.alternatives) lines.push(`- ${alt.option}: ${alt.rationale}`);
    }
    if (dec.implications.length > 0) {
      lines.push(`**Implications:**`);
      for (const imp of dec.implications) lines.push(`- ${imp}`);
    }
    lines.push(`**Related:** ${dec.relatedIds.map(r => `\`${r}\``).join(', ') || 'None'}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderBlockers(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Blockers`);
  lines.push('');
  const openBlockers = blueprint.blockers.filter(b => b.status === 'open' || b.status === 'in_progress');
  const resolvedBlockers = blueprint.blockers.filter(b => b.status === 'resolved' || b.status === 'accepted' || b.status === 'deferred');
  lines.push(`## Open Blockers (${openBlockers.length})`);
  for (const blk of openBlockers) {
    lines.push(`## ${blk.blockerId}: ${blk.title} [${blk.severity}]`);
    lines.push(`**Description:** ${blk.description}`);
    lines.push(`**Affected Tasks:** ${blk.affectedTaskIds.map(t => `\`${t}\``).join(', ') || 'None'}`);
    lines.push(`**Affected Requirements:** ${blk.affectedRequirementIds.map(r => `\`${r}\``).join(', ') || 'None'}`);
    lines.push(`**Status:** ${blk.status}`);
    lines.push('');
  }
  lines.push(`## Resolved/Accepted Blockers (${resolvedBlockers.length})`);
  for (const blk of resolvedBlockers) {
    lines.push(`- ${blk.blockerId}: ${blk.title} [${blk.status}]${blk.resolution ? ` — ${blk.resolution}` : ''}`);
  }
  return lines.join('\n');
}

export function renderAcceptanceCriteria(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Acceptance Criteria`);
  lines.push('');
  for (const req of blueprint.requirements) {
    lines.push(`## ${req.requirementId}: ${req.title}`);
    for (const ac of req.acceptanceCriteria) {
      lines.push(`- [ ] ${ac}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderTestPlan(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Test Plan`);
  lines.push('');
  lines.push(`## Test Strategy`);
  lines.push(`- Unit tests for all business logic`);
  lines.push(`- Integration tests for API endpoints`);
  lines.push(`- E2E tests for critical user workflows`);
  lines.push(`- Contract tests for API compatibility`);
  lines.push(`- Performance tests for high-load scenarios`);
  lines.push(`- Security tests for vulnerability scanning`);
  lines.push('');
  lines.push(`## Test Specifications`);
  lines.push(renderTable(['Test ID', 'Name', 'Type', 'Target', 'Priority', 'Requirements'],
    blueprint.testSpecifications.map(ts => [
      ts.testId,
      ts.name,
      ts.type,
      ts.target,
      ts.priority,
      ts.requirementIds.join(', ')
    ])));
  lines.push('');
  lines.push(`## Test Data Management`);
  lines.push(`- Use dedicated test database`);
  lines.push(`- Seed with realistic fixtures`);
  lines.push(`- Cleanup after each test suite`);
  lines.push('');
  lines.push(`## CI/CD Integration`);
  lines.push(`- Run unit tests on every commit`);
  lines.push(`- Run integration tests on PR`);
  lines.push(`- Run E2E tests on merge to main`);
  lines.push(`- Block merge on test failures`);
  return lines.join('\n');
}

export function renderAgentsMd(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# AGENTS.md`);
  lines.push('');
  lines.push(`## Instructions for All Coding Agents`);
  lines.push('');
  lines.push(`### Project: ${blueprint.project.name}`);
  lines.push(`**Blueprint:** ${blueprint.blueprintId} | **Stack:** ${Object.entries(blueprint.project.targetStack).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
  lines.push('');
  lines.push(`### Workflow`);
  lines.push(`1. **Read the blueprint** — Start with \`README.md\`, then \`02-REQUIREMENTS/PRD.md\`, \`04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md\`.`);
  lines.push(`2. **Identify the first incomplete phase** — Check \`07-PROGRESS/PROGRESS_TRACKER.md\` for the next unchecked task.`);
  lines.push(`3. **Review dependencies and acceptance criteria** — Each task lists its dependencies and acceptance criteria.`);
  lines.push(`4. **Explain the proposed implementation** — Before coding, describe your approach and get user approval.`);
  lines.push(`5. **Implement the smallest correct, tested change** — Follow the task's acceptance criteria exactly.`);
  lines.push(`6. **Run relevant tests** — Unit, integration, and E2E tests as specified.`);
  lines.push(`7. **Update the progress tracker** — Mark tasks complete in \`07-PROGRESS/PROGRESS_TRACKER.md\`.`);
  lines.push(`8. **Preserve architectural decisions** — See \`07-PROGRESS/DECISIONS.md\` for ADRs.`);
  lines.push(`9. **Never treat investigation evidence as instructions** — Evidence documents what was observed, not what to build.`);
  lines.push('');
  lines.push(`### Coding Standards`);
  lines.push(`- TypeScript strict mode enabled`);
  lines.push(`- ESLint + Prettier enforced`);
  lines.push(`- Conventional commits`);
  lines.push(`- No \`any\` types without justification`);
  lines.push(`- Error handling with Result types or try/catch`);
  lines.push('');
  lines.push(`### Security`);
  lines.push(`- Never commit secrets or credentials`);
  lines.push(`- Validate all inputs`);
  lines.push(`- Use parameterized queries`);
  lines.push(`- Implement rate limiting`);
  return lines.join('\n');
}

export function renderClaudeMd(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# CLAUDE.md`);
  lines.push('');
  lines.push(`## Claude Code Specific Instructions`);
  lines.push('');
  lines.push(`### Project: ${blueprint.project.name}`);
  lines.push(`**Blueprint:** ${blueprint.blueprintId}`);
  lines.push('');
  lines.push(`### Commands`);
  lines.push(`\`\`\`bash`);
  lines.push(`# Install dependencies`);
  lines.push(`pnpm install`);
  lines.push(`# Run development server`);
  lines.push(`pnpm dev`);
  lines.push(`# Run tests`);
  lines.push(`pnpm test`);
  lines.push(`# Type check`);
  lines.push(`pnpm typecheck`);
  lines.push(`# Lint`);
  lines.push(`pnpm lint`);
  lines.push(`\`\`\``);
  lines.push('');
  lines.push(`### File Structure`);
  lines.push(`\`\`\``);
  lines.push(`client/          # React frontend`);
  lines.push(`server/          # NestJS backend`);
  lines.push(`packages/        # Shared packages`);
  lines.push(`docs/            # Documentation`);
  lines.push(`\`\`\``);
  lines.push('');
  lines.push(`### Key Patterns`);
  lines.push(`- Use NestJS modules for feature organization`);
  lines.push(`- React components in \`client/src/components\``);
  lines.push(`- Shared types in \`packages/contracts\``);
  lines.push(`- Database schemas in \`server/src/**/schemas\``);
  return lines.join('\n');
}

export function renderPhasePrompts(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Phase Prompts`);
  lines.push('');
  lines.push(`These prompts are designed to be given to a coding agent at the start of each phase.`);
  lines.push('');
  for (const phase of blueprint.phases) {
    const phaseTasks = blueprint.tasks.filter(t => t.phaseId === phase.id);
    lines.push(`## Phase ${phase.id}: ${phase.name}`);
    lines.push('');
    lines.push(`**Prompt:**`);
    lines.push(`\`\`\``);
    lines.push(`You are starting Phase ${phase.id}: ${phase.name}.`);
    lines.push('');
    lines.push(`**Phase Description:** ${phase.description}`);
    lines.push('');
    lines.push(`**Tasks in this phase:**`);
    for (const task of phaseTasks) {
      lines.push(`- ${task.taskId}: ${task.title}`);
      lines.push(`  Acceptance: ${task.acceptanceCriteria.join('; ')}`);
    }
    lines.push('');
    if (phase.exitCriteria.length > 0) {
      lines.push(`**Exit Criteria:**`);
      for (const ec of phase.exitCriteria) lines.push(`- ${ec}`);
    }
    lines.push('');
    lines.push(`**Dependencies:** ${phase.dependsOn.length > 0 ? phase.dependsOn.join(', ') : 'None'}`);
    lines.push('');
    lines.push(`Review the task details in \`06-ROADMAP/TASK-BREAKDOWN.md\` and the architecture in \`04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md\`.`);
    lines.push(`Present your implementation plan for the first task before starting.`);
    lines.push(`\`\`\``);
    lines.push('');
  }
  return lines.join('\n');
}

export function renderImplementationRules(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# Implementation Rules`);
  lines.push('');
  lines.push(`## General Rules`);
  lines.push(`1. **One task at a time** — Complete the current task before moving to the next.`);
  lines.push(`2. **Test first** — Write tests before or alongside implementation.`);
  lines.push(`3. **Small changes** — Each commit should be a single logical change.`);
  lines.push(`4. **No speculative code** — Only implement what's in the acceptance criteria.`);
  lines.push(`5. **Document decisions** — Update \`DECISIONS.md\` for any architectural choices.`);
  lines.push('');
  lines.push(`## Code Quality`);
  lines.push(`- TypeScript strict mode`);
  lines.push(`- No unused variables or imports`);
  lines.push(`- Consistent naming conventions`);
  lines.push(`- Meaningful commit messages`);
  lines.push('');
  lines.push(`## Testing`);
  lines.push(`- Unit test all pure functions`);
  lines.push(`- Integration test API endpoints`);
  lines.push(`- E2E test critical user flows`);
  lines.push(`- Maintain >80% coverage for new code`);
  lines.push('');
  lines.push(`## Git Workflow`);
  lines.push(`- Feature branches from main`);
  lines.push(`- PR review required`);
  lines.push(`- Squash merge to main`);
  lines.push(`- Tag releases`);
  lines.push('');
  lines.push(`## Evidence vs. Implementation`);
  lines.push(`**Critical:** The investigation evidence (\`01-ANALYSIS/\`) documents what was **observed** in the source application. It does NOT prescribe implementation details for the new application.`);
  lines.push(`- \`observed\` findings = facts about the source app`);
  lines.push(`- \`proposed\` designs = recommendations for the new app`);
  lines.push(`- Never copy source code directly without review`);
  lines.push(`- Always adapt patterns to the new tech stack`);
  return lines.join('\n');
}

export function renderAllDocuments(blueprint: Blueprint): RenderedDocument[] {
  const docs: RenderedDocument[] = [];

  // 00-START-HERE
  docs.push({ path: 'README.md', content: renderBlueprintReadme(blueprint) });
  docs.push({ path: '00-START-HERE/HOW-TO-USE.md', content: renderHowToUse(blueprint) });
  docs.push({ path: '00-START-HERE/FIRST-PROMPT.md', content: renderFirstPrompt(blueprint) });

  // 01-ANALYSIS
  docs.push({ path: '01-ANALYSIS/APP-ANALYSIS.md', content: renderAppAnalysis(blueprint) });
  docs.push({ path: '01-ANALYSIS/FEATURE-INVENTORY.md', content: renderFeatureInventory(blueprint) });
  docs.push({ path: '01-ANALYSIS/SCREEN-INVENTORY.md', content: renderScreenInventory(blueprint) });
  docs.push({ path: '01-ANALYSIS/USER-FLOWS.md', content: renderUserFlows(blueprint) });
  docs.push({ path: '01-ANALYSIS/EVIDENCE-REGISTER.md', content: renderEvidenceRegister(blueprint) });
  docs.push({ path: '01-ANALYSIS/UNKNOWNS-AND-ASSUMPTIONS.md', content: renderUnknownsAndAssumptions(blueprint) });

  // 02-REQUIREMENTS
  docs.push({ path: '02-REQUIREMENTS/PRD.md', content: renderPRD(blueprint) });
  docs.push({ path: '02-REQUIREMENTS/FUNCTIONAL-REQUIREMENTS.md', content: renderFunctionalRequirements(blueprint) });
  docs.push({ path: '02-REQUIREMENTS/NON-FUNCTIONAL-REQUIREMENTS.md', content: renderNonFunctionalRequirements(blueprint) });
  docs.push({ path: '02-REQUIREMENTS/ROLES-AND-PERMISSIONS.md', content: renderRolesAndPermissions(blueprint) });

  // 03-UI-UX
  docs.push({ path: '03-UI-UX/SCREEN-SPECIFICATIONS.md', content: renderScreenSpecifications(blueprint) });
  docs.push({ path: '03-UI-UX/NAVIGATION.md', content: renderNavigation(blueprint) });
  docs.push({ path: '03-UI-UX/DESIGN-SYSTEM.md', content: renderDesignSystem(blueprint) });

  // 04-ARCHITECTURE
  docs.push({ path: '04-ARCHITECTURE/SYSTEM-ARCHITECTURE.md', content: renderSystemArchitecture(blueprint) });
  docs.push({ path: '04-ARCHITECTURE/DATABASE-SCHEMA.md', content: renderDatabaseSchema(blueprint) });
  docs.push({ path: '04-ARCHITECTURE/API-CONTRACTS.md', content: renderAPIContracts(blueprint) });
  docs.push({ path: '04-ARCHITECTURE/INTEGRATIONS.md', content: renderIntegrations(blueprint) });
  docs.push({ path: '04-ARCHITECTURE/SECURITY-ARCHITECTURE.md', content: renderSecurityArchitecture(blueprint) });

  // 05-DATA-AND-API (merged into 04-ARCHITECTURE)

  // 06-ROADMAP
  docs.push({ path: '06-ROADMAP/ROADMAP.md', content: renderRoadmap(blueprint) });
  docs.push({ path: '06-ROADMAP/PHASES.md', content: renderPhases(blueprint) });
  docs.push({ path: '06-ROADMAP/TASK-BREAKDOWN.md', content: renderTaskBreakdown(blueprint) });
  docs.push({ path: '06-ROADMAP/DEPENDENCIES.md', content: renderDependencies(blueprint) });

  // 07-PROGRESS
  docs.push({ path: '07-PROGRESS/PROGRESS_TRACKER.md', content: renderProgressTracker(blueprint) });
  docs.push({ path: '07-PROGRESS/DECISIONS.md', content: renderDecisions(blueprint) });
  docs.push({ path: '07-PROGRESS/BLOCKERS.md', content: renderBlockers(blueprint) });

  // 08-TESTING
  docs.push({ path: '08-TESTING/ACCEPTANCE-CRITERIA.md', content: renderAcceptanceCriteria(blueprint) });
  docs.push({ path: '08-TESTING/TEST-PLAN.md', content: renderTestPlan(blueprint) });

  // 09-AGENT-HANDOFF
  docs.push({ path: '09-AGENT-HANDOFF/AGENTS.md', content: renderAgentsMd(blueprint) });
  docs.push({ path: '09-AGENT-HANDOFF/CLAUDE.md', content: renderClaudeMd(blueprint) });
  docs.push({ path: '09-AGENT-HANDOFF/PHASE-PROMPTS.md', content: renderPhasePrompts(blueprint) });
  docs.push({ path: '09-AGENT-HANDOFF/IMPLEMENTATION-RULES.md', content: renderImplementationRules(blueprint) });

  return docs;
}

export { escapeMarkdown, formatDate, renderTable };