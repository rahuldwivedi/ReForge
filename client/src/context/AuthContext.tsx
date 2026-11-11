import React, { createContext, useContext, useState, useEffect } from 'react';

export interface AuthUser {
  id: string;
  email: string;
  role?: string;
  [key: string]: any;
}

export interface AuthContextType {
  token: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (token: string, user: any) => void;
  logout: () => void;
  updateUser: (user: Partial<AuthUser>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeUser(rawUser: any): AuthUser {
  if (!rawUser) return { id: '', email: '' };
  return {
    ...rawUser,
    id: rawUser.id || rawUser._id || '',
    email: rawUser.email || '',
    role: rawUser.role || 'user'
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('reforge_token');
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const stored = localStorage.getItem('reforge_user');
      return stored ? normalizeUser(JSON.parse(stored)) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (token && !user) {
      // If token exists but user was not stored, we try to recover from localStorage
      try {
        const stored = localStorage.getItem('reforge_user');
        if (stored) {
          setUser(normalizeUser(JSON.parse(stored)));
        }
      } catch {
        // Ignore parse error
      }
    }
  }, [token, user]);

  const login = (newToken: string, rawUser: any) => {
    const normalized = normalizeUser(rawUser);
    try {
      localStorage.setItem('reforge_token', newToken);
      localStorage.setItem('reforge_user', JSON.stringify(normalized));
    } catch (err) {
      console.warn('Could not persist auth to localStorage:', err);
    }
    setToken(newToken);
    setUser(normalized);
  };

  const logout = () => {
    try {
      localStorage.removeItem('reforge_token');
      localStorage.removeItem('reforge_user');
    } catch (err) {
      console.warn('Could not clear auth from localStorage:', err);
    }
    setToken(null);
    setUser(null);
  };

  const updateUser = (updatedFields: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updatedFields };
      try {
        localStorage.setItem('reforge_user', JSON.stringify(updated));
      } catch (err) {
        console.warn('Could not update reforge_user in localStorage:', err);
      }
      return updated;
    });
  };

  const isAuthenticated = Boolean(token);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated,
        login,
        logout,
        updateUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
