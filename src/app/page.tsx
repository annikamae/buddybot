'use client';

import { useState, useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { useChat } from '@/hooks/useChat';
import { Sidebar } from '@/components/Sidebar';
import { MessageBubble } from '@/components/MessageBubble';
import { ChatInput } from '@/components/ChatInput';
import { Avatar } from '@/components/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { QuickActionModals, QuickActionType } from '@/components/QuickActionModals';
import { ALL_KNOWN_MODELS } from '@/lib/models';
import { DEFAULT_CHAT_MODEL, DEFAULT_VISION_MODEL, MODEL_STORAGE_KEY, migrateStoredSelection } from '@/lib/model-policy';

function ChatInterface() {
  const { user, loading: authLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [model, setModel] = useState(DEFAULT_CHAT_MODEL);
  const [visionModel, setVisionModel] = useState(DEFAULT_VISION_MODEL);
  const [selectionLoaded, setSelectionLoaded] = useState(false);
  const [activeModal, setActiveModal] = useState<QuickActionType | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Migrate any persisted selection (drops blocked/stale IDs such as allam-2-7b).
  useEffect(() => {
    try {
      const stored = migrateStoredSelection(localStorage.getItem(MODEL_STORAGE_KEY));
      setModel(stored.model);
      setVisionModel(stored.visionModel);
    } catch {
      // storage unavailable; keep defaults
    }
    setSelectionLoaded(true);
  }, []);

  useEffect(() => {
    if (!selectionLoaded) return;
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify({ model, visionModel }));
    } catch {
      // ignore quota/private-mode errors
    }
  }, [model, visionModel, selectionLoaded]);

  const {
    messages,
    isLoading,
    isThinking,
    sendMessage,
    stopGeneration,
    clearMessages,
  } = useChat({
    onError: (error) => console.error('Chat error:', error),
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex items-center gap-3">
          <Avatar size={48} alt="Buddy" thinking />
          <span className="text-foreground text-lg">Loading...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col relative">
      {/* Gemini-inspired ambient background */}
      <div className="ambient-bg" aria-hidden="true">
        <div className="ambient-orb animate-drift-slow animate-pulse-gentle" style={{
          width: '400px',
          height: '400px',
          top: '-10%',
          left: '-5%',
          background: 'radial-gradient(circle, rgba(93, 156, 236, 0.3) 0%, transparent 70%)',
        }} />
        <div className="ambient-orb animate-drift-slow animate-pulse-gentle" style={{
          width: '500px',
          height: '500px',
          bottom: '-15%',
          right: '-10%',
          background: 'radial-gradient(circle, rgba(161, 114, 75, 0.25) 0%, transparent 70%)',
          animationDelay: '3s',
        }} />
        <div className="ambient-orb animate-pulse-gentle" style={{
          width: '300px',
          height: '300px',
          top: '40%',
          left: '60%',
          background: 'radial-gradient(circle, rgba(109, 123, 157, 0.2) 0%, transparent 70%)',
          animationDelay: '5s',
        }} />
      </div>
      <header className="fixed top-0 inset-x-0 z-30 glass border-b border-border/60">
        <div className="flex items-center justify-between h-16 px-4 gap-3">
          <button
            onClick={() => setSidebarOpen((open) => !open)}
            className="p-2 text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
            aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={sidebarOpen}
            aria-controls="buddy-sidebar"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Avatar size={32} alt="Buddy" thinking={isThinking} generating={isLoading && !isThinking} />
            <div className="flex-1 min-w-0">
              <h1 className="text-sm font-semibold text-foreground truncate">Buddy</h1>
              <p className="text-xs text-muted-foreground truncate">Security Assistant</p>
            </div>
          </div>

          <ThemeToggle />
        </div>
      </header>

      <div className="flex flex-1 min-h-0 pt-16">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          model={model}
          setModel={setModel}
          visionModel={visionModel}
          setVisionModel={setVisionModel}
          models={Array.from(ALL_KNOWN_MODELS)}
          onQuickAction={(type) => {
            setActiveModal(type);
            setSidebarOpen(false);
          }}
        />

        <main className="flex-1 flex flex-col min-w-0">
          {/* Chat messages */}
          <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center">
                <Avatar size={80} alt="Buddy" className="mb-6 opacity-50" />
                <h2 className="text-2xl font-medium text-foreground mb-2">Welcome to Buddy</h2>
                <p className="text-muted-foreground max-w-md mx-auto mb-6">
                  Your cybersecurity assistant. Ask about vulnerabilities, secure coding,
                  threat modeling, or have me review code and repositories.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg w-full mx-auto">
                  <button
                    onClick={() => setActiveModal('github')}
                    className="text-left p-4 bg-card/80 backdrop-blur-sm hover:bg-card border border-border/60 rounded-xl transition-all hover:shadow-md hover:-translate-y-0.5 group"
                  >
                    <div className="flex items-center gap-2 font-medium text-foreground mb-1 group-hover:text-primary transition-colors">
                      <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                      </svg>
                      Review GitHub Repo
                    </div>
                    <p className="text-xs text-muted-foreground">Scan public repository for vulnerabilities & secret leaks</p>
                  </button>

                  <button
                    onClick={() => setActiveModal('headers')}
                    className="text-left p-4 bg-card/80 backdrop-blur-sm hover:bg-card border border-border/60 rounded-xl transition-all hover:shadow-md hover:-translate-y-0.5 group"
                  >
                    <div className="flex items-center gap-2 font-medium text-foreground mb-1 group-hover:text-primary transition-colors">
                      <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                      Website Security Headers
                    </div>
                    <p className="text-xs text-muted-foreground">Audit CSP, HSTS, CORS, and HTTP security policies</p>
                  </button>

                  <button
                    onClick={() => setActiveModal('security-md')}
                    className="text-left p-4 bg-card/80 backdrop-blur-sm hover:bg-card border border-border/60 rounded-xl transition-all hover:shadow-md hover:-translate-y-0.5 group"
                  >
                    <div className="flex items-center gap-2 font-medium text-foreground mb-1 group-hover:text-primary transition-colors">
                      <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Generate SECURITY.md
                    </div>
                    <p className="text-xs text-muted-foreground">Draft vulnerability disclosure & security policies</p>
                  </button>

                  <button
                    onClick={() => setActiveModal('dependabot')}
                    className="text-left p-4 bg-card/80 backdrop-blur-sm hover:bg-card border border-border/60 rounded-xl transition-all hover:shadow-md hover:-translate-y-0.5 group"
                  >
                    <div className="flex items-center gap-2 font-medium text-foreground mb-1 group-hover:text-primary transition-colors">
                      <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      </svg>
                      Dependabot & Security Config
                    </div>
                    <p className="text-xs text-muted-foreground">Configure automated dependency updates and scanning</p>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {messages.map((message, index) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    isLast={index === messages.length - 1}
                  />
                ))}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Chat input */}
          <ChatInput
            onSend={sendMessage}
            onStop={stopGeneration}
            isLoading={isLoading}
            isThinking={isThinking}
            model={model}
            visionModel={visionModel}
            useKnowledgeBase={true}
            githubUrl=""
            websiteUrl=""
          />

          <QuickActionModals
            isOpen={!!activeModal}
            action={activeModal}
            onClose={() => setActiveModal(null)}
            onSubmit={(prompt, githubUrl, websiteUrl, attachments) => {
              sendMessage(
                prompt,
                attachments || [],
                model,
                visionModel,
                true,
                githubUrl || '',
                websiteUrl || ''
              );
            }}
          />
        </main>
      </div>
    </div>
  );
}

function LoginPage() {
  const { login, loading: authLoading } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const success = await login(username, password);
    if (!success) {
      setError('Invalid username or password');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Avatar size={80} alt="Buddy" className="mx-auto mb-4" />
          <h1 className="text-3xl font-bold text-foreground mb-2">Welcome to Buddy</h1>
          <p className="text-muted-foreground">Security Assistant — Pilot Access</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive/400 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-3 bg-card border border-border rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
              placeholder="Enter username"
              required
              autoComplete="username"
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 bg-card border border-border rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
              placeholder="Enter password"
              required
              autoComplete="current-password"
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading || authLoading}
            className="w-full py-3 bg-primary text-primary-foreground font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Signing in...
              </span>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Single-user pilot mode. Contact admin for credentials.
        </p>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AuthProvider>
      <ChatInterface />
    </AuthProvider>
  );
}
