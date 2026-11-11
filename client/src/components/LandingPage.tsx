import { useState, useEffect } from 'react';
import { api, type PublicBlueprintSummary } from '../services/api.ts';
import { MarkdownViewer } from './MarkdownViewer.tsx';
import { FormatIcon } from './FormatIcon.tsx';

interface LandingPageProps {
  onLaunchConsole: () => void;
  onSignIn?: () => void;
  isAuthenticated?: boolean;
  hideHeader?: boolean;
  hideFooter?: boolean;
}

interface FormatInfo {
  id: string;
  name: string;
  ext: string;
  tag: string;
  color: string;
  icon: string;
  astSignals: string[];
  sampleExtraction: string;
  recommendedStack: {
    frontend: string;
    backend: string;
    database: string;
  };
}

const SUPPORTED_FORMATS: FormatInfo[] = [
  {
    id: 'android_apk',
    name: 'Android APK',
    ext: '.apk',
    tag: 'Mobile App',
    color: '#10b981',
    icon: '📱',
    astSignals: [
      'AXML StringPool Extraction',
      'Dex Bytecode Class Hierarchy',
      'AndroidManifest Permissions & Intents',
      'Activity / Service / Broadcast Components'
    ],
    sampleExtraction: 'Package: com.nainitaal.pizza • SDK 34 • 88 StringPool Resources • 14 Components • SQLite Database helper',
    recommendedStack: {
      frontend: 'React + Vite (TypeScript)',
      backend: 'NestJS (Node.js)',
      database: 'PostgreSQL'
    }
  },
  {
    id: 'electron_asar',
    name: 'Electron ASAR',
    ext: '.asar',
    tag: 'Desktop App',
    color: '#06b6d4',
    icon: '⚡',
    astSignals: [
      'Chromium IPC Channels & WebContents',
      'Main & Renderer Process AST',
      'Node Integration & Context Isolation',
      'Embedded Package JSON Manifests'
    ],
    sampleExtraction: 'IPC: ipcMain.handle("data:fetch") • Chromium 128 • Preload Context Bridge • 24 Semantic AST Nodes',
    recommendedStack: {
      frontend: 'React + Tailwind (TypeScript)',
      backend: 'Node.js Express / NestJS',
      database: 'PostgreSQL / Prisma'
    }
  },
  {
    id: 'windows_pe',
    name: 'Windows PE / COFF',
    ext: '.exe',
    tag: 'Windows Desktop',
    color: '#3b82f6',
    icon: '🪟',
    astSignals: [
      'PE Section Headers (.text, .rdata, .data)',
      'Import Directory Tables (Kernel32, User32, Advapi32)',
      'Inno Setup & NSIS Installer Signatures',
      'Win32 API Dynamic Call Extraction'
    ],
    sampleExtraction: 'PE32+ • 8 Sections • 84 Imported Win32 APIs • Inno Setup 6 Header • GDI & Winsock Calls',
    recommendedStack: {
      frontend: 'C# (.NET 8 / WinUI 3) or Web App',
      backend: 'ASP.NET Core or NestJS',
      database: 'SQLite or PostgreSQL'
    }
  },
  {
    id: 'java_jar',
    name: 'Java JAR Archive',
    ext: '.jar',
    tag: 'Enterprise Java',
    color: '#f59e0b',
    icon: '☕',
    astSignals: [
      'ZIP Class Constant Pool Inspection',
      'Spring Boot & JPA Entity Annotations',
      'Servlet & REST Controller Endpoints',
      'META-INF Manifest & Maven POM Hierarchy'
    ],
    sampleExtraction: 'Spring Boot 3.2 • 38 @Entity Classes • 14 @RestController Endpoints • HikariCP DataSource',
    recommendedStack: {
      frontend: 'Next.js or React + Vite',
      backend: 'Spring Boot 3 (Java 21) or Go',
      database: 'PostgreSQL'
    }
  },
  {
    id: 'debian_package',
    name: 'Linux Debian',
    ext: '.deb',
    tag: 'Linux Binary',
    color: '#ec4899',
    icon: '🐧',
    astSignals: [
      'Debian Control Archive (control.tar.xz)',
      'Maintainer Scripts (postinst, prerm)',
      'Systemd Unit Service Definitions',
      'ELF Dynamic Linker Dependencies'
    ],
    sampleExtraction: 'Package: libnet-service • Systemd daemon binding • glibc 2.38 dependency • POSIX socket bindings',
    recommendedStack: {
      frontend: 'Linux Native (GTK4 / Web)',
      backend: 'Rust or Modern Go',
      database: 'SQLite'
    }
  },
  {
    id: 'macos_dmg',
    name: 'macOS DMG / App',
    ext: '.dmg',
    tag: 'macOS Bundle',
    color: '#a855f7',
    icon: '🍎',
    astSignals: [
      'HFS+ / APFS Disk Image Header',
      'Mach-O Universal Binary Signatures',
      'Info.plist Bundle Configuration',
      'Native Framework & Cocoa Links'
    ],
    sampleExtraction: 'CFBundleIdentifier: com.reforge.desktop • ARM64/x86_64 Universal • Cocoa AppKit bindings',
    recommendedStack: {
      frontend: 'SwiftUI Native or React + Tauri',
      backend: 'Swift / Rust Engine',
      database: 'SwiftData / SQLite'
    }
  },
  {
    id: 'elf_binary',
    name: 'ELF Binary',
    ext: '.elf',
    tag: 'POSIX Executable',
    color: '#14b8a6',
    icon: '⚙️',
    astSignals: [
      'ELF Header & Program Headers',
      'Dynamic Symbol Tables (.dynsym)',
      'Shared Library Soname Extraction',
      'System Call & Socket Boundaries'
    ],
    sampleExtraction: 'ELF 64-bit LSB • libc.so.6 • libpthread.so.0 • 120 Exported Symbols',
    recommendedStack: {
      frontend: 'Web Management Console',
      backend: 'Rust / C++20 Service',
      database: 'Embedded RocksDB / SQLite'
    }
  },
  {
    id: 'javascript_bundle',
    name: 'JavaScript Bundle',
    ext: '.js',
    tag: 'Web Client',
    color: '#eab308',
    icon: '🌐',
    astSignals: [
      'Webpack / Rollup Chunk Hierarchy',
      'AST Semantic Expression Inspection',
      'REST & GraphQL Endpoint Calls',
      'Redux / Zustand State Model Extraction'
    ],
    sampleExtraction: 'Webpack 5 Bundle • 45 Chunk Modules • 28 API Routes • React 18 Virtual DOM Components',
    recommendedStack: {
      frontend: 'React 19 + TypeScript',
      backend: 'NestJS / Fastify',
      database: 'PostgreSQL'
    }
  },
  {
    id: 'zip_archive',
    name: 'ZIP Source Bundle',
    ext: '.zip',
    tag: 'Source Archive',
    color: '#6366f1',
    icon: '📦',
    astSignals: [
      'Hierarchical File System Traversal',
      'Configuration File Scanning',
      'Dependency Graph Resolution',
      'Multi-Language AST Discovery'
    ],
    sampleExtraction: 'Multi-layer source bundle • 182 Files • TypeScript & Python microservices • Dockerfile configs',
    recommendedStack: {
      frontend: 'Modern Monorepo Frontend',
      backend: 'Modular Monolith Service',
      database: 'PostgreSQL'
    }
  },
  {
    id: 'tar_archive',
    name: 'TAR POSIX Archive',
    ext: '.tar',
    tag: 'Unix Archive',
    color: '#84cc16',
    icon: '📁',
    astSignals: [
      'USTAR Header Parsing',
      'Unix Permission Bits & Modes',
      'Embedded Shell Scripts & Configs',
      'Distribution Layout Mapping'
    ],
    sampleExtraction: 'POSIX Tarball • 94 Assets • Nginx configuration • System initialization scripts',
    recommendedStack: {
      frontend: 'Cloud-Native Web Client',
      backend: 'Containerized Microservice',
      database: 'PostgreSQL / Redis'
    }
  }
];

