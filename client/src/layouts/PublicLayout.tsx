import React from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';

export const PublicLayout: React.FC = () => {
  const { isAuthenticated } = useAuth();

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-primary)' }}>
      {/* Top Marketing Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '0.875rem 2rem'
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          {/* Logo */}
          <Link
            to="/"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              textDecoration: 'none',
              color: 'inherit'
            }}
          >
            <img
              src="/reforge-logo.svg"
              alt="ReForge Logo"
              style={{ width: '32px', height: '32px', borderRadius: '8px' }}
            />
            <span
              style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                letterSpacing: '-0.025em',
                background: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent'
              }}
            >
              ReForge
            </span>
          </Link>

          {/* Nav links */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `nav-link ${isActive ? 'text-accent font-semibold' : 'text-secondary'}`
              }
              style={({ isActive }) => ({
                textDecoration: 'none',
                fontSize: '0.9rem',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 500,
                transition: 'color 0.15s ease'
              })}
            >
              Home
            </NavLink>
            <NavLink
              to="/features"
              style={({ isActive }) => ({
                textDecoration: 'none',
                fontSize: '0.9rem',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 500,
                transition: 'color 0.15s ease'
              })}
            >
              Features
            </NavLink>
            <NavLink
              to="/formats"
              style={({ isActive }) => ({
                textDecoration: 'none',
                fontSize: '0.9rem',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 500,
                transition: 'color 0.15s ease'
              })}
            >
              Supported Formats
            </NavLink>
            <NavLink
              to="/showcase"
              style={({ isActive }) => ({
                textDecoration: 'none',
                fontSize: '0.9rem',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: isActive ? 600 : 500,
                transition: 'color 0.15s ease'
              })}
            >
              🌐 Showcase
            </NavLink>
          </nav>

          {/* CTA buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {isAuthenticated ? (
              <Link
                to="/app"
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  textDecoration: 'none',
                  padding: '0.5rem 1.15rem'
                }}
              >
                <span>Console</span>
                <span>→</span>
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn btn-secondary"
                  style={{
                    textDecoration: 'none',
                    padding: '0.45rem 1rem',
                    fontSize: '0.875rem'
                  }}
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn btn-primary"
                  style={{
                    textDecoration: 'none',
                    padding: '0.45rem 1rem',
                    fontSize: '0.875rem'
                  }}
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Page Content */}
      <main style={{ flex: 1 }}>
        <Outlet />
      </main>

      {/* Public Marketing Footer */}
      <footer
        style={{
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: '#0a0f1d',
          padding: '3rem 2rem 2rem 2rem',
          color: 'var(--text-secondary)',
          fontSize: '0.875rem'
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '2.5rem',
            marginBottom: '2.5rem'
          }}
        >
          {/* Brand Col */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <img src="/reforge-logo.svg" alt="ReForge" style={{ width: '24px', height: '24px', borderRadius: '6px' }} />
              <span style={{ fontSize: '1.1rem', fontWeight: 700, color: '#f8fafc' }}>ReForge</span>
            </div>
            <p style={{ lineHeight: 1.6, color: '#94a3b8', fontSize: '0.85rem' }}>
              Autonomous reverse engineering and modern development blueprint platform. Transform legacy binaries, web bundles, and desktop packages into actionable, clean-room modern architectures.
            </p>
          </div>

          {/* Navigation Links */}
          <div>
            <h4 style={{ fontSize: '0.875rem', fontWeight: 600, color: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' }}>
              Product & Capabilities
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <li>
                <Link to="/features" style={{ color: '#94a3b8', textDecoration: 'none', transition: 'color 0.15s' }}>
                  Architecture & Features
                </Link>
              </li>
              <li>
                <Link to="/formats" style={{ color: '#94a3b8', textDecoration: 'none', transition: 'color 0.15s' }}>
                  10 Supported Formats
                </Link>
              </li>
              <li>
                <Link to="/showcase" style={{ color: '#94a3b8', textDecoration: 'none', transition: 'color 0.15s' }}>
                  Community Showcase
                </Link>
              </li>
              <li>
                <Link to="/login" style={{ color: '#94a3b8', textDecoration: 'none', transition: 'color 0.15s' }}>
                  Developer Console
                </Link>
              </li>
            </ul>
          </div>

          {/* Documentation Links */}
          <div>
            <h4 style={{ fontSize: '0.875rem', fontWeight: 600, color: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' }}>
              Documentation & Guides
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <li>
                <a href="#rea-engine" style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  REA Static Extraction Engine
                </a>
              </li>
              <li>
                <a href="#dual-perspective" style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  Dual-Perspective Synthesis
                </a>
              </li>
              <li>
                <a href="#agent-handoff" style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  Coding Agent Handoff Specifications
                </a>
              </li>
              <li>
                <a href="#gold-standard" style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  10/10 Gold Standard Blueprints
                </a>
              </li>
            </ul>
          </div>

          {/* Lawful Use & Attestation */}
          <div>
            <h4 style={{ fontSize: '0.875rem', fontWeight: 600, color: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' }}>
              Lawful Use Notice
            </h4>
            <p style={{ lineHeight: 1.5, color: '#64748b', fontSize: '0.8rem' }}>
              ReForge is engineered strictly for authorized modernization, interoperability research, and security audits. Users must possess legitimate rights or explicit authorization to analyze submitted application artifacts. All investigations run in isolated execution sandboxes.
            </p>
          </div>
        </div>

        {/* Bottom copyright */}
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            paddingTop: '1.5rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.05)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            fontSize: '0.8rem',
            color: '#64748b'
          }}
        >
          <span>© {new Date().getFullYear()} ReForge Platform. All rights reserved.</span>
          <div style={{ display: 'flex', gap: '1.5rem' }}>
            <span>Epistemic Grounding: Observed / Inferred / Unknown</span>
            <span>Zero-Execution Worker Isolation</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
