import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FormatIcon } from '../../components/FormatIcon.tsx';

interface FormatDetail {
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

const FORMAT_CATALOG: FormatDetail[] = [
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

export const FormatsPage: React.FC = () => {
  const [selectedFormat, setSelectedFormat] = useState<FormatDetail>(FORMAT_CATALOG[0]);

  return (
    <div style={{ padding: '3.5rem 1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ textAlign: 'center', marginBottom: '3.5rem' }}>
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
          <span>📦 Supported Formats</span>
        </div>
        <h1
          style={{
            fontSize: '2.5rem',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            marginBottom: '1rem'
          }}
        >
          10-Format Multi-Platform Binary & Package Intake
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '680px', margin: '0 auto', fontSize: '1.1rem' }}>
          Inspect native mobile apps, desktop binaries, web bundles, and container archives with static zero-execution safety and automatic architecture translation.
        </p>
      </div>

      {/* Format Selector Pills */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          justifyContent: 'center',
          marginBottom: '2.5rem'
        }}
      >
        {FORMAT_CATALOG.map((f) => {
          const isSelected = f.id === selectedFormat.id;
          return (
            <button
              key={f.id}
              onClick={() => setSelectedFormat(f)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 1rem',
                borderRadius: '8px',
                fontSize: '0.875rem',
                fontWeight: isSelected ? 700 : 500,
                backgroundColor: isSelected ? `${f.color}25` : 'var(--bg-secondary)',
                border: isSelected ? `2px solid ${f.color}` : '1px solid rgba(255, 255, 255, 0.08)',
                color: isSelected ? f.color : 'var(--text-secondary)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <FormatIcon format={f.id} size={18} />
              <span>{f.name}</span>
              <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>({f.ext})</span>
            </button>
          );
        })}
      </div>

      {/* Selected Format Detail Card */}
      <div
        className="card"
        style={{
          padding: '2.5rem',
          backgroundColor: 'var(--bg-secondary)',
          border: `1px solid ${selectedFormat.color}40`,
          borderRadius: '16px',
          boxShadow: `0 20px 40px ${selectedFormat.color}15`,
          marginBottom: '3.5rem'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255, 255, 255, 0.05)', padding: '0.6rem', borderRadius: '12px' }}>
              <FormatIcon format={selectedFormat.id} size={38} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <h2 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0 }}>
                  {selectedFormat.name}
                </h2>
                <span
                  style={{
                    backgroundColor: `${selectedFormat.color}20`,
                    color: selectedFormat.color,
                    border: `1px solid ${selectedFormat.color}50`,
                    padding: '0.2rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700
                  }}
                >
                  {selectedFormat.ext}
                </span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Classification: {selectedFormat.tag} • Static Reverse Engineering with Zero Host Execution
              </div>
            </div>
          </div>

          <Link
            to="/register"
            className="btn btn-primary"
            style={{
              backgroundColor: selectedFormat.color,
              borderColor: selectedFormat.color,
              color: '#0f172a',
              padding: '0.55rem 1.25rem',
              textDecoration: 'none',
              fontWeight: 700
            }}
          >
            Upload {selectedFormat.ext} in Console →
          </Link>
        </div>

        {/* Signals & Sample Extraction */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          {/* Signals */}
          <div style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', padding: '1.25rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, marginBottom: '0.75rem' }}>
              Extracted AST & Semantic Signals
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {selectedFormat.astSignals.map((sig, idx) => (
                <li key={idx} style={{ fontSize: '0.85rem', color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ color: selectedFormat.color }}>•</span>
                  <span>{sig}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Sample Empirical Extraction */}
          <div style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', padding: '1.25rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, marginBottom: '0.75rem' }}>
              Empirical Extraction Fingerprint
            </div>
            <div
              style={{
                fontFamily: 'monospace',
                fontSize: '0.85rem',
                color: '#38bdf8',
                backgroundColor: '#0a0f1d',
                padding: '0.75rem',
                borderRadius: '6px',
                border: '1px solid rgba(56, 189, 248, 0.2)',
                lineHeight: 1.5
              }}
            >
              {selectedFormat.sampleExtraction}
            </div>
          </div>
        </div>

        {/* Target Modernization Recommendation */}
        <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '1.5rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, marginBottom: '1rem' }}>
            Recommended Clean-Room Modern Target Stack
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', backgroundColor: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Target Frontend</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.2rem' }}>
                {selectedFormat.recommendedStack.frontend}
              </div>
            </div>
            <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', backgroundColor: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Target Backend</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.2rem' }}>
                {selectedFormat.recommendedStack.backend}
              </div>
            </div>
            <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', backgroundColor: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Target Database</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.2rem' }}>
                {selectedFormat.recommendedStack.database}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
