import {
  Blueprint,
  Finding,
  EvidenceRecord,
  Requirement,
  DevelopmentTask,
  Phase,
  Feature,
  ScreenSpec,
  UserWorkflow,
  ArchitectureComponent,
  DatabaseEntity,
  APIContract,
  BusinessRule,
  TestSpecification,
  Decision,
  Blocker,
  Unknown,
  Gap,
  QualityReport
} from '@reforge/contracts';

export interface ValidationIssue {
  ruleId: string;
  severity: 'error' | 'warning';
  message: string;
  entityType: string;
  entityId: string;
  suggestedFix?: string;
}

export interface ValidationReport {
  passed: boolean;
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  summary: {
    totalIssues: number;
    errorCount: number;
    warningCount: number;
  };
}

function createIssue(
  ruleId: string,
  severity: 'error' | 'warning',
  message: string,
  entityType: string,
  entityId: string,
  suggestedFix?: string
): ValidationIssue {
  return { ruleId, severity, message, entityType, entityId, suggestedFix };
}

export function validateBlueprint(blueprint: Blueprint): ValidationReport {
  const issues: ValidationIssue[] = [];

  // V-001: Observed findings must have valid evidence references
  const evidenceIds = new Set(blueprint.evidence.map(e => e.evidenceId));
  for (const finding of blueprint.findings) {
    if (finding.epistemicStatus === 'observed') {
      for (const evId of finding.evidenceIds) {
        if (!evidenceIds.has(evId)) {
          issues.push(createIssue(
            'V-001',
            'error',
            `Observed finding references non-existent evidence: ${evId}`,
            'finding',
            finding.findingId,
            'Add valid evidence reference or change epistemic status to inferred/proposed'
          ));
        }
      }
      if (finding.evidenceIds.length === 0) {
        issues.push(createIssue(
          'V-001',
          'error',
          'Observed finding has no evidence references',
          'finding',
          finding.findingId,
          'Add at least one evidence reference for observed findings'
        ));
      }
    }
  }

  // V-002: All evidence references in findings must resolve
  const findingIds = new Set(blueprint.findings.map(f => f.findingId));
  for (const finding of blueprint.findings) {
    for (const fid of finding.evidenceIds) {
      // Already checked above for observed, but check all
      if (!evidenceIds.has(fid)) {
        issues.push(createIssue(
          'V-002',
          'error',
          `Finding references invalid evidence ID: ${fid}`,
          'finding',
          finding.findingId
        ));
      }
    }
  }

  // V-003: Feature source finding references must resolve
  for (const feature of blueprint.features) {
    for (const fid of feature.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-003',
          'error',
          `Feature references unknown finding: ${fid}`,
          'feature',
          feature.featureId,
          'Remove invalid finding reference or add the finding'
        ));
      }
    }
    for (const rid of feature.relatedRequirementIds) {
      const reqExists = blueprint.requirements.some(r => r.requirementId === rid);
      if (!reqExists) {
        issues.push(createIssue(
          'V-003',
          'warning',
          `Feature references unknown requirement: ${rid}`,
          'feature',
          feature.featureId
        ));
      }
    }
  }

  // V-004: Requirement source finding references must resolve
  for (const req of blueprint.requirements) {
    for (const fid of req.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-004',
          'error',
          `Requirement references unknown finding: ${fid}`,
          'requirement',
          req.requirementId
        ));
      }
    }
  }

  // V-005: Screen spec source finding references must resolve
  for (const screen of blueprint.screenSpecs) {
    for (const fid of screen.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-005',
          'error',
          `Screen spec references unknown finding: ${fid}`,
          'screenSpec',
          screen.screenId
        ));
      }
    }
  }

  // V-006: Workflow source finding references must resolve
  for (const wf of blueprint.userWorkflows) {
    for (const fid of wf.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-006',
          'error',
          `Workflow references unknown finding: ${fid}`,
          'userWorkflow',
          wf.workflowId
        ));
      }
    }
    for (const step of wf.steps) {
      if (step.screenId) {
        const screenExists = blueprint.screenSpecs.some(s => s.screenId === step.screenId);
        if (!screenExists) {
          issues.push(createIssue(
            'V-006',
            'warning',
            `Workflow step references unknown screen: ${step.screenId}`,
            'userWorkflow',
            wf.workflowId
          ));
        }
      }
      if (step.apiCall) {
        const apiExists = blueprint.apiContracts.some(a => a.contractId === step.apiCall || a.path === step.apiCall);
        if (!apiExists) {
          issues.push(createIssue(
            'V-006',
            'warning',
            `Workflow step references unknown API: ${step.apiCall}`,
            'userWorkflow',
            wf.workflowId
          ));
        }
      }
    }
  }

  // V-007: Architecture component source finding references
  for (const arch of blueprint.architecture) {
    for (const fid of arch.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-007',
          'warning',
          `Architecture component references unknown finding: ${fid}`,
          'architecture',
          arch.componentId
        ));
      }
    }
    for (const dep of arch.dependsOn) {
      const depExists = blueprint.architecture.some(a => a.componentId === dep);
      if (!depExists) {
        issues.push(createIssue(
          'V-007',
          'warning',
          `Architecture component depends on unknown component: ${dep}`,
          'architecture',
          arch.componentId
        ));
      }
    }
  }

  // V-008: Database entity source finding references
  for (const entity of blueprint.databaseDesign) {
    for (const fid of entity.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-008',
          'warning',
          `Database entity references unknown finding: ${fid}`,
          'databaseEntity',
          entity.entityId
        ));
      }
    }
    for (const rel of entity.relationships) {
      const targetExists = blueprint.databaseDesign.some(e => e.entityId === rel.targetEntityId);
      if (!targetExists) {
        issues.push(createIssue(
          'V-008',
          'warning',
          `Database entity references unknown target entity: ${rel.targetEntityId}`,
          'databaseEntity',
          entity.entityId
        ));
      }
    }
  }

  // V-009: API contract source finding references
  for (const api of blueprint.apiContracts) {
    for (const fid of api.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-009',
          'warning',
          `API contract references unknown finding: ${fid}`,
          'apiContract',
          api.contractId
        ));
      }
    }
  }

  // V-010: Business rule source finding references
  for (const rule of blueprint.businessRules) {
    for (const fid of rule.sourceFindingIds) {
      if (!findingIds.has(fid)) {
        issues.push(createIssue(
          'V-010',
          'warning',
          `Business rule references unknown finding: ${fid}`,
          'businessRule',
          rule.ruleId
        ));
      }
    }
  }

  // V-011: Task requirement references must resolve
  const reqIds = new Set(blueprint.requirements.map(r => r.requirementId));
  for (const task of blueprint.tasks) {
    for (const rid of task.requirementIds) {
      if (!reqIds.has(rid)) {
        issues.push(createIssue(
          'V-011',
          'error',
          `Task references unknown requirement: ${rid}`,
          'task',
          task.taskId
        ));
      }
    }
  }

  // V-012: Task phase references must resolve
  const phaseIds = new Set(blueprint.phases.map(p => p.id));
  for (const task of blueprint.tasks) {
    if (!phaseIds.has(task.phaseId)) {
      issues.push(createIssue(
        'V-012',
        'error',
        `Task references unknown phase: ${task.phaseId}`,
        'task',
        task.taskId
      ));
    }
  }

  // V-013: Task dependency references must resolve and be acyclic
  const taskIds = new Set(blueprint.tasks.map(t => t.taskId));
  const taskDepMap = new Map<string, string[]>();
  for (const task of blueprint.tasks) {
    taskDepMap.set(task.taskId, task.dependsOn);
    for (const dep of task.dependsOn) {
      if (!taskIds.has(dep)) {
        issues.push(createIssue(
          'V-013',
          'error',
          `Task depends on unknown task: ${dep}`,
          'task',
          task.taskId
        ));
      }
    }
  }

  // Check for cycles
  const visited = new Set<string>();
  const recursionStack = new Set<string>();
  function hasCycle(taskId: string, path: string[] = []): boolean {
    visited.add(taskId);
    recursionStack.add(taskId);
    const newPath = [...path, taskId];

    const deps = taskDepMap.get(taskId) || [];
    for (const dep of deps) {
      if (!visited.has(dep)) {
        if (hasCycle(dep, newPath)) return true;
      } else if (recursionStack.has(dep)) {
        issues.push(createIssue(
          'V-013',
          'error',
          `Cyclic task dependency detected: ${newPath.join(' → ')} → ${dep}`,
          'task',
          taskId,
          'Remove circular dependency'
        ));
        return true;
      }
    }

    recursionStack.delete(taskId);
    return false;
  }

  for (const taskId of taskIds) {
    if (!visited.has(taskId)) {
      hasCycle(taskId);
    }
  }

  // V-014: Phase dependency references must resolve
  for (const phase of blueprint.phases) {
    for (const dep of phase.dependsOn) {
      if (!phaseIds.has(dep)) {
        issues.push(createIssue(
          'V-014',
          'error',
          `Phase depends on unknown phase: ${dep}`,
          'phase',
          phase.id
        ));
      }
    }
  }

  // V-015: Phase dependency cycles
  const phaseDepMap = new Map<string, string[]>();
  for (const phase of blueprint.phases) {
    phaseDepMap.set(phase.id, phase.dependsOn);
  }
  const phaseVisited = new Set<string>();
  const phaseRecursionStack = new Set<string>();
  function hasPhaseCycle(phaseId: string, path: string[] = []): boolean {
    phaseVisited.add(phaseId);
    phaseRecursionStack.add(phaseId);
    const newPath = [...path, phaseId];

    const deps = phaseDepMap.get(phaseId) || [];
    for (const dep of deps) {
      if (!phaseVisited.has(dep)) {
        if (hasPhaseCycle(dep, newPath)) return true;
      } else if (phaseRecursionStack.has(dep)) {
        issues.push(createIssue(
          'V-015',
          'error',
          `Cyclic phase dependency detected: ${newPath.join(' → ')} → ${dep}`,
          'phase',
          phaseId
        ));
        return true;
      }
    }

    phaseRecursionStack.delete(phaseId);
    return false;
  }

  for (const phaseId of phaseIds) {
    if (!phaseVisited.has(phaseId)) {
      hasPhaseCycle(phaseId);
    }
  }

  // V-016: Requirements must have acceptance criteria
  for (const req of blueprint.requirements) {
    if (req.acceptanceCriteria.length === 0) {
      issues.push(createIssue(
        'V-016',
        'error',
        'Requirement has no acceptance criteria',
        'requirement',
        req.requirementId
      ));
    }
  }

  // V-017: Tasks must have acceptance criteria
  for (const task of blueprint.tasks) {
    if (task.acceptanceCriteria.length === 0) {
      issues.push(createIssue(
        'V-017',
        'error',
        'Task has no acceptance criteria',
        'task',
        task.taskId
      ));
    }
  }

  // V-018: Check for orphan requirements (not linked to any task)
  const linkedReqIds = new Set<string>();
  for (const task of blueprint.tasks) {
    for (const rid of task.requirementIds) linkedReqIds.add(rid);
  }
  for (const req of blueprint.requirements) {
    if (!linkedReqIds.has(req.requirementId)) {
      issues.push(createIssue(
        'V-018',
        'warning',
        'Requirement is not linked to any task (orphan)',
        'requirement',
        req.requirementId,
        'Link requirement to at least one implementation task'
      ));
    }
  }

  // V-019: Check for orphan tasks (not linked to any requirement)
  for (const task of blueprint.tasks) {
    if (task.requirementIds.length === 0 && task.phaseId !== 'P1') {
      // Allow P1 infrastructure tasks to have no requirements
      issues.push(createIssue(
        'V-019',
        'warning',
        'Task is not linked to any requirement (orphan)',
        'task',
        task.taskId,
        'Link task to at least one requirement or mark as infrastructure task'
      ));
    }
  }

  // V-020: Duplicate IDs check
  const allIds = [
    ...blueprint.findings.map(f => f.findingId),
    ...blueprint.evidence.map(e => e.evidenceId),
    ...blueprint.features.map(f => f.featureId),
    ...blueprint.requirements.map(r => r.requirementId),
    ...blueprint.screenSpecs.map(s => s.screenId),
    ...blueprint.userWorkflows.map(w => w.workflowId),
    ...blueprint.architecture.map(a => a.componentId),
    ...blueprint.databaseDesign.map(d => d.entityId),
    ...blueprint.apiContracts.map(a => a.contractId),
    ...blueprint.businessRules.map(b => b.ruleId),
    ...blueprint.phases.map(p => p.id),
    ...blueprint.tasks.map(t => t.taskId),
    ...blueprint.testSpecifications.map(t => t.testId),
    ...blueprint.decisions.map(d => d.decisionId),
    ...blueprint.blockers.map(b => b.blockerId),
    ...blueprint.unknowns.map(u => u.unknownId),
    ...blueprint.gaps.map(g => g.id)
  ];
  const seenIds = new Set<string>();
  for (const id of allIds) {
    if (seenIds.has(id)) {
      issues.push(createIssue(
        'V-020',
        'error',
        `Duplicate identifier: ${id}`,
        'blueprint',
        blueprint.blueprintId
      ));
    }
    seenIds.add(id);
  }

  // V-021: Evidence digest format validation
  for (const ev of blueprint.evidence) {
    if (!/^[a-f0-9]{64}$/.test(ev.digest)) {
      issues.push(createIssue(
        'V-021',
        'error',
        `Evidence digest is not valid SHA-256: ${ev.digest}`,
        'evidence',
        ev.evidenceId
      ));
    }
  }

  // V-022: Source artifact SHA-256 validation
  if (!/^[a-f0-9]{64}$/.test(blueprint.source.sha256)) {
    issues.push(createIssue(
      'V-022',
      'error',
      `Source artifact SHA-256 is invalid: ${blueprint.source.sha256}`,
      'blueprint',
      blueprint.blueprintId
    ));
  }

  // V-023: Generation metadata completeness
  if (blueprint.generation) {
    if (!blueprint.generation.inputFingerprint || !/^[a-f0-9]{64}$/.test(blueprint.generation.inputFingerprint)) {
      issues.push(createIssue(
        'V-023',
        'warning',
        'Generation input fingerprint is missing or invalid',
        'blueprint',
        blueprint.blueprintId
      ));
    }
    if (!blueprint.generation.generatedAt) {
      issues.push(createIssue(
        'V-023',
        'warning',
        'Generation timestamp is missing',
        'blueprint',
        blueprint.blueprintId
      ));
    }
  } else {
    issues.push(createIssue(
      'V-023',
      'warning',
      'Generation metadata is missing',
      'blueprint',
      blueprint.blueprintId
    ));
  }

  // V-024: Quality report consistency
  if (blueprint.quality.status === 'pass' && blueprint.quality.errors.length > 0) {
    issues.push(createIssue(
      'V-024',
      'error',
      'Quality status is "pass" but errors array is not empty',
      'blueprint',
      blueprint.blueprintId
    ));
  }
  if (blueprint.quality.status === 'fail' && blueprint.quality.errors.length === 0 && blueprint.quality.warnings.length === 0) {
    issues.push(createIssue(
      'V-024',
      'warning',
      'Quality status is "fail" but no errors or warnings recorded',
      'blueprint',
      blueprint.blueprintId
    ));
  }

  // V-025: Unknown findings should not have evidence references
  for (const finding of blueprint.findings) {
    if (finding.epistemicStatus === 'unknown' && finding.evidenceIds.length > 0) {
      issues.push(createIssue(
        'V-025',
        'warning',
        'Unknown finding has evidence references (should be empty)',
        'finding',
        finding.findingId
      ));
    }
  }

  // V-026: Proposed findings should not claim to be observed
  for (const finding of blueprint.findings) {
    if (finding.epistemicStatus === 'proposed' && finding.confidence > 0.5) {
      issues.push(createIssue(
        'V-026',
        'warning',
        'Proposed finding has high confidence (should be low for proposals)',
        'finding',
        finding.findingId
      ));
    }
  }

  // V-027: Check for contradictory requirements (same source finding, conflicting statements)
  const reqsByFinding = new Map<string, Requirement[]>();
  for (const req of blueprint.requirements) {
    for (const fid of req.sourceFindingIds) {
      if (!reqsByFinding.has(fid)) reqsByFinding.set(fid, []);
      reqsByFinding.get(fid)!.push(req);
    }
  }
  for (const [fid, reqs] of reqsByFinding) {
    if (reqs.length > 1) {
      // Check for potential contradictions in statements
      for (let i = 0; i < reqs.length; i++) {
        for (let j = i + 1; j < reqs.length; j++) {
          const statements = [reqs[i].statement.toLowerCase(), reqs[j].statement.toLowerCase()];
          // Simple heuristic: check for negation words
          const hasNegation = statements.some(s => 
            /\b(not|never|no|none|without|exclude|prevent|block|deny|forbid)\b/.test(s)
          ) && statements.some(s => 
            /\b(must|shall|will|always|require|mandatory)\b/.test(s)
          );
          if (hasNegation) {
            issues.push(createIssue(
              'V-027',
              'warning',
              `Potential contradictory requirements from same finding ${fid}: ${reqs[i].requirementId} vs ${reqs[j].requirementId}`,
              'requirement',
              reqs[i].requirementId
            ));
          }
        }
      }
    }
  }

  // V-028: Mandatory documents check (based on blueprint content)
  const mandatoryDocChecks = [
    { condition: blueprint.features.length > 0, doc: 'FEATURE-INVENTORY.md', id: 'V-028a', dataCheck: () => blueprint.features.some(f => f.acceptanceCriteria.length > 0) },
    { condition: blueprint.screenSpecs.length > 0, doc: 'SCREEN-SPECIFICATIONS.md', id: 'V-028b', dataCheck: () => blueprint.screenSpecs.some(s => s.uiElements.length > 0 || s.navigation.length > 0) },
    { condition: blueprint.userWorkflows.length > 0, doc: 'USER-FLOWS.md', id: 'V-028c', dataCheck: () => blueprint.userWorkflows.some(w => w.steps.length > 0) },
    { condition: blueprint.requirements.length > 0, doc: 'FUNCTIONAL-REQUIREMENTS.md', id: 'V-028d', dataCheck: () => blueprint.requirements.some(r => r.acceptanceCriteria.length > 0) },
    { condition: blueprint.architecture.length > 0, doc: 'SYSTEM-ARCHITECTURE.md', id: 'V-028e', dataCheck: () => blueprint.architecture.some(a => a.responsibility && a.responsibility.length > 0) },
    { condition: blueprint.databaseDesign.length > 0, doc: 'DATABASE-SCHEMA.md', id: 'V-028f', dataCheck: () => blueprint.databaseDesign.some(d => d.attributes.length > 0) },
    { condition: blueprint.apiContracts.length > 0, doc: 'API-CONTRACTS.md', id: 'V-028g', dataCheck: () => blueprint.apiContracts.some(a => a.responses.length > 0) },
    { condition: blueprint.phases.length > 0, doc: 'PHASES.md', id: 'V-028h', dataCheck: () => blueprint.phases.some(p => p.exitCriteria.length > 0) },
    { condition: blueprint.tasks.length > 0, doc: 'TASK-BREAKDOWN.md', id: 'V-028i', dataCheck: () => blueprint.tasks.some(t => t.acceptanceCriteria.length > 0) },
    { condition: blueprint.testSpecifications.length > 0, doc: 'TEST-PLAN.md', id: 'V-028j', dataCheck: () => blueprint.testSpecifications.some(t => t.steps.length > 0) },
    { condition: blueprint.decisions.length > 0, doc: 'DECISIONS.md', id: 'V-028k', dataCheck: () => blueprint.decisions.some(d => d.decision && d.decision.length > 0) },
    { condition: blueprint.blockers.length > 0, doc: 'BLOCKERS.md', id: 'V-028l', dataCheck: () => blueprint.blockers.some(b => b.description && b.description.length > 0) },
    { condition: blueprint.unknowns.length > 0, doc: 'UNKNOWNS-AND-ASSUMPTIONS.md', id: 'V-028m', dataCheck: () => blueprint.unknowns.some(u => u.question && u.question.length > 0) }
  ];

  for (const check of mandatoryDocChecks) {
    if (check.condition) {
      // Verify the data is meaningful enough to generate a useful document
      if (!check.dataCheck()) {
        issues.push(createIssue(
          check.id,
          'warning',
          `Blueprint has data for ${check.doc} but content may be insufficient for meaningful generation`,
          'blueprint',
          blueprint.blueprintId,
          `Ensure ${check.doc.split('.')[0].toLowerCase()} data has sufficient detail`
        ));
      }
    }
  }

  // V-029: Evidence should have valid source locator
  for (const ev of blueprint.evidence) {
    if (!ev.sourceLocator.filePath || ev.sourceLocator.filePath.trim() === '') {
      issues.push(createIssue(
        'V-029',
        'error',
        'Evidence record has empty file path',
        'evidence',
        ev.evidenceId
      ));
    }
  }

  // V-030: Finding confidence basis should not be empty for observed/inferred
  for (const finding of blueprint.findings) {
    if ((finding.epistemicStatus === 'observed' || finding.epistemicStatus === 'inferred') && 
        (!finding.confidenceBasis || finding.confidenceBasis.trim() === '')) {
      issues.push(createIssue(
        'V-030',
        'error',
        `${finding.epistemicStatus} finding has empty confidence basis`,
        'finding',
        finding.findingId
      ));
    }
  }

  // V-031: ScreenSpec route should not contain kernel/OS artifacts (::, ->, .dll)
  for (const screen of blueprint.screenSpecs) {
    if (screen.route) {
      const route = screen.route;
      if (route.includes('::') || route.includes('->') || route.toLowerCase().includes('.dll')) {
        issues.push(createIssue(
          'V-031',
          'error',
          `Screen route contains kernel/OS artifact patterns (::, ->, .dll): ${route}`,
          'screenSpec',
          screen.screenId,
          'Remove OS/kernel artifacts from screen route; use clean REST-style paths'
        ));
      }
    }
  }

  // V-032: P0 feature titles should not begin with "PE Section:"
  for (const feature of blueprint.features) {
    if (feature.priority === 'P0' && feature.title.startsWith('PE Section:')) {
      issues.push(createIssue(
        'V-032',
        'warning',
        `P0 feature title begins with "PE Section:" — PE/ELF section headers should not be elevated to P0 business features: ${feature.title}`,
        'feature',
        feature.featureId,
        'Reclassify PE section findings as platform_primitive or exclude from P0 features'
      ));
    }
  }

  // V-033: All task requirementId references must resolve (already covered by V-011, but ensure no orphan tasks)
  // This is already validated by V-011 and V-019, so no additional check needed here

  // V-034: Domain Semantic Integrity
  const semanticIssues = validateDomainSemanticIntegrity(blueprint);
  issues.push(...semanticIssues);

  // V-035: Cross-Stack and Domain Architecture Consistency
  const crossStackIssues = validateCrossStackAndDomainConsistency(blueprint);
  issues.push(...crossStackIssues);

  // Categorize issues
  const errors = issues.filter(i => i.severity === 'error');
  const warnings = issues.filter(i => i.severity === 'warning');

  // Determine overall pass/fail
  const passed = errors.length === 0;

  return {
    passed,
    issues,
    errors,
    warnings,
    summary: {
      totalIssues: issues.length,
      errorCount: errors.length,
      warningCount: warnings.length
    }
  };
}