const FALLBACK_BLUEPRINTS: PublicBlueprintSummary[] = [
  {
    projectId: 'demo-nainitaal-pizza',
    name: 'Nainitaal Pizza Chain Mobile Ordering App',
    slug: 'nainitaal-pizza-chain-mobile-app',
    description: 'Reverse-engineered Android APK with 88 AXML StringPool resources, SQLite database helpers, and menu ordering flows converted into modern React + NestJS full-stack architecture.',
    intendedUse: 'authorized_modernization',
    sourceFormat: 'android_apk',
    targetStack: {
      frontend: 'React + Vite (TypeScript)',
      backend: 'NestJS (Node.js)',
      database: 'PostgreSQL (Prisma)'
    },
    findingsCount: 88,
    observedCount: 87,
    inferredCount: 1,
    featuresCount: 6,
    tasksCount: 18,
    revision: 1,
    generatedAt: new Date(Date.now() - 3600000 * 4).toISOString()
  },
  {
    projectId: 'demo-cs2d-shooter',
    name: 'CS2D Legacy Multiplayer 2D Shooter Engine',
    slug: 'cs2d-legacy-multiplayer-engine',
    description: 'Windows 32-bit PE binary analyzed with Win32 API imports, GDI graphics routines, network protocol discovery, and transformed into a modern C++ / WebAssembly browser engine.',
    intendedUse: 'authorized_modernization',
    sourceFormat: 'windows_pe',
    targetStack: {
      frontend: 'React + Canvas / WebGL',
      backend: 'Node.js WebSocket Gateway',
      database: 'Redis + SQLite'
    },
    findingsCount: 105,
    observedCount: 104,
    inferredCount: 1,
    featuresCount: 8,
    tasksCount: 24,
    revision: 2,
    generatedAt: new Date(Date.now() - 3600000 * 24).toISOString()
  },
  {
    projectId: 'demo-enterprise-erp',
    name: 'Enterprise Inventory & Billing Desktop Suite',
    slug: 'enterprise-inventory-billing-suite',
    description: 'Electron ASAR desktop application reverse-engineered into modern cloud microservices with role-based access control, billing workflows, and automated invoice PDF generation.',
    intendedUse: 'authorized_modernization',
    sourceFormat: 'electron_asar',
    targetStack: {
      frontend: 'React + Tailwind CSS',
      backend: 'NestJS + BullMQ Queue',
      database: 'PostgreSQL'
    },
    findingsCount: 92,
    observedCount: 90,
    inferredCount: 2,
    featuresCount: 7,
    tasksCount: 21,
    revision: 1,
    generatedAt: new Date(Date.now() - 3600000 * 48).toISOString()
  }
];

