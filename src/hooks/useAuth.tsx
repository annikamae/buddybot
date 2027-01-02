'use client';

import { useState, useEffect, createContext, useContext, ReactNode } from 'react';

interface User {
  username: string;
  authenticated: boolean;
}

interface AuthContextType {
  user: User | null;
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => Promise<string | null>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Resolves to null on success, otherwise to the reason sign-in failed.
  const login = async (username: string, password: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password }),
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success) {
        setUser({ username: data.username, authenticated: true });
        return null;
      }
      return data.error || 'Sign-in failed';
    } catch {
      return 'Could not reach the server. Check your connection.';
    }
  };

  // Resolves to null on success. On failure the sign-in cookie is still valid,
  // so the user stays signed in and gets the reason.
  const logout = async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
        credentials: 'include',
      });
      if (!res.ok) return 'Sign-out failed, so you are still signed in. Try again.';
    } catch {
      return 'Could not reach the server, so you are still signed in. Check your connection and try again.';
    }
    setUser(null);
    return null;
  };

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'check' }),
          credentials: 'include',
        });
        const data = await res.json();
        if (data.authenticated) {
          setUser({ username: data.username, authenticated: true });
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    checkAuth();
  }, []);

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}