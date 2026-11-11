import React from 'react';
import { Link, Outlet } from 'react-router-dom';

export const AuthLayout: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'var(--bg-primary)',
        padding: '2rem 1rem',
        position: 'relative'
      }}
    >
      {/* Return to website back button */}
      <div style={{ position: 'absolute', top: '1.5rem', left: '1.5rem' }}>
        <Link
          to="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontSize: '0.875rem',
            fontWeight: 500,
            padding: '0.4rem 0.75rem',
            borderRadius: '6px',
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#f8fafc';
            e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--text-secondary)';
            e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
          }}
        >
          <span>←</span>
          <span>Return to website</span>
        </Link>
      </div>

      {/* Centered Auth Card Container */}
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          margin: '0 auto'
        }}
      >
        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <Link
            to="/"
            style={{
              display: 'inline-block',
              textDecoration: 'none',
              marginBottom: '0.75rem'
            }}
          >
            <img
              src="/reforge-icon.png"
              alt="ReForge Logo"
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '16px',
                margin: '0 auto',
                display: 'block',
                boxShadow: '0 8px 30px rgba(56, 189, 248, 0.25)'
              }}
            />
          </Link>
          <h1
            style={{
              fontSize: '1.5rem',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: '#f8fafc',
              marginBottom: '0.25rem'
            }}
          >
            ReForge
          </h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
            Autonomous Reverse Engineering & Blueprint Generation Engine
          </p>
        </div>

        {/* Form Card */}
        <div
          className="card"
          style={{
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '2rem',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)'
          }}
        >
          <Outlet />
        </div>

        {/* Security / Isolation Tagline */}
        <div
          style={{
            marginTop: '1.5rem',
            textAlign: 'center',
            fontSize: '0.75rem',
            color: '#64748b',
            lineHeight: 1.4
          }}
        >
          <span>🔒 Protected by end-to-end sandbox isolation & epistemic verification gates.</span>
        </div>
      </div>
    </div>
  );
};
