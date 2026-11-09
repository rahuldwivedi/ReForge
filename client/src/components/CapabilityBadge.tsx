import { useEffect, useState } from 'react';
import { api, type Capabilities } from '../services/api.ts';

const FORMAT_CONFIG: Record<string, { label: string; tag: string; bg: string; color: string; border: string }> = {
  javascript_bundle: { label: 'JS', tag: 'JS/Node', bg: 'rgba(234, 179, 8, 0.12)', color: '#facc15', border: 'rgba(234, 179, 8, 0.3)' },
  electron_asar: { label: 'ASAR', tag: 'Electron', bg: 'rgba(6, 182, 212, 0.12)', color: '#22d3ee', border: 'rgba(6, 182, 212, 0.3)' },
  zip_archive: { label: 'ZIP', tag: 'Archive', bg: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' },
  tar_archive: { label: 'TAR', tag: 'Archive', bg: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' },
  android_apk: { label: 'APK', tag: 'Android', bg: 'rgba(16, 185, 129, 0.12)', color: '#34d399', border: 'rgba(16, 185, 129, 0.3)' },
  java_jar: { label: 'JAR', tag: 'Java', bg: 'rgba(249, 115, 22, 0.12)', color: '#fb923c', border: 'rgba(249, 115, 22, 0.3)' },
  windows_pe: { label: 'EXE', tag: 'Windows', bg: 'rgba(14, 165, 233, 0.12)', color: '#38bdf8', border: 'rgba(14, 165, 233, 0.3)' },
  debian_package: { label: 'DEB', tag: 'Debian', bg: 'rgba(244, 63, 94, 0.12)', color: '#fb7185', border: 'rgba(244, 63, 94, 0.3)' },
  macos_dmg: { label: 'DMG', tag: 'macOS', bg: 'rgba(168, 85, 247, 0.12)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.3)' },
  macos_app_bundle: { label: 'APP', tag: 'macOS', bg: 'rgba(168, 85, 247, 0.12)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.3)' },
  native_binary: { label: 'ELF/BIN', tag: 'Native', bg: 'rgba(100, 116, 139, 0.12)', color: '#94a3b8', border: 'rgba(100, 116, 139, 0.3)' }
};

export function CapabilityBadge() {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);

  useEffect(() => {
    api.getCapabilities()
      .then(setCapabilities)
      .catch((err) => console.warn('Could not load capabilities:', err));
  }, []);

  if (!capabilities) {
    return (
      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
        Loading engine capabilities...
      </div>
    );
  }

  return (
    <div style={{
      backgroundColor: 'rgba(30, 41, 59, 0.7)',
      border: '1px solid var(--border)',
      borderRadius: '8px',
      padding: '0.75rem 1rem',
      marginBottom: '1.5rem',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '1rem',
      alignItems: 'center',
      justifyContent: 'space-between',
      fontSize: '0.8125rem'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, color: 'var(--accent)' }}>
          ⚡ {capabilities.engine} Engine v{capabilities.engineVersion}
        </span>
        <span style={{
          backgroundColor: capabilities.systemStatus.redisConnected ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
          color: capabilities.systemStatus.redisConnected ? '#34d399' : '#f87171',
          padding: '2px 8px',
          borderRadius: '4px',
          fontSize: '0.75rem'
        }}>
          Redis {capabilities.systemStatus.redisConnected ? 'Ready' : 'Offline'}
        </span>
        <span style={{
          backgroundColor: 'rgba(59, 130, 246, 0.15)',
          color: '#60a5fa',
          padding: '2px 8px',
          borderRadius: '4px',
          fontSize: '0.75rem'
        }}>
          Isolation: {capabilities.systemStatus.isolationMode}
        </span>
        {capabilities.aiProvider?.available ? (
          <span
            title={
              capabilities.aiProvider.modelSource === 'fallback_cascade'
                ? `⚡ Active: ${capabilities.aiProvider.model} (auto-selected via fallback cascade)`
                : `Connected to ${capabilities.aiProvider.providerName} (${capabilities.aiProvider.model})`
            }
            style={{
              backgroundColor: capabilities.aiProvider.modelSource === 'fallback_cascade' ? 'rgba(234, 179, 8, 0.15)' : 'rgba(168, 85, 247, 0.15)',
              color: capabilities.aiProvider.modelSource === 'fallback_cascade' ? '#facc15' : '#c084fc',
              border: capabilities.aiProvider.modelSource === 'fallback_cascade' ? '1px solid rgba(234, 179, 8, 0.3)' : '1px solid rgba(168, 85, 247, 0.3)',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '0.75rem',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem'
            }}
          >
            {capabilities.aiProvider.modelSource === 'fallback_cascade' ? (
              <>⚡ AI: {capabilities.aiProvider.providerName} ({capabilities.aiProvider.model}) <span style={{ opacity: 0.85, fontSize: '0.7rem' }}>[Auto-Recovered]</span></>
            ) : (
              <>⚡ AI: {capabilities.aiProvider.providerName} ({capabilities.aiProvider.model}) Ready</>
            )}
          </span>
        ) : (
          <span
            title="No AI_API_KEY configured. Blueprint generation operates in deterministic offline mode."
            style={{
              backgroundColor: 'rgba(100, 116, 139, 0.15)',
              color: '#94a3b8',
              border: '1px solid rgba(100, 116, 139, 0.25)',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '0.75rem'
            }}
          >
            ⚡ AI: Offline (Deterministic)
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginRight: '0.25rem' }}>Formats:</span>
        {capabilities.supportedFormats.map((f) => {
          const cfg = FORMAT_CONFIG[f.format] || {
            label: f.extension,
            tag: f.name,
            bg: 'rgba(100, 116, 139, 0.1)',
            color: '#94a3b8',
            border: 'rgba(100, 116, 139, 0.3)'
          };
          return (
            <span
              key={f.format}
              title={`${f.name} (${f.extension}): ${f.description}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '2px 6px',
                borderRadius: '4px',
                fontSize: '0.7rem',
                fontWeight: 500,
                backgroundColor: f.supported ? cfg.bg : 'rgba(100, 116, 139, 0.08)',
                color: f.supported ? cfg.color : '#64748b',
                border: `1px solid ${f.supported ? cfg.border : 'rgba(100, 116, 139, 0.2)'}`,
                textDecoration: f.supported ? 'none' : 'line-through',
                cursor: 'help'
              }}
            >
              <span>{cfg.label}</span>
              <span style={{ opacity: 0.65, fontSize: '0.62rem' }}>{f.extension}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
