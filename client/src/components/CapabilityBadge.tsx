import { useEffect, useState } from 'react';
import { api, type Capabilities } from '../services/api.ts';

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
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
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
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <span style={{ color: 'var(--text-secondary)' }}>Supported:</span>
        {capabilities.supportedFormats.map((f) => (
          <span
            key={f.format}
            title={f.description}
            style={{
              padding: '2px 6px',
              borderRadius: '4px',
              fontSize: '0.7rem',
              backgroundColor: f.supported ? 'rgba(16, 185, 129, 0.1)' : 'rgba(100, 116, 139, 0.1)',
              color: f.supported ? '#6ee7b7' : '#94a3b8',
              border: `1px solid ${f.supported ? 'rgba(16, 185, 129, 0.3)' : 'rgba(100, 116, 139, 0.3)'}`,
              textDecoration: f.supported ? 'none' : 'line-through'
            }}
          >
            {f.extension}
          </span>
        ))}
      </div>
    </div>
  );
}
