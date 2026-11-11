import React from 'react';
import { Link } from 'react-router-dom';

export const NotFoundPage: React.FC = () => {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        padding: '2rem',
        textAlign: 'center'
      }}
    >
      <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>404</div>
      <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.75rem' }}>
        Page Not Found
      </h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', marginBottom: '2rem', fontSize: '1rem', lineHeight: 1.5 }}>
        The route you requested does not exist or has been relocated within the ReForge architecture.
      </p>
      <div style={{ display: 'flex', gap: '1rem' }}>
        <Link to="/" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          ← Home
        </Link>
        <Link to="/app" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          Developer Console →
        </Link>
      </div>
    </div>
  );
};
