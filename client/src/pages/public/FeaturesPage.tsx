import React from 'react';
import { Link } from 'react-router-dom';

export const FeaturesPage: React.FC = () => {
  const pillars = [
    {
      num: '01',
      title: 'Zero-Execution Safe Intake & Archive Inspection',
      badge: 'Security Invariant',
      desc: 'All submitted binaries, archives, and bundles are treated strictly as untrusted data. ReForge inspects magic bytes (APK, JAR, PE/COFF, ASAR, DEB, DMG) with zero-execution boundaries—preventing decompression bombs, path traversal attacks, and malicious installer scripts from ever executing on the host or inside API containers.',
      highlights: [
        'Content-addressed storage (CAS) with SHA-256 fingerprinting',
        'Strict path traversal prevention (rejects null bytes, leading slashes, "..")',
        'Safe uncompressed ratio limits & bounded memory scratch workers'
      ],
      icon: '🛡️',
      color: '#06b6d4'
    },
    {
      num: '02',
      title: 'REA Inspection Engine & Epistemic Evidence Normalization',
      badge: 'Epistemic Rigor',
      desc: 'Static reverse engineering powered by REA extracts concrete syntactic and semantic facts into canonical Zod contracts. Every finding is strictly classified under epistemically honest categories: Observed (grounded by evidence ID and source file locators), Inferred (with confidence and rationale), or Unknown (runtime reachability boundary).',
      highlights: [
        'Zod canonical EvidenceRecord and Finding schemas',
        'AXML StringPool, Dex class hierarchy, Win32 imports & Cocoa plist extraction',
        'Human reviewer gate: Accept, Flag, or Reject findings before blueprinting'
      ],
      icon: '🔬',
      color: '#10b981'
    },
    {
      num: '03',
      title: 'Dual-Perspective AI Modernization & Architecture Synthesis',
      badge: 'Intelligent Synthesis',
      desc: 'Intelligent multi-provider AI engine auto-detects NVIDIA NIM, OpenAI, Anthropic, Gemini, Groq, OpenRouter, or local Ollama. Triages business signals from OS noise to produce dual-perspective specifications: executive Human Overviews for product stakeholders and precise Agent Specifications for automated coding agents.',
      highlights: [
        'Universal key auto-detection with exponential backoff & retry cascade',
        'Stage 0 Binary Identity Verification prevents title hallucination',
        'Zero secret leakage invariants scrubbing credentials & API keys'
      ],
      icon: '🧠',
      color: '#818cf8'
    },
    {
      num: '04',
      title: 'Autonomous Coding Agent Handoff & 10/10 Gold Standard Blueprints',
      badge: 'Agent Ready',
      desc: 'Generates comprehensive, complete architectural blueprints formatted specifically for autonomous coding agents (Claude Code, OpenAI Codex, Cursor, Antigravity). Delivers pinned dependency matrices, complete PostgreSQL DDLs, Mermaid sequence & ER diagrams, and ordered phase-by-phase implementation tasks.',
      highlights: [
        'Complete repository scaffolding tree & copy-pasteable FIRST-PROMPT.md',
        'Streaming ZIP export packages ready for automated agents',
        'Granular phased roadmap (P1 Foundation to P6 Polishing) with exit criteria'
      ],
      icon: '🚀',
      color: '#f59e0b'
    }
  ];

  return (
    <div style={{ padding: '3.5rem 1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Hero Section */}
      <div style={{ textAlign: 'center', marginBottom: '4rem' }}>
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
            textTransform: 'uppercase',
            letterSpacing: '0.05em'
          }}
        >
          <span>⚡ Platform Capabilities</span>
        </div>
        <h1
          style={{
            fontSize: '2.75rem',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            marginBottom: '1rem',
            lineHeight: 1.2
          }}
        >
          Engineered for Rigorous Software Modernization
        </h1>
        <p
          style={{
            fontSize: '1.125rem',
            color: 'var(--text-secondary)',
            maxWidth: '740px',
            margin: '0 auto',
            lineHeight: 1.6
          }}
        >
          ReForge bridges the chasm between opaque legacy compiled software and modern, production-grade cloud architectures through automated evidence extraction and autonomous coding agent handoff.
        </p>
      </div>

      {/* 4 Core Pillars Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(520px, 1fr))', gap: '2rem', marginBottom: '4rem' }}>
        {pillars.map((p) => (
          <div
            key={p.num}
            className="card"
            style={{
              padding: '2rem',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '12px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '2rem' }}>{p.icon}</span>
                <span
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    color: p.color,
                    letterSpacing: '-0.02em'
                  }}
                >
                  {p.num}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '0.25rem 0.65rem',
                  borderRadius: '9999px',
                  backgroundColor: `${p.color}20`,
                  color: p.color,
                  border: `1px solid ${p.color}40`
                }}
              >
                {p.badge}
              </span>
            </div>

            <h3 style={{ fontSize: '1.35rem', fontWeight: 700, marginBottom: '0.75rem', lineHeight: 1.3 }}>
              {p.title}
            </h3>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem', lineHeight: 1.6, marginBottom: '1.5rem', flex: 1 }}>
              {p.desc}
            </p>

            <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, marginBottom: '0.5rem' }}>
                Key Technical Guarantees
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {p.highlights.map((h, i) => (
                  <li key={i} style={{ fontSize: '0.85rem', color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ color: p.color }}>✓</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      {/* CTA Banner */}
      <div
        className="card"
        style={{
          textAlign: 'center',
          padding: '3rem 2rem',
          backgroundColor: '#0a0f1d',
          border: '1px solid rgba(56, 189, 248, 0.25)',
          borderRadius: '16px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)'
        }}
      >
        <h2 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.75rem' }}>
          Ready to Modernize Your Application Stack?
        </h2>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto 1.75rem auto', fontSize: '1rem' }}>
          Explore our supported formats or jump directly into the developer console to analyze your first authorized binary.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <Link to="/formats" className="btn btn-secondary" style={{ padding: '0.6rem 1.5rem', textDecoration: 'none' }}>
            Inspect Supported Formats
          </Link>
          <Link to="/register" className="btn btn-primary" style={{ padding: '0.6rem 1.75rem', textDecoration: 'none' }}>
            Get Started Free →
          </Link>
        </div>
      </div>
    </div>
  );
};