export function LandingPage({
  onLaunchConsole,
  onSignIn,
  isAuthenticated = false,
  hideHeader = true,
  hideFooter = true
}: LandingPageProps) {
  const [blueprints, setBlueprints] = useState<PublicBlueprintSummary[]>([]);
  const [loadingBlueprints, setLoadingBlueprints] = useState(true);
  const [selectedFormat, setSelectedFormat] = useState<FormatInfo>(SUPPORTED_FORMATS[0]);

  // Document viewer modal states
  const [viewingProject, setViewingProject] = useState<PublicBlueprintSummary | null>(null);
  const [documentList, setDocumentList] = useState<string[]>([]);
  const [selectedDocPath, setSelectedDocPath] = useState<string>('');
  const [documentContent, setDocumentContent] = useState<string>('');
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  useEffect(() => {
    loadPublicBlueprints();
  }, []);

  async function loadPublicBlueprints() {
    try {
      setLoadingBlueprints(true);
      const res = await api.listPublicBlueprints();
      if (res.blueprints && res.blueprints.length > 0) {
        setBlueprints(res.blueprints);
      } else {
        setBlueprints(FALLBACK_BLUEPRINTS);
      }
    } catch (err) {
      console.warn('Could not load live public blueprints, using showcase fallback:', err);
      setBlueprints(FALLBACK_BLUEPRINTS);
    } finally {
      setLoadingBlueprints(false);
    }
  }

  async function handleOpenDocumentViewer(proj: PublicBlueprintSummary) {
    setViewingProject(proj);
    setDocumentList([]);
    setSelectedDocPath('');
    setDocumentContent('');
    setLoadingDoc(true);

    try {
      if (proj.projectId.startsWith('demo-')) {
        // Synthetic demo documents for preview
        const demoDocs = [
          '00-START-HERE/README.md',
          '01-ANALYSIS/SYSTEM-ARCHITECTURE.md',
          '02-ARCHITECTURE/PRD.md',
          '03-TASKS/FIRST-PROMPT.md',
          '03-TASKS/PHASES-AND-TASKS.md',
          '04-DATA-FLOW/DATA-FLOW.md',
          '05-TEST-STRATEGY/TEST-STRATEGY.md'
        ];
        setDocumentList(demoDocs);
        setSelectedDocPath(demoDocs[0]);
        setDocumentContent(generateSyntheticMarkdown(proj, demoDocs[0]));
      } else {
        const res = await api.getPublicBlueprintDocuments(proj.projectId);
        const docs = res.documents || [];
        setDocumentList(docs);
        const initialDoc = docs.find((d) => d.includes('README.md')) || docs[0] || 'README.md';
        setSelectedDocPath(initialDoc);
        const docRes = await api.getPublicBlueprintDocument(proj.projectId, initialDoc);
        setDocumentContent(docRes.content);
      }
    } catch (err: any) {
      console.error('Failed to open public document viewer:', err);
      setDocumentContent(`# Error Loading Blueprint Document\n\nCould not retrieve document: ${err.message}`);
    } finally {
      setLoadingDoc(false);
    }
  }

  async function handleSelectDocument(docPath: string) {
    if (!viewingProject) return;
    setSelectedDocPath(docPath);
    setLoadingDoc(true);

    try {
      if (viewingProject.projectId.startsWith('demo-')) {
        setDocumentContent(generateSyntheticMarkdown(viewingProject, docPath));
      } else {
        const docRes = await api.getPublicBlueprintDocument(viewingProject.projectId, docPath);
        setDocumentContent(docRes.content);
      }
    } catch (err: any) {
      setDocumentContent(`# Document Load Failure\n\nCould not load \`${docPath}\`: ${err.message}`);
    } finally {
      setLoadingDoc(false);
    }
  }

  async function handleDownloadBlueprintZip(proj: PublicBlueprintSummary) {
    setDownloadingZip(true);
    try {
      if (proj.projectId.startsWith('demo-')) {
        // Trigger simulated text blob download for synthetic showcase demo
        const zipName = `reforge-blueprint-${proj.slug}.zip`;
        const blob = new Blob([`ReForge Blueprint Package: ${proj.name}\nGenerated: ${proj.generatedAt}\n\nThis is a demonstration blueprint archive.`], { type: 'application/zip' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = zipName;
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        const blob = await api.downloadPublicBlueprintZip(proj.projectId);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reforge-blueprint-${proj.slug || 'export'}.zip`;
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      alert(`Download failed: ${err.message}`);
    } finally {
      setDownloadingZip(false);
    }
  }

  function generateSyntheticMarkdown(proj: PublicBlueprintSummary, docPath: string): string {
    const stack = proj.targetStack || { frontend: 'React + Vite', backend: 'NestJS', database: 'PostgreSQL' };
    if (docPath.includes('FIRST-PROMPT.md')) {
      return `# Coding Agent Kickoff Prompt: Modernizing ${proj.name}

> **Target Agent:** Claude Code, Codex, or Gemini CLI
> **Execution Directives:** Smallest correct, tested changes. Strictly adhere to evidence provenance.

## 1. Project Overview & Context
You are modernizing **${proj.name}** from reverse-engineered **${proj.sourceFormat || 'binary'}** signals into a production-grade **${stack.frontend}** and **${stack.backend}** application.

## 2. Pinned Technical Stack
- **Frontend:** \`${stack.frontend}\`
- **Backend:** \`${stack.backend}\`
- **Database:** \`${stack.database}\`

## 3. Scaffolding & Setup Commands
\`\`\`bash
# Initialize workspace
pnpm init
pnpm add ${(stack.backend || '').toLowerCase().includes('nest') ? '@nestjs/core @nestjs/common' : 'express'}
pnpm add -D vitest typescript @types/node
\`\`\`

## 4. Phase 1 Implementation Priorities
1. Establish database models and migrations according to \`02-ARCHITECTURE/DATABASE-DESIGN.md\`.
2. Implement core authentication and business logic services.
3. Write targeted unit and integration tests verifying all edge cases.`;
    }

    if (docPath.includes('SYSTEM-ARCHITECTURE.md') || docPath.includes('PRD.md')) {
      return `# Architectural Specification & PRD: ${proj.name}

## 1. Executive Summary
This document provides the high-fidelity target architecture for modernizing **${proj.name}**.

- **Source Application Format:** \`${proj.sourceFormat || 'binary'}\`
- **Total Deterministic Findings:** \`${proj.findingsCount}\` (\`${proj.observedCount}\` Observed, \`${proj.inferredCount}\` Inferred)
- **Target Architecture:** Modern Cloud-Native Microservices

\`\`\`mermaid
flowchart TD
    Client["${stack.frontend}"] --> Gateway["API Gateway / Reverse Proxy"]
    Gateway --> Backend["${stack.backend}"]
    Backend --> DB[("${stack.database}")]
    Backend --> Worker["Background Queue Worker"]
\`\`\`

## 2. Business Capability Clusters
The reverse-engineered AST findings have been classified into modular business capabilities:
- **CAP-0001:** Core Session Management & Identity
- **CAP-0002:** Data Ingestion & Transaction Processing
- **CAP-0003:** Analytics Telemetry & Audit Logs`;
    }

    return `# ${proj.name} — Blueprint Documentation

> **Status:** Published to Public Showcase  
> **Blueprint Revision:** v${proj.revision}  
> **Source Format:** \`${proj.sourceFormat || 'binary'}\`  
> **Generated:** ${proj.generatedAt ? new Date(proj.generatedAt).toLocaleString() : 'Recent'}

## About this Blueprint
This reverse-engineered blueprint was deterministically extracted from binary AST artifacts without host execution.

### Target Tech Stack
- **Frontend:** ${stack.frontend}
- **Backend:** ${stack.backend}
- **Database:** ${stack.database}

### Epistemic Classification Invariant
- **${proj.observedCount} Observed Findings:** Proven with concrete bytecode and section locators.
- **${proj.inferredCount} Inferred Findings:** Grounded hypotheses with strict confidence rationale.
- **Zero Host Execution:** All analysis conducted safely inside isolated worker sandboxes.`;
  }

  return (
    <div className="landing-page-root" style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* 1. Navigation Header (Shown only when not embedded in PublicLayout) */}
      {!hideHeader && (
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.85rem 2rem',
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1px solid rgba(56, 189, 248, 0.15)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', cursor: 'pointer' }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <img
              src="/reforge-icon.png"
              alt="ReForge Logo"
              style={{ width: '34px', height: '34px', borderRadius: '8px', boxShadow: '0 0 16px rgba(56, 189, 248, 0.35)' }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.02em', background: 'linear-gradient(90deg, #38bdf8, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                ReForge
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Binary-to-Blueprint AST Engine
              </div>
            </div>
          </div>

          <nav style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <a href="#showcase" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 500 }} className="landing-nav-link">
              Community Showcase
            </a>
            <a href="#formats" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 500 }} className="landing-nav-link">
              10 Formats
            </a>
            <a href="#pillars" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 500 }} className="landing-nav-link">
              Pillars
            </a>
            <div style={{ width: '1px', height: '20px', backgroundColor: 'var(--border)' }} />
            {isAuthenticated ? (
              <button className="btn btn-primary" onClick={onLaunchConsole} style={{ padding: '0.5rem 1.15rem' }}>
                🚀 Launch Workspace
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '0.65rem' }}>
                {onSignIn && (
                  <button className="btn btn-secondary" onClick={onSignIn} style={{ padding: '0.45rem 1rem' }}>
                    Sign In
                  </button>
                )}
                <button className="btn btn-primary" onClick={onLaunchConsole} style={{ padding: '0.45rem 1.15rem' }}>
                  🚀 Launch Console
                </button>
              </div>
            )}
          </nav>
        </header>
      )}

      {/* 2. Hero Section */}
      <section style={{ maxWidth: '1240px', margin: '0 auto', padding: '3.5rem 1.5rem 2rem 1.5rem', textAlign: 'center' }}>
        {/* Engine Readiness Pill */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.95rem', borderRadius: '9999px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.3)', marginBottom: '1.5rem' }}>
          <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22c55e', boxShadow: '0 0 8px #22c55e' }} />
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#38bdf8', letterSpacing: '0.04em' }}>
            v6.9 AST Engine Ready • Zero Host Execution Sandbox • 10 Binary Formats
          </span>
        </div>

        {/* Hero Headline */}
        <h1 style={{ fontSize: 'clamp(2.2rem, 5vw, 3.8rem)', fontWeight: 900, lineHeight: 1.12, letterSpacing: '-0.03em', maxWidth: '980px', margin: '0 auto 1.25rem auto' }}>
          Transform Legacy Binaries into{' '}
          <span style={{ background: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 50%, #c084fc 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            Modern Blueprint Architectures
          </span>
        </h1>

        {/* Subtitle */}
        <p style={{ fontSize: '1.15rem', color: 'var(--text-secondary)', maxWidth: '780px', margin: '0 auto 2.25rem auto', lineHeight: 1.6 }}>
          Ingest Android APKs, Electron ASARs, Windows EXEs, Java JARs, Linux DEBs, and macOS DMGs into clean, evidence-backed AST models. Generate complete development roadmaps, migration specs, and coding-agent prompts with intelligent AI.
        </p>

        {/* Action CTAs */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '3rem' }}>
          <button className="btn btn-primary" onClick={onLaunchConsole} style={{ fontSize: '1.05rem', padding: '0.75rem 1.75rem', borderRadius: '8px', boxShadow: '0 8px 24px rgba(56, 189, 248, 0.35)' }}>
            🚀 Launch Workspace
          </button>
          <a href="#showcase" className="btn btn-secondary" style={{ fontSize: '1.05rem', padding: '0.75rem 1.75rem', borderRadius: '8px', textDecoration: 'none' }}>
            🌐 Explore Public Showcase
          </a>
        </div>

        {/* Official 3D Isometric Anvil Banner */}
        <div
          style={{
            position: 'relative',
            maxWidth: '1120px',
            margin: '0 auto',
            borderRadius: '16px',
            overflow: 'hidden',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(56, 189, 248, 0.12)'
          }}
        >
          <img
            src="/reforge-banner.png"
            alt="ReForge Isometric Branding Banner"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          />
        </div>

        {/* Fast Metrics Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem', marginTop: '3.5rem', maxWidth: '1040px', margin: '3.5rem auto 0 auto' }}>
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center', borderColor: 'rgba(56, 189, 248, 0.2)' }}>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#38bdf8' }}>10 Formats</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>APK, ASAR, PE, JAR, DEB, DMG, ELF, JS, ZIP, TAR</div>
          </div>
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center', borderColor: 'rgba(34, 197, 94, 0.2)' }}>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#22c55e' }}>100% Safe</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>Zero host execution • Isolated worker sandboxes</div>
          </div>
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center', borderColor: 'rgba(129, 140, 248, 0.2)' }}>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#818cf8' }}>Epistemic</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>Observed provenance vs Inferred vs Unknown</div>
          </div>
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center', borderColor: 'rgba(236, 72, 153, 0.2)' }}>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#ec4899' }}>AI Ready</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>One-click FIRST-PROMPT.md for Claude, Codex, Gemini</div>
          </div>
        </div>
      </section>

      {/* 3. Interactive 10-Format Capability Explorer */}
      <section id="formats" style={{ maxWidth: '1240px', margin: '5rem auto', padding: '0 1.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Multi-Format Ingestion Engine
          </div>
          <h2 style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: '0.35rem' }}>
            Inspect & Extract 10 Binary Application Formats
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '640px', margin: '0.5rem auto 0 auto' }}>
            Select any supported format below to preview extracted deterministic AST signals, magic-byte security boundaries, and recommended modern architecture targets.
          </p>
        </div>

        {/* Format Selector Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'center', marginBottom: '2rem' }}>
          {SUPPORTED_FORMATS.map((fmt) => {
            const isSelected = selectedFormat.id === fmt.id;
            return (
              <button
                key={fmt.id}
                onClick={() => setSelectedFormat(fmt)}
                style={{
                  padding: '0.6rem 1.15rem',
                  borderRadius: '9999px',
                  border: isSelected ? `2px solid ${fmt.color}` : '1px solid var(--border)',
                  backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.12)' : 'var(--bg-secondary)',
                  color: isSelected ? '#fff' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  fontWeight: isSelected ? 700 : 500,
                  fontSize: '0.88rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <FormatIcon format={fmt.id} size={18} />
                <span>{fmt.name}</span>
                <span style={{ fontSize: '0.75rem', opacity: 0.7, padding: '0.1rem 0.4rem', borderRadius: '4px', background: 'rgba(255,255,255,0.08)' }}>
                  {fmt.ext}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Format Detail Card */}
        <div className="card" style={{ borderColor: selectedFormat.color, padding: '2rem', borderRadius: '12px', background: 'linear-gradient(180deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.95) 100%)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', padding: '0.6rem', borderRadius: '10px' }}>
                <FormatIcon format={selectedFormat.id} size={38} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fff' }}>
                  {selectedFormat.name} Architecture Extraction
                </h3>
                <div style={{ color: selectedFormat.color, fontSize: '0.85rem', fontWeight: 600 }}>
                  Extension: {selectedFormat.ext} • Category: {selectedFormat.tag}
                </div>
              </div>
            </div>
            <button className="btn btn-primary" onClick={onLaunchConsole} style={{ padding: '0.45rem 1rem' }}>
              Upload {selectedFormat.ext} Application →
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                🔍 Extracted AST Signals & Evidence
              </div>
              <ul style={{ listStyle: 'none', padding: 0 }}>
                {selectedFormat.astSignals.map((signal, idx) => (
                  <li key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', fontSize: '0.9rem' }}>
                    <span style={{ color: selectedFormat.color }}>✓</span>
                    <span>{signal}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                🚀 Recommended Modern Target Stack
              </div>
              <div style={{ background: 'var(--bg-primary)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.88rem' }}>
                <div style={{ marginBottom: '0.4rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Frontend: </span>
                  <strong style={{ color: '#38bdf8' }}>{selectedFormat.recommendedStack.frontend}</strong>
                </div>
                <div style={{ marginBottom: '0.4rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Backend: </span>
                  <strong style={{ color: '#818cf8' }}>{selectedFormat.recommendedStack.backend}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Database: </span>
                  <strong style={{ color: '#22c55e' }}>{selectedFormat.recommendedStack.database}</strong>
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                ⚡ Synthetic Telemetry Preview
              </div>
              <div style={{ background: 'var(--bg-primary)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)', fontFamily: 'monospace', fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.4 }}>
                {selectedFormat.sampleExtraction}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Core Architectural Pillars */}
      <section id="pillars" style={{ maxWidth: '1240px', margin: '5rem auto', padding: '0 1.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Engineering Invariants
          </div>
          <h2 style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: '0.35rem' }}>
            Four Core Architectural Pillars
          </h2>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem' }}>
          <div className="card" style={{ padding: '1.5rem', borderColor: 'rgba(56, 189, 248, 0.2)' }}>
            <div style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}>🛡️</div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Deterministic AST Engine
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Zero-host execution safety. Pure-TypeScript static extractors inspect binary files without executing code on the host, preventing remote code execution and container escapes.
            </p>
          </div>

          <div className="card" style={{ padding: '1.5rem', borderColor: 'rgba(34, 197, 94, 0.2)' }}>
            <div style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}>🔬</div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Strict Epistemic Rigor
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Every finding is tagged strictly <code>observed</code> (with verified byte locators), <code>inferred</code>, or <code>unknown</code>. No hallucinations; epistemic boundaries are always explicit.
            </p>
          </div>

          <div className="card" style={{ padding: '1.5rem', borderColor: 'rgba(129, 140, 248, 0.2)' }}>
            <div style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}>🧠</div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Universal AI Provider
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Zero-config detection for NVIDIA NIM, OpenAI, Anthropic, Gemini, Groq, and Ollama with automated candidate fallback cascade and 100% zero secret leakage.
            </p>
          </div>

          <div className="card" style={{ padding: '1.5rem', borderColor: 'rgba(236, 72, 153, 0.2)' }}>
            <div style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}>🤖</div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Autonomous Agent Handoff
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Automatically synthesizes <code>FIRST-PROMPT.md</code>, dual-perspective PRDs, and dependency-ordered task trackers tailored directly for Claude Code, Codex, and Gemini.
            </p>
          </div>
        </div>
      </section>

      {/* 5. Live Community Showcase Feed */}
      <section id="showcase" style={{ maxWidth: '1240px', margin: '5rem auto', padding: '0 1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Public Showcase
            </div>
            <h2 style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: '0.35rem' }}>
              Explore Community Published Blueprints
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              Browse reverse-engineered modern architectures, read rendered documentation, or download complete ZIP packages without authentication.
            </p>
          </div>
        </div>

        {/* Showcase Grid */}
        {loadingBlueprints ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            Loading community blueprints...
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1.5rem' }}>
          {blueprints.map((bp) => (
            <div
              key={bp.projectId}
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '1.5rem',
                border: '1px solid rgba(56, 189, 248, 0.2)',
                borderRadius: '12px',
                transition: 'transform 0.2s ease, border-color 0.2s ease'
              }}
            >
              <div>
                {/* Header Pills */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.65rem',
                      borderRadius: '9999px',
                      background: 'rgba(56, 189, 248, 0.12)',
                      color: '#38bdf8',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textTransform: 'uppercase'
                    }}
                  >
                    {bp.sourceFormat ? bp.sourceFormat.replace(/_/g, ' ') : 'Binary'}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Revision v{bp.revision}
                  </span>
                </div>

                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem', color: '#fff', lineHeight: 1.3 }}>
                  {bp.name}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.5, marginBottom: '1.25rem', minHeight: '3.6em' }}>
                  {bp.description || 'Reverse-engineered application blueprint with evidence-backed architectural documentation.'}
                </p>

                {/* Target Stack Pills */}
                {bp.targetStack && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '1.25rem' }}>
                    {bp.targetStack.frontend && (
                      <span className="badge" style={{ fontSize: '0.75rem', background: 'rgba(56, 189, 248, 0.08)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                        Frontend: {bp.targetStack.frontend}
                      </span>
                    )}
                    {bp.targetStack.backend && (
                      <span className="badge" style={{ fontSize: '0.75rem', background: 'rgba(129, 140, 248, 0.08)', color: '#818cf8', border: '1px solid rgba(129, 140, 248, 0.25)' }}>
                        Backend: {bp.targetStack.backend}
                      </span>
                    )}
                    {bp.targetStack.database && (
                      <span className="badge" style={{ fontSize: '0.75rem', background: 'rgba(34, 197, 94, 0.08)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
                        Database: {bp.targetStack.database}
                      </span>
                    )}
                  </div>
                )}

                {/* Metrics Bar */}
                <div style={{ display: 'flex', gap: '1rem', padding: '0.65rem 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', marginBottom: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <div>
                    <strong style={{ color: '#38bdf8' }}>{bp.findingsCount}</strong> Findings
                  </div>
                  <div>
                    <strong style={{ color: '#22c55e' }}>{bp.observedCount}</strong> Observed
                  </div>
                  {bp.featuresCount !== undefined && bp.featuresCount > 0 && (
                    <div>
                      <strong style={{ color: '#c084fc' }}>{bp.featuresCount}</strong> Epics
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <button
                  className="btn btn-secondary"
                  onClick={() => handleOpenDocumentViewer(bp)}
                  style={{ fontSize: '0.82rem', padding: '0.45rem 0.65rem' }}
                >
                  📖 Read Docs
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => handleDownloadBlueprintZip(bp)}
                  disabled={downloadingZip}
                  style={{ fontSize: '0.82rem', padding: '0.45rem 0.65rem' }}
                >
                  ⬇️ Download ZIP
                </button>
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* 6. Interactive Public Document Viewer Modal */}
      {viewingProject && (
        <div className="modal-backdrop" onClick={() => setViewingProject(null)}>
          <div
            className="modal"
            style={{
              maxWidth: '1100px',
              width: '95%',
              height: '85vh',
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              overflow: 'hidden',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1rem 1.5rem',
                borderBottom: '1px solid var(--border)',
                backgroundColor: 'rgba(15, 23, 42, 0.7)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.3rem' }}>📐</span>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                    {viewingProject.name}
                  </h3>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Public Documentation Viewer • v{viewingProject.revision}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => handleDownloadBlueprintZip(viewingProject)}
                  disabled={downloadingZip}
                >
                  ⬇️ Download Blueprint ZIP
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setViewingProject(null)}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            {/* Modal Split View */}
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
              {/* Document Tree Sidebar */}
              <div
                style={{
                  width: '280px',
                  borderRight: '1px solid var(--border)',
                  backgroundColor: 'rgba(15, 23, 42, 0.4)',
                  padding: '1rem 0.75rem',
                  overflowY: 'auto'
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '0.75rem', paddingLeft: '0.5rem' }}>
                  Generated Documents
                </div>
                {documentList.map((docPath) => {
                  const isSelected = selectedDocPath === docPath;
                  const basename = docPath.split('/').pop() || docPath;
                  return (
                    <button
                      key={docPath}
                      onClick={() => handleSelectDocument(docPath)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.45rem 0.65rem',
                        borderRadius: '6px',
                        border: 'none',
                        background: isSelected ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                        color: isSelected ? '#38bdf8' : 'var(--text-secondary)',
                        fontWeight: isSelected ? 600 : 400,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        marginBottom: '0.2rem'
                      }}
                    >
                      <span>📄</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {basename}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Rendered Document Viewer Content */}
              <div style={{ flex: 1, padding: '1.25rem', overflowY: 'auto', backgroundColor: 'var(--bg-primary)' }}>
                {loadingDoc ? (
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-secondary)' }}>
                    Loading document content...
                  </div>
                ) : (
                  <MarkdownViewer
                    content={documentContent}
                    docPath={selectedDocPath}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. Footer (Shown only when not embedded in PublicLayout) */}
      {!hideFooter && (
        <footer style={{ borderTop: '1px solid var(--border)', padding: '2.5rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
          <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <img src="/reforge-icon.png" alt="ReForge" style={{ width: '20px', height: '20px', borderRadius: '4px' }} />
              <strong>ReForge</strong> — Deterministic Binary-to-Blueprint Engine
            </div>
            <div>
              Built with zero host execution boundaries • Pinned AST evidence • All rights reserved
            </div>
            <button className="btn btn-secondary btn-sm" onClick={onLaunchConsole}>
              Console View →
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
