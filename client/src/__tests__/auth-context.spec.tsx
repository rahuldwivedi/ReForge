import { describe, it, expect, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';
import { AuthProvider, useAuth } from '../context/AuthContext.tsx';

function ConsumerComponent({ onContext }: { onContext: (ctx: ReturnType<typeof useAuth>) => void }) {
  const auth = useAuth();
  useEffect(() => {
    onContext(auth);
  }, [auth, onContext]);
  return <div>Auth Status: {auth.isAuthenticated ? 'Logged In' : 'Guest'}</div>;
}

describe('AuthContext & State Provider', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('initializes with unauthenticated guest state when localStorage is empty', async () => {
    let capturedAuth: any;
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <AuthProvider>
          <ConsumerComponent onContext={(ctx) => { capturedAuth = ctx; }} />
        </AuthProvider>
      );
    });

    expect(capturedAuth.isAuthenticated).toBe(false);
    expect(capturedAuth.token).toBeNull();
    expect(capturedAuth.user).toBeNull();
    expect(container.textContent).toContain('Auth Status: Guest');
  });

  it('initializes with existing token and user from localStorage', async () => {
    localStorage.setItem('reforge_token', 'test-jwt-token-123');
    localStorage.setItem('reforge_user', JSON.stringify({ id: 'usr-1', email: 'test@reforge.io', role: 'architect' }));

    let capturedAuth: any;
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <AuthProvider>
          <ConsumerComponent onContext={(ctx) => { capturedAuth = ctx; }} />
        </AuthProvider>
      );
    });

    expect(capturedAuth.isAuthenticated).toBe(true);
    expect(capturedAuth.token).toBe('test-jwt-token-123');
    expect(capturedAuth.user).toEqual({
      id: 'usr-1',
      email: 'test@reforge.io',
      role: 'architect'
    });
    expect(container.textContent).toContain('Auth Status: Logged In');
  });

  it('updates state and persists to localStorage on login()', async () => {
    let capturedAuth: any;
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <AuthProvider>
          <ConsumerComponent onContext={(ctx) => { capturedAuth = ctx; }} />
        </AuthProvider>
      );
    });

    expect(capturedAuth.isAuthenticated).toBe(false);

    await act(async () => {
      capturedAuth.login('jwt-456', { _id: 'usr-456', email: 'new@reforge.io', role: 'admin' });
    });

    expect(capturedAuth.isAuthenticated).toBe(true);
    expect(capturedAuth.token).toBe('jwt-456');
    expect(capturedAuth.user?.email).toBe('new@reforge.io');
    expect(capturedAuth.user?.id).toBe('usr-456');

    expect(localStorage.getItem('reforge_token')).toBe('jwt-456');
    expect(JSON.parse(localStorage.getItem('reforge_user')!).email).toBe('new@reforge.io');
  });

  it('clears state and removes from localStorage on logout()', async () => {
    localStorage.setItem('reforge_token', 'jwt-to-clear');
    localStorage.setItem('reforge_user', JSON.stringify({ id: 'usr-del', email: 'del@reforge.io' }));

    let capturedAuth: any;
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <AuthProvider>
          <ConsumerComponent onContext={(ctx) => { capturedAuth = ctx; }} />
        </AuthProvider>
      );
    });

    expect(capturedAuth.isAuthenticated).toBe(true);

    await act(async () => {
      capturedAuth.logout();
    });

    expect(capturedAuth.isAuthenticated).toBe(false);
    expect(capturedAuth.token).toBeNull();
    expect(capturedAuth.user).toBeNull();
    expect(localStorage.getItem('reforge_token')).toBeNull();
    expect(localStorage.getItem('reforge_user')).toBeNull();
  });
});
