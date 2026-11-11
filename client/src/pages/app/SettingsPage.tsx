import React from 'react';
import { useAuth } from '../../context/AuthContext.tsx';

export const SettingsPage: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.875rem', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
          Account & Console Settings
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
          Manage your developer profile and account preferences.
        </p>
      </div>

      {/* User Profile Card */}
      <div className="card" style={{ marginBottom: '1.75rem', padding: '1.75rem', backgroundColor: 'var(--bg-secondary)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span>👤</span>
          <span>User Profile</span>
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              Email Address
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.25rem' }}>
              {user?.email || 'N/A'}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              Role & Permissions
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#38bdf8', marginTop: '0.25rem' }}>
              {user?.role ? user.role.toUpperCase() : 'USER (Full Access)'}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              User Identifier
            </div>
            <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: '#94a3b8', marginTop: '0.25rem' }}>
              {user?.id || user?._id || 'local-session'}
            </div>
          </div>
        </div>
      </div>

      {/* Appearance & Session Management */}
      <div className="card" style={{ padding: '1.75rem', backgroundColor: 'var(--bg-secondary)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span>⚙️</span>
          <span>Appearance & Preferences</span>
        </h2>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.06)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>Interface Theme</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              ReForge Cyberpunk Industrial Dark Mode (Default)
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.15)',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                padding: '0.3rem 0.65rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              ● Dark Space (Active)
            </span>
            <span
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                color: '#94a3b8',
                border: '1px dashed rgba(255, 255, 255, 0.15)',
                padding: '0.3rem 0.65rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 500
              }}
            >
              More Themes (Coming Soon)
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#f87171' }}>Sign Out of Session</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Terminates your active local browser session.
            </div>
          </div>
          <button
            className="btn btn-danger"
            onClick={logout}
            style={{ padding: '0.45rem 1rem' }}
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
