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
import { ShowcasePage } from '../pages/public/ShowcasePage.tsx';

// Auth Pages
import { LoginPage } from '../pages/auth/LoginPage.tsx';
import { RegisterPage } from '../pages/auth/RegisterPage.tsx';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage.tsx';

// App Pages
import { DashboardPage } from '../pages/app/DashboardPage.tsx';
import { ProjectsPage } from '../pages/app/ProjectsPage.tsx';
import { ProjectWorkspacePage } from '../pages/app/ProjectWorkspacePage.tsx';
import { InvestigationPage } from '../pages/app/InvestigationPage.tsx';
import { BlueprintPage } from '../pages/app/BlueprintPage.tsx';
import { SettingsPage } from '../pages/app/SettingsPage.tsx';

// Not Found
import { NotFoundPage } from '../pages/NotFoundPage.tsx';

export const router = createBrowserRouter([
  // Public Marketing Routes
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'features', element: <FeaturesPage /> },
      { path: 'formats', element: <FormatsPage /> },
      { path: 'showcase', element: <ShowcasePage /> },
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
          { index: true, element: <DashboardPage /> },
          { path: 'projects', element: <ProjectsPage /> },
          { path: 'projects/:projectId', element: <ProjectWorkspacePage /> },
          { path: 'projects/:projectId/investigation', element: <InvestigationPage /> },
          { path: 'projects/:projectId/blueprint', element: <BlueprintPage /> },
          { path: 'settings', element: <SettingsPage /> },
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
