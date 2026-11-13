import React, { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { AuthLayout } from '../layouts/AuthLayout.tsx';
import { AppLayout } from '../layouts/AppLayout.tsx';
import { ProtectedRoute } from './guards/ProtectedRoute.tsx';
import { GuestRoute } from './guards/GuestRoute.tsx';

// Public Pages
import { HomePage } from '../pages/public/HomePage.tsx';
import { FeaturesPage } from '../pages/public/FeaturesPage.tsx';
import { FormatsPage } from '../pages/public/FormatsPage.tsx';
const ShowcasePage = lazy(() =>
  import('../pages/public/ShowcasePage.tsx').then((m) => ({ default: m.ShowcasePage }))
);

// Auth Pages
import { LoginPage } from '../pages/auth/LoginPage.tsx';
import { RegisterPage } from '../pages/auth/RegisterPage.tsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.tsx';

// Lazy-loaded App Pages (route-level code splitting)
const DashboardPage = lazy(() =>
  import('../pages/app/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage }))
);
const ProjectsPage = lazy(() =>
  import('../pages/app/ProjectsPage.tsx').then((m) => ({ default: m.ProjectsPage }))
);
const ProjectWorkspacePage = lazy(() =>
  import('../pages/app/ProjectWorkspacePage.tsx').then((m) => ({ default: m.ProjectWorkspacePage }))
);
const InvestigationPage = lazy(() =>
  import('../pages/app/InvestigationPage.tsx').then((m) => ({ default: m.InvestigationPage }))
);
const BlueprintPage = lazy(() =>
  import('../pages/app/BlueprintPage.tsx').then((m) => ({ default: m.BlueprintPage }))
);
const SettingsPage = lazy(() =>
  import('../pages/app/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);

// Not Found
import { NotFoundPage } from '../pages/NotFoundPage.tsx';

const withSuspense = (el: React.ReactNode) => (
  <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading...</div>}>
    {el}
  </Suspense>
);

export const router = createBrowserRouter([
  // Public Marketing Routes
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'features', element: <FeaturesPage /> },
      { path: 'formats', element: <FormatsPage /> },
      { path: 'showcase', element: withSuspense(<ShowcasePage />) },
    ]
  },

  // Guest Only (Auth) Routes
  {
    element: <GuestRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
        ]
      }
    ]
  },

  // Protected Authenticated SaaS App Routes
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: 'app',
        element: <AppLayout />,
        children: [
          { index: true, element: withSuspense(<DashboardPage />) },
          { path: 'projects', element: withSuspense(<ProjectsPage />) },
          { path: 'projects/:projectId', element: withSuspense(<ProjectWorkspacePage />) },
          { path: 'projects/:projectId/investigation', element: withSuspense(<InvestigationPage />) },
          { path: 'projects/:projectId/blueprint', element: withSuspense(<BlueprintPage />) },
          { path: 'settings', element: withSuspense(<SettingsPage />) },
        ]
      }
    ]
  },

  // Catch-all
  {
    path: '*',
    element: <NotFoundPage />
  }
]);
