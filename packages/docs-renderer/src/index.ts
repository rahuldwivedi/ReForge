import type { Blueprint } from '@reforge/contracts';

/**
 * Blueprint to Markdown overview renderer
 */
export function renderBlueprintReadme(blueprint: Blueprint): string {
  const lines: string[] = [];
  lines.push(`# ${blueprint.project.name} — Development Blueprint`);
  lines.push(`**Generated:** ${new Date().toISOString()} | **Schema Version:** ${blueprint.schemaVersion}`);
  lines.push('');
  lines.push(`## Description`);
  lines.push(blueprint.project.description || 'No description provided.');
  lines.push('');
  lines.push(`## Target Stack`);
  for (const [key, val] of Object.entries(blueprint.project.targetStack || {})) {
    lines.push(`- **${key}:** ${val}`);
  }
  lines.push('');
  lines.push(`## Phased Roadmap`);
  for (const p of blueprint.phases) {
    lines.push(`### ${p.id}: ${p.name}`);
    if (p.description) lines.push(p.description);
    const phaseTasks = blueprint.tasks.filter((t) => t.phaseId === p.id);
    for (const t of phaseTasks) {
      lines.push(`- [ ] **${t.taskId}** ${t.title}`);
    }
  }
  return lines.join('\n');
}
