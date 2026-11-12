import { Blueprint } from '@reforge/contracts';
import { verifyBinaryIdentity } from '@reforge/blueprint';

export interface PackagedContextOptions {
  maxFindings?: number;
  maxContracts?: number;
}

export class BlueprintContextPackager {
  /**
   * Packages empirical ground-truth context into a token-budgeted Markdown summary.
   */
  packageContext(blueprint: Blueprint, options?: PackagedContextOptions): string {
    const maxFindings = options?.maxFindings ?? 60;
    const maxContracts = options?.maxContracts ?? 40;

    const lines: string[] = [];
    const projectName = blueprint.project?.name || 'Application';
    const projectDesc = blueprint.project?.description || 'Modernized software application';
    const domain = blueprint.project?.domain || 'desktop_utility';
    const targetStack = blueprint.project?.targetStack || this.resolveDefaultStack(domain);

    lines.push(`# Reverse-Engineered Ground Truth Context`);
    lines.push(`**Project:** ${projectName}`);
    lines.push(`**Declared Description:** ${projectDesc}`);
    lines.push(`**Classified Domain:** ${domain}`);
    lines.push(`**Target Stack:** ${targetStack.frontend} / ${targetStack.backend} / ${targetStack.database}`);

    // Binary Identity Verification
    const identityCheck = verifyBinaryIdentity(projectName, blueprint.evidence || []);
    if (identityCheck.isMismatch) {
      lines.push(`\n> [!WARNING]`);
      lines.push(`> Authentic Binary Identity Discrepancy: declared "${projectName}", empirical package is "${identityCheck.detectedPackageId}" (${identityCheck.detectedBinaryName}). Prioritize empirical binary evidence.`);
    }

    // Architecture Components
    lines.push(`\n## 1. Verified Architecture Components`);
    for (const comp of blueprint.architecture || []) {
      lines.push(`- **${comp.name}** (${comp.type}) [${comp.epistemicStatus}]: ${comp.responsibility} (Tech: ${comp.technology})`);
    }

    // Observed IPC Channels & APIs
    lines.push(`\n## 2. API Contracts & IPC Channels`);
    const contracts = (blueprint.apiContracts || []).slice(0, maxContracts);
    for (const c of contracts) {
      lines.push(`- \`${c.method} ${c.path}\` [${c.epistemicStatus}]: ${c.summary}`);
    }
    if ((blueprint.apiContracts || []).length > maxContracts) {
      lines.push(`  *(and ${(blueprint.apiContracts || []).length - maxContracts} additional contracts summarized)*`);
    }

    // Key Empirical Findings (Demangled Classes, Library Bindings, Strings)
    lines.push(`\n## 3. Empirical Binary Findings & Native Symbols`);
    const findings = (blueprint.findings || []).slice(0, maxFindings);
    for (const f of findings) {
      lines.push(`- [${f.epistemicStatus}] **${f.title}** (${f.category}): ${f.statement}`);
    }
    if ((blueprint.findings || []).length > maxFindings) {
      lines.push(`  *(and ${(blueprint.findings || []).length - maxFindings} additional native signals summarized)*`);
    }

    // Requirements & Features
    lines.push(`\n## 4. Key Core Requirements`);
    for (const req of (blueprint.requirements || []).slice(0, 15)) {
      lines.push(`- [${req.priority}] ${req.title}: ${req.statement}`);
    }

    return lines.join('\n');
  }

  private resolveDefaultStack(domain: string): { frontend: string; backend: string; database: string; language: string } {
    switch (domain) {
      case 'web_saas':
      case 'web_application':
      case 'cloud_service':
        return {
          frontend: 'React + Vite',
          backend: 'NestJS / Modular Node.js',
          database: 'PostgreSQL',
          language: 'TypeScript'
        };
      case 'mobile_app':
      case 'android_app':
      case 'ios_app':
        return {
          frontend: 'React Native / Flutter',
          backend: 'Node.js REST / GraphQL',
          database: 'SQLite / Realm',
          language: 'TypeScript'
        };
      case 'cli_tool':
      case 'system_utility':
        return {
          frontend: 'CLI (Commander / Typer)',
          backend: 'Go / Python / Node.js Engine',
          database: 'Local File / Embedded KV',
          language: 'TypeScript / Go'
        };
      case 'desktop_utility':
      case 'desktop_app':
      default:
        return {
          frontend: 'React + Electron',
          backend: 'Node.js IPC',
          database: 'SQLite',
          language: 'TypeScript'
        };
    }
  }
}
