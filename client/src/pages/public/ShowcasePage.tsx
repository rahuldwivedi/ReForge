import React, { useState, useEffect } from 'react';
import { api, type PublicBlueprintSummary } from '../../services/api.ts';
import { MarkdownViewer } from '../../components/MarkdownViewer.tsx';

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

export const ShowcasePage: React.FC = () => {
  const [blueprints, setBlueprints] = useState<PublicBlueprintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('all');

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
      setLoading(true);
      const res = await api.listPublicBlueprints();
      if (res.blueprints && res.blueprints.length > 0) {
        setBlueprints(res.blueprints);
      } else {
        setBlueprints(FALLBACK_BLUEPRINTS);
      }
    } catch {
      setBlueprints(FALLBACK_BLUEPRINTS);
    } finally {
      setLoading(false);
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
        setDocumentList(res.documents);
        if (res.documents.length > 0) {
          setSelectedDocPath(res.documents[0]);
          const doc = await api.getPublicBlueprintDocument(proj.projectId, res.documents[0]);
          setDocumentContent(doc.content);
        }
      }
    } catch (err: any) {
      setDocumentContent(`# Error Loading Document\n\nCould not load blueprint document: ${err.message}`);
    } finally {
      setLoadingDoc(false);
    }
  }

  async function handleSelectDocument(path: string) {
    if (!viewingProject) return;
    setSelectedDocPath(path);
    setLoadingDoc(true);

    try {
      if (viewingProject.projectId.startsWith('demo-')) {
        setDocumentContent(generateSyntheticMarkdown(viewingProject, path));
      } else {
        const doc = await api.getPublicBlueprintDocument(viewingProject.projectId, path);
        setDocumentContent(doc.content);
      }
    } catch (err: any) {
      setDocumentContent(`# Error Loading Document\n\n${err.message}`);
    } finally {
      setLoadingDoc(false);
    }
  }

  async function handleDownloadZip(proj: PublicBlueprintSummary) {
    setDownloadingZip(true);
    try {
      if (proj.projectId.startsWith('demo-')) {
        const demoBlob = new Blob([
          `ReForge Blueprint Package Export: ${proj.name}\nGenerated: ${proj.generatedAt}\n\nIncludes complete architecture, PRD, and first prompt.`
        ], { type: 'text/plain' });
        const url = window.URL.createObjectURL(demoBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `blueprint-${proj.slug || 'demo'}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const blob = await api.downloadPublicBlueprintZip(proj.projectId);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `blueprint-${proj.slug || proj.projectId}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err: any) {
      alert(`Could not download blueprint export package: ${err.message}`);
    } finally {
      setDownloadingZip(false);
    }
  }

  function generateSyntheticMarkdown(proj: PublicBlueprintSummary, docPath: string): string {
    return `# ${proj.name} — ${docPath}

> **Epistemic Provenance:** Grounded on ${proj.observedCount} observed findings and ${proj.findingsCount} total extracted AST signals.

## Executive Architectural Summary
This blueprint provides modern clean-room re-implementation instructions for **${proj.name}**.

- **Intended Modernization:** \`${proj.intendedUse || 'authorized_modernization'}\`
- **Source Application Format:** \`${proj.sourceFormat || 'binary'}\`
- **Revision:** \`${proj.revision || 1}\`

### Modern Target Tech Stack
- **Frontend:** \`${proj.targetStack?.frontend || 'React + Vite (TypeScript)'}\`
- **Backend:** \`${proj.targetStack?.backend || 'NestJS (Node.js)'}\`
- **Database:** \`${proj.targetStack?.database || 'PostgreSQL'}\`

### Phased Roadmap
1. **Phase 1: Foundation & Safe Intake** — Scaffold project repository and setup contracts.
2. **Phase 2: Core Domain Logic** — Re-implement verified business capabilities.
3. **Phase 3: Database & API Endpoints** — Clean-room PostgreSQL tables and REST contracts.
4. **Phase 4: Agent Task Handoff** — Autonomous execution with verified test suites.
`;
  }

  const filteredBlueprints = blueprints.filter((b) => {
    const matchesSearch =
      b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (b.sourceFormat && b.sourceFormat.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesFormat = formatFilter === 'all' || b.sourceFormat === formatFilter;
    return matchesSearch && matchesFormat;
  });

  return (
    <div style={{ padding: '3.5rem 1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.35rem 0.85rem',
            borderRadius: '9999px',
            backgroundColor: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            color: '#38bdf8',
            fontSize: '0.8rem',
            fontWeight: 600,
            marginBottom: '1.25rem',
            textTransform: 'uppercase'
          }}
        >
          <span>🌐 Public Blueprint Showcase</span>
        </div>
        <h1 style={{ fontSize: '2.5rem', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: '1rem' }}>
          Explore Community Modernization Blueprints
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '640px', margin: '0 auto', fontSize: '1.1rem' }}>
          Browse verified reverse-engineered architectures, inspect full document trees in Markdown, and download agent-ready ZIP packages.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
          marginBottom: '2.5rem',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <div style={{ flex: 1, minWidth: '280px' }}>
          <input
            type="text"
            className="form-control"
            placeholder="Search blueprints by application name, description, or format..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ padding: '0.65rem 1rem', fontSize: '0.95rem' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Format:</span>
          <select
            className="form-control"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            style={{ width: 'auto', minWidth: '160px', padding: '0.55rem 0.85rem' }}
          >
            <option value="all">All Formats</option>
            <option value="android_apk">Android APK</option>
            <option value="electron_asar">Electron ASAR</option>
            <option value="windows_pe">Windows PE</option>
            <option value="java_jar">Java JAR</option>
            <option value="debian_package">Linux Debian</option>
            <option value="macos_dmg">macOS DMG</option>
          </select>
        </div>
      </div>

      {/* Project Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
          Loading blueprints...
        </div>
      ) : filteredBlueprints.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3.5rem' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔍</div>
          <h3>No blueprints match your filter</h3>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
            Try adjusting your search query or format filter.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1.5rem', marginBottom: '4rem' }}>
          {filteredBlueprints.map((p) => (
            <div
              key={p.projectId}
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                padding: '1.5rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, lineHeight: 1.3 }}>
                  {p.name}
                </h3>
                <span
                  style={{
                    backgroundColor: 'rgba(56, 189, 248, 0.15)',
                    color: '#38bdf8',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '6px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    textTransform: 'uppercase'
                  }}
                >
                  {p.sourceFormat || 'binary'}
                </span>
              </div>

              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.5, marginBottom: '1.25rem', flex: 1 }}>
                {p.description}
              </p>

              {/* Stats row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '0.5rem',
                  padding: '0.75rem',
                  backgroundColor: 'rgba(15, 23, 42, 0.5)',
                  borderRadius: '6px',
                  marginBottom: '1.25rem',
                  textAlign: 'center'
                }}
              >
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Findings</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#38bdf8' }}>{p.findingsCount}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Features</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#10b981' }}>{p.featuresCount}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Tasks</div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#a855f7' }}>{p.tasksCount}</div>
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  className="btn btn-primary"
                  onClick={() => handleOpenDocumentViewer(p)}
                  style={{ flex: 1, padding: '0.45rem' }}
                >
                  📖 Inspect Docs
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => handleDownloadZip(p)}
                  style={{ padding: '0.45rem 0.75rem' }}
                  title="Download Blueprint Export Package"
                >
                  📦 ZIP
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Document Viewer Modal */}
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
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: 'rgba(15, 23, 42, 0.8)'
              }}
            >
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  {viewingProject.name} — Blueprint Viewer
                </h3>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Target Stack: {viewingProject.targetStack?.frontend} / {viewingProject.targetStack?.backend}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button
                  className="btn btn-primary"
                  onClick={() => handleDownloadZip(viewingProject)}
                  disabled={downloadingZip}
                  style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
                >
                  {downloadingZip ? 'Downloading...' : '⬇️ Download ZIP'}
                </button>
                <button
                  style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.25rem', cursor: 'pointer' }}
                  onClick={() => setViewingProject(null)}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body: Left Document Tree + Right Markdown Content */}
            <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
              {/* Document Tree Sidebar */}
              <div
                style={{
                  width: '280px',
                  borderRight: '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: 'rgba(15, 23, 42, 0.5)',
                  overflowY: 'auto',
                  padding: '1rem 0.5rem'
                }}
              >
                <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, padding: '0 0.5rem 0.5rem 0.5rem' }}>
                  Blueprint Documents ({documentList.length})
                </div>
                {documentList.map((doc) => {
                  const isSelected = doc === selectedDocPath;
                  return (
                    <button
                      key={doc}
                      onClick={() => handleSelectDocument(doc)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '6px',
                        border: 'none',
                        backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                        color: isSelected ? '#38bdf8' : 'var(--text-secondary)',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        fontFamily: 'monospace',
                        display: 'block',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginBottom: '0.2rem'
                      }}
                    >
                      📄 {doc}
                    </button>
                  );
                })}
              </div>

              {/* Markdown Content Pane */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', backgroundColor: '#0f172a' }}>
                {loadingDoc ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
                    Loading document content...
                  </div>
                ) : (
                  <MarkdownViewer content={documentContent} />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
