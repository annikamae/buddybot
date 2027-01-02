'use client';

import { useState, FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { AmbientBackground } from './AmbientBackground';
import { Avatar } from './Avatar';

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const failure = await login(username, password);
    if (failure) setError(failure);
    setLoading(false);
  };

  return (
    <main className="flex min-h-[100dvh] items-center justify-center p-5">
      <AmbientBackground />
      <div className="animate-rise w-full max-w-sm">
        <div className="mb-7 text-center">
          <Avatar size={104} className="animate-bob mx-auto mb-5" />
          <h1 className="text-4xl font-semibold tracking-[-0.035em]">Meet Buddy</h1>
          <p className="mt-2 text-muted-foreground">Your AI security sidekick</p>
        </div>

        <form onSubmit={handleSubmit} className="glass space-y-4 rounded-[26px] p-6">
          {error && (
            <p role="alert" className="rounded-xl border border-destructive/40 px-3.5 py-2.5 text-sm text-destructive">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="username" className="field-label">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="field"
              required
              autoComplete="username"
              disabled={loading}
            />
          </div>
          <div>
            <label htmlFor="password" className="field-label">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              required
              autoComplete="current-password"
              disabled={loading}
            />
          </div>
          <button type="submit" disabled={loading} className="glass-btn glass-btn-primary w-full py-3 text-sm">
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted-foreground">
          Single-user pilot. Contact the admin for credentials.
        </p>
      </div>
    </main>
  );
}