export function generateQualityReport(validationReport: ValidationReport): QualityReport {
  const status = validationReport.passed 
    ? (validationReport.warnings.length > 0 ? 'pass_with_warnings' : 'pass')
    : 'fail';

  return {
    status,
    errors: validationReport.errors.map(e => `${e.ruleId}: ${e.message}`),
    warnings: validationReport.warnings.map(w => `${w.ruleId}: ${w.message}`)
  };
}

export function validateDomainSemanticIntegrity(blueprint: Blueprint): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const domain = blueprint.project.domain;
  const isMessaging = (domain as string) === 'messaging' ||
    /\b(messag\w*|chat\w*|conversation\w*|whatsapp|telegram|signal|sms)\b/i.test(
      `${blueprint.project.name} ${blueprint.project.description || ''}`
    );

  if (isMessaging) {
    // 1. Assert blueprint.databaseDesign contains zero entities matching /(VideoProject|MediaScene|AudioTrack|RenderJob|Ffmpeg)/i
    for (const ent of blueprint.databaseDesign) {
      if (/(VideoProject|MediaScene|AudioTrack|RenderJob|Ffmpeg)/i.test(ent.name)) {
        issues.push(createIssue(
          'V-034',
          'error',
          `Cross-domain contamination detected: Messaging application contains video-generation/CLI entities or uncompacted tasks. Prohibited database entity found: '${ent.name}'.`,
          'databaseEntity',
          ent.entityId,
          'Ensure domain classification isolates messaging from media pipeline'
        ));
      }
    }

    // 2. Assert blueprint.apiContracts contains zero endpoints starting with /cli/
    for (const api of blueprint.apiContracts) {
      if (api.path.toLowerCase().startsWith('/cli/')) {
        issues.push(createIssue(
          'V-034',
          'error',
          `Cross-domain contamination detected: Messaging application contains video-generation/CLI entities or uncompacted tasks. Prohibited CLI endpoint found: '${api.path}'.`,
          'apiContract',
          api.contractId,
          'Ensure CLI contracts are not derived for messaging applications'
        ));
      }
    }

    // 3. Assert blueprint.architecture contains zero components named Command Parser & CLI Interface Tier or Audio-Video Muxing Worker & Render Engine
    for (const comp of blueprint.architecture) {
      if (
        comp.name === 'Command Parser & CLI Interface Tier' ||
        comp.name === 'Audio-Video Muxing Worker & Render Engine'
      ) {
        issues.push(createIssue(
          'V-034',
          'error',
          `Cross-domain contamination detected: Messaging application contains video-generation/CLI entities or uncompacted tasks. Prohibited component found: '${comp.name}'.`,
          'architectureComponent',
          comp.componentId,
          'Ensure messaging architecture uses native presentation and domain service tiers'
        ));
      }
    }

    // 4. Assert total tasks in blueprint.tasks is between 15 and 45 (fails if > 100)
    const taskCount = blueprint.tasks.length;
    if (taskCount > 45 || taskCount < 15) {
      issues.push(createIssue(
        'V-034',
        'error',
        `Cross-domain contamination detected: Messaging application contains video-generation/CLI entities or uncompacted tasks. Task count is ${taskCount} (must be between 15 and 45).`,
        'task',
        blueprint.tasks[0]?.taskId || 'T-0001',
        'Consolidate Android component tasks into cohesive subsystem tasks'
      ));
    }
  }

  return issues;
}

