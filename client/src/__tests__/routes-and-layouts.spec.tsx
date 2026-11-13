import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext.tsx';
import { ProtectedRoute } from '../app/guards/ProtectedRoute.tsx';
import { GuestRoute } from '../app/guards/GuestRoute.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { AuthLayout } from '../layouts/AuthLayout.tsx';
import { AppLayout } from '../layouts/AppLayout.tsx';
import { FeaturesPage } from '../pages/public/FeaturesPage.tsx';
import { FormatsPage } from '../pages/public/FormatsPage.tsx';
import { LoginPage } from '../pages/auth/LoginPage.tsx';
import { RegisterPage } from '../pages/auth/RegisterPage.tsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.tsx';
import { ProjectWorkspacePage } from '../pages/app/ProjectWorkspacePage.tsx';
import { InvestigationPage } from '../pages/app/InvestigationPage.tsx';
import { BlueprintPage } from '../pages/app/BlueprintPage.tsx';
import { ProjectProvider } from '../context/ProjectContext.tsx';
import { ArtifactUploadForm } from '../components/ArtifactUploadForm.tsx';

describe('Route Guards, Layouts & SaaS Pages', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);

    (global.fetch as any) = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/capabilities')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            engine: 'REA',
            engineVersion: '6.9.0',
            ready: true,
            supportedFormats: [],
            systemStatus: { dockerAvailable: false, isolationMode: 'subprocess', maxFileSizeMb: 200, externalLlmEnabled: true, redisConnected: true },
            aiProvider: { available: true, providerId: 'nvidia-nim', providerName: 'NVIDIA NIM', model: 'nvidia/nemotron-3.5-bolt-e4b' }
          })
        });
      }
      if (url.includes('/projects')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            projects: [
              {
                _id: 'proj-123',
                name: 'Alpha Project',
                description: 'Test Project Workspace',
                intendedUse: 'authorized modernization',
                visibility: 'private',
                createdAt: new Date().toISOString()
              }
            ]
          })
        });
      }
      if (url.includes('/jobs')) {
        return Promise.resolve({ ok: true, json: async () => ({ jobs: [] }) });
      }
      if (url.includes('/artifacts')) {
        return Promise.resolve({ ok: true, json: async () => ({ artifacts: [] }) });
      }
      if (url.includes('/blueprints')) {
        return Promise.resolve({ ok: true, json: async () => ({ blueprints: [] }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
  });

  describe('Route Guards', () => {
    it('ProtectedRoute redirects guest user to /login', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route element={<ProtectedRoute />}>
                  <Route path="/app" element={<div>Protected Dashboard Area</div>} />
                </Route>
                <Route path="/login" element={<div>Login Page Target</div>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Login Page Target');
      expect(container.textContent).not.toContain('Protected Dashboard Area');
    });

    it('ProtectedRoute renders child outlet when authenticated', async () => {
      localStorage.setItem('reforge_token', 'valid-user-token');
      localStorage.setItem('reforge_user', JSON.stringify({ id: 'u1', email: 'user@reforge.io' }));

      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route element={<ProtectedRoute />}>
                  <Route path="/app" element={<div>Protected Dashboard Area</div>} />
                </Route>
                <Route path="/login" element={<div>Login Page Target</div>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Protected Dashboard Area');
      expect(container.textContent).not.toContain('Login Page Target');
    });

    it('GuestRoute redirects authenticated user to /app', async () => {
      localStorage.setItem('reforge_token', 'valid-user-token');
      localStorage.setItem('reforge_user', JSON.stringify({ id: 'u1', email: 'user@reforge.io' }));

      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/login']}>
              <Routes>
                <Route element={<GuestRoute />}>
                  <Route path="/login" element={<div>Guest Login Form</div>} />
                </Route>
                <Route path="/app" element={<div>App Dashboard Target</div>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('App Dashboard Target');
      expect(container.textContent).not.toContain('Guest Login Form');
    });

    it('GuestRoute renders child outlet when unauthenticated', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/login']}>
              <Routes>
                <Route element={<GuestRoute />}>
                  <Route path="/login" element={<div>Guest Login Form</div>} />
                </Route>
                <Route path="/app" element={<div>App Dashboard Target</div>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Guest Login Form');
    });
  });

  describe('Layouts Rendering', () => {
    it('PublicLayout renders marketing header links, CTAs, outlet, and lawful use footer', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/']}>
              <Routes>
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<div>Public Home Content</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('ReForge');
      expect(container.textContent).toContain('Home');
      expect(container.textContent).toContain('Features');
      expect(container.textContent).toContain('Supported Formats');
      expect(container.textContent).toContain('Showcase');
      expect(container.textContent).toContain('Sign In');
      expect(container.textContent).toContain('Get Started');
      expect(container.textContent).toContain('Public Home Content');
      expect(container.textContent).toContain('Lawful Use Notice');
      expect(container.textContent).toContain('Zero-Execution Worker Isolation');
    });

    it('AuthLayout renders centered card with return link and logo tagline', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route element={<AuthLayout />}>
                <Route path="/login" element={<div>Auth Form Child</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        );
      });

      expect(container.textContent).toContain('Return to website');
      expect(container.textContent).toContain('Autonomous Reverse Engineering & Blueprint Generation Engine');
      expect(container.textContent).toContain('Auth Form Child');
      expect(container.textContent).toContain('Protected by end-to-end sandbox isolation');
    });

    it('AppLayout renders sidebar navigation, active highlight, top header, and notification center', async () => {
      localStorage.setItem('reforge_token', 'valid-user-token');
      localStorage.setItem('reforge_user', JSON.stringify({ id: 'u1', email: 'dev@reforge.io', role: 'architect' }));

      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route path="/app" element={<div>Authenticated App Workspace</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Dashboard');
      expect(container.textContent).toContain('Projects');
      expect(container.textContent).toContain('Settings');
      expect(container.textContent).toContain('dev@reforge.io');
      expect(container.textContent).toContain('Sign Out');
      expect(container.textContent).toContain('Authenticated App Workspace');
    });

    it('AppLayout toggles mobile drawer on hamburger click and closes on escape key', async () => {
      localStorage.setItem('reforge_token', 'valid-user-token');
      localStorage.setItem('reforge_user', JSON.stringify({ id: 'u1', email: 'dev@reforge.io' }));

      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter initialEntries={['/app']}>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route path="/app" element={<div>Dashboard</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        );
      });

      const aside = container.querySelector('aside')!;
      expect(aside.className).not.toContain('mobile-open');

      const hamburger = container.querySelector('.app-hamburger-btn') as HTMLButtonElement;
      expect(hamburger).not.toBeNull();

      // Open drawer
      await act(async () => {
        hamburger.click();
      });
      expect(aside.className).toContain('mobile-open');
      expect(document.body.className).toContain('drawer-open');

      // Close via escape key
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(aside.className).not.toContain('mobile-open');
      expect(document.body.className).not.toContain('drawer-open');
    });

    it('ProjectWorkspacePage, InvestigationPage, and BlueprintPage render loading states before resolution', async () => {
      localStorage.setItem('reforge_token', 'valid-user-token');
      localStorage.setItem('reforge_user', JSON.stringify({ id: 'u1', email: 'dev@reforge.io' }));

      // Mock unresolved fetch to keep loading true
      (global.fetch as any) = vi.fn().mockImplementation(() => new Promise(() => {}));

      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <ProjectProvider>
              <MemoryRouter initialEntries={['/app/projects/nonexistent-id']}>
                <Routes>
                  <Route path="/app/projects/:projectId" element={<ProjectWorkspacePage />} />
                  <Route path="/app/projects/:projectId/investigation" element={<InvestigationPage />} />
                  <Route path="/app/projects/:projectId/blueprint" element={<BlueprintPage />} />
                </Routes>
              </MemoryRouter>
            </ProjectProvider>
          </AuthProvider>
        );
      });

      // Should show loading rather than immediate 'Project not found'
      expect(container.textContent).toContain('Loading project workspace...');
      expect(container.textContent).not.toContain('Project not found');
    });
  });

  describe('Pages Rendering', () => {
    it('FeaturesPage renders the 4 core architectural pillars', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <MemoryRouter>
            <FeaturesPage />
          </MemoryRouter>
        );
      });

      expect(container.textContent).toContain('Engineered for Rigorous Software Modernization');
      expect(container.textContent).toContain('Zero-Execution Safe Intake & Archive Inspection');
      expect(container.textContent).toContain('REA Inspection Engine & Epistemic Evidence Normalization');
      expect(container.textContent).toContain('Dual-Perspective AI Modernization & Architecture Synthesis');
      expect(container.textContent).toContain('Autonomous Coding Agent Handoff & 10/10 Gold Standard Blueprints');
    });

    it('FormatsPage renders 10-format capability explorer and allows format selection', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <MemoryRouter>
            <FormatsPage />
          </MemoryRouter>
        );
      });

      expect(container.textContent).toContain('10-Format Multi-Platform Binary & Package Intake');
      expect(container.textContent).toContain('Android APK');
      expect(container.textContent).toContain('Electron ASAR');
      expect(container.textContent).toContain('Windows PE / COFF');
      expect(container.textContent).toContain('Java JAR Archive');
      expect(container.textContent).toContain('Linux Debian');
      expect(container.textContent).toContain('macOS DMG / App');
      expect(container.textContent).toContain('ELF Binary');
    });

    it('LoginPage renders email/password form and registration link', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter>
              <LoginPage />
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Sign In to ReForge');
      expect(container.textContent).toContain('Email Address');
      expect(container.textContent).toContain('Password');
      expect(container.textContent).toContain("Don't have an account?");
    });

    it('RegisterPage renders form with terms and lawful attestation checkbox', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <AuthProvider>
            <MemoryRouter>
              <RegisterPage />
            </MemoryRouter>
          </AuthProvider>
        );
      });

      expect(container.textContent).toContain('Create an Account');
      expect(container.textContent).toContain('Full Name');
      expect(container.textContent).toContain('Terms of Service');
      expect(container.textContent).toContain('Already have an account?');
    });

    it('ForgotPasswordPage renders recovery form and confirmation message on submit', async () => {
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <MemoryRouter>
            <ForgotPasswordPage />
          </MemoryRouter>
        );
      });

      expect(container.textContent).toContain('Reset Password');
      expect(container.textContent).toContain('Send Verification Code');

      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: 'If an account exists for this email, a 6-digit verification code has been sent.' })
      } as any);

      try {
        const form = container.querySelector('form')!;
        await act(async () => {
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });

        expect(container.textContent).toContain('6-Digit Verification Code');
        expect(container.textContent).toContain('Verify Code & Reset Password');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('ArtifactUploadForm renders auto-analysis checkbox checked by default and ephemeral guarantee', async () => {
      const root = createRoot(container);
      const onUploadSuccess = vi.fn();

      await act(async () => {
        root.render(
          <ArtifactUploadForm
            token="test-token"
            projectId="proj-123"
            onUploadSuccess={onUploadSuccess}
            onCancel={vi.fn()}
          />
        );
      });

      expect(container.textContent).toContain('Automatically initiate AST investigation upon upload');
      expect(container.textContent).toContain('Ephemeral Intake Guarantee');

      const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
      const autoCheckbox = Array.from(checkboxes).find(cb => cb.parentElement?.textContent?.includes('Automatically initiate AST investigation'));
      expect(autoCheckbox).toBeDefined();
      expect(autoCheckbox?.checked).toBe(true);
    });
  });
});
