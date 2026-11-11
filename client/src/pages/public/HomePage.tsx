import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LandingPage } from '../../components/LandingPage.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

export const HomePage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <LandingPage
      isAuthenticated={isAuthenticated}
      onLaunchConsole={() => {
        if (isAuthenticated) {
          navigate('/app');
        } else {
          navigate('/login');
        }
      }}
      onSignIn={() => {
        if (isAuthenticated) {
          navigate('/app');
        } else {
          navigate('/login');
        }
      }}
    />
  );
};