export function validateCrossStackAndDomainConsistency(blueprint: Blueprint): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const targetStack = (blueprint as any).targetStack || blueprint.project?.targetStack || {};
  const fe = String(targetStack.frontend || '').toLowerCase();
  const be = String(targetStack.backend || '').toLowerCase();
  const lang = String(targetStack.language || '').toLowerCase();
  const isAndroidTarget = fe.includes('android') || be.includes('android') || lang.includes('kotlin');

  // 1. Cross-stack technology leakage: Reject Android-specific components in non-Android stacks
  if (!isAndroidTarget && (fe.length > 0 || be.length > 0)) {
    const androidTechPattern = /\b(SoundPool|Oboe|Room SQLite|Jetpack DataStore|Jetpack Compose|SurfaceView)\b/i;
    for (const comp of blueprint.architecture) {
      if (androidTechPattern.test(comp.technology || '')) {
        issues.push(createIssue(
          'V-035',
          'error',
          `Cross-stack contamination detected: Non-Android target stack (${targetStack.frontend || targetStack.backend || 'Desktop/Server'}) contains Android-specific technology '${comp.technology}' in component '${comp.name}'.`,
          'architectureComponent',
          comp.componentId,
          'Decouple component technology to match the target runtime and platform stack'
        ));
      }
    }
  }

  // 2. Domain consistency: Check desktop_utility domain for 2D game hallucinations
  const domain = String(blueprint.project.domain || '').toLowerCase();
  const nameDesc = `${blueprint.project.name} ${blueprint.project.description || ''}`.toLowerCase();
  const isDesktopUtil = domain === 'desktop_utility' ||
    (/\b(voice[-_ ]changer|audio[-_ ]tool|sound[-_ ]changer)\b/i.test(nameDesc) && !nameDesc.includes('game'));

  if (isDesktopUtil) {
    // Prohibit 2D game models
    const gameEntityPattern = /^(PlayerProfile|MatchStats|GameSettings|ScoreRecord)$/i;
    for (const ent of blueprint.databaseDesign) {
      if (gameEntityPattern.test(ent.name)) {
        issues.push(createIssue(
          'V-035',
          'error',
          `Cross-domain contamination detected: Desktop utility application contains 2D game entity '${ent.name}'.`,
          'databaseEntity',
          ent.entityId,
          'Ensure domain classification isolates desktop utility from game entities'
        ));
      }
      for (const attr of ent.attributes) {
        if (/^(kills|deaths)$/i.test(attr.name)) {
          issues.push(createIssue(
            'V-035',
            'error',
            `Cross-domain contamination detected: Desktop utility entity '${ent.name}' contains game attribute '${attr.name}'.`,
            'databaseEntity',
            ent.entityId,
            'Remove game metrics from desktop utility schema'
          ));
        }
      }
    }

    // Prohibit 2D game screen specifications (virtual joystick, gameplay HUD)
    for (const spec of blueprint.screenSpecs) {
      const specText = `${spec.name} ${spec.description || ''}`.toLowerCase();
      if (specText.includes('virtual joystick') || specText.includes('gameplay hud')) {
        issues.push(createIssue(
          'V-035',
          'error',
          `Cross-domain contamination detected: Desktop utility application contains game screen '${spec.name}'.`,
          'screenSpec',
          spec.screenId,
          'Ensure desktop utility screens reflect application control surfaces'
        ));
      }
    }

    // Assert tasks count sanity
    const taskCount = blueprint.tasks.length;
    if (taskCount > 35 || taskCount < 10) {
      issues.push(createIssue(
        'V-035',
        'error',
        `Desktop utility task count out of bounds: Blueprint has ${taskCount} tasks (must be between 10 and 35).`,
        'task',
        blueprint.tasks[0]?.taskId || 'T-0001',
        'Synthesize cohesive desktop utility implementation tasks'
      ));
    }
  }

  return issues;
}
