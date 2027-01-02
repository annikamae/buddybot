'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Code2, FileText, GitPullRequest, PackageCheck, ShieldCheck, SquarePen } from 'lucide-react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { useChat } from '@/hooks/useChat';
import { AmbientBackground } from '@/components/AmbientBackground';
import { Sidebar } from '@/components/Sidebar';
import { MessageBubble } from '@/components/MessageBubble';
import { ChatInput } from '@/components/ChatInput';
import { Avatar } from '@/components/Avatar';
import { LoginPage } from '@/components/LoginPage';
import { ThemeToggle } from '@/components/ThemeToggle';
import { QuickActionModal, QuickActionType } from '@/components/QuickActionModals';
import { ContributeModal } from '@/components/ContributeModal';
import { MODEL_STORAGE_KEY, migrateStoredSelection } from '@/lib/model-policy';

const WELCOME_ACTIONS: Array<{ id: QuickActionType; icon: typeof Code2; title: string; text: string }> = [
  { id: 'github', icon: Code2, title: 'Review a GitHub repo', text: 'Sample a public repository for vulnerabilities and leaked secrets' },
  { id: 'headers', icon: ShieldCheck, title: 'Check website headers', text: 'Audit CSP, HSTS and other HTTP security headers' },
  { id: 'security-md', icon: FileText, title: 'Generate SECURITY.md', text: 'Draft a vulnerability disclosure policy' },
  { id: 'dependabot', icon: PackageCheck, title: 'Set up Dependabot', text: 'Configure automated dependency updates' },
];

// Migrates any persisted selection (drops blocked/stale IDs such as allam-2-7b).
function loadModelSelection() {
  try {
    return migrateStoredSelection(typeof window === 'undefined' ? null : localStorage.getItem(MODEL_STORAGE_KEY));
  } catch {
    return migrateStoredSelection(null); // storage unavailable; use defaults
  }
}

function ChatInterface() {
  const { user, loading: authLoading, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [stored] = useState(loadModelSelection);
  const [model, setModel] = useState(stored.model);
  const [visionModel, setVisionModel] = useState(stored.visionModel);
  const [activeAction, setActiveAction] = useState<QuickActionType | null>(null);
  const [contributing, setContributing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify({ model, visionModel }));
    } catch {
      // ignore quota/private-mode errors
    }
  }, [model, visionModel]);

  const { messages, isLoading, isThinking, sendMessage, stopGeneration, clearMessages } = useChat({
    onError: (error) => console.error('Chat error:', error),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, user]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const closeContribute = useCallback(() => setContributing(false), []);
  const closeAction = useCallback(() => setActiveAction(null), []);

  if (authLoading) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center" role="status" aria-label="Loading">
        <AmbientBackground />
        <Avatar size={88} busy />
      </main>
    );
  }

  if (!user) return <LoginPage />;

  return (
    <div className="mx-auto flex h-[100dvh] max-w-4xl flex-col gap-3 p-3 sm:p-4">
      <AmbientBackground />

      <header className="glass z-30 flex flex-none items-center gap-3 rounded-[22px] py-2.5 pl-4 pr-2.5">
        <Avatar size={36} busy={isLoading} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight">Buddy</h1>
          <p className="truncate text-xs text-muted-foreground" role="status">
            {isThinking ? 'Thinking…' : isLoading ? 'Writing a reply…' : 'Your AI security sidekick'}
          </p>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={clearMessages} className="glass-btn h-10" aria-label="New chat" title="New chat">
            <SquarePen size={16} aria-hidden="true" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        )}
        <ThemeToggle />
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="glass-btn glass-btn-icon"
          aria-label="Open menu"
          aria-expanded={sidebarOpen}
          aria-controls="buddy-sidebar"
        >
          <span className="menu-bars flex flex-col gap-[5px]" aria-hidden="true">
            <span /><span /><span />
          </span>
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center px-1 py-6 text-center">
            <Avatar size={96} className="animate-bob mb-5" />
            <h2 className="text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">What should we secure?</h2>
            <p className="mb-8 mt-3 max-w-md text-muted-foreground">
              Ask about vulnerabilities, secure coding or threat modeling, or start with one of these.
            </p>
            <button
              type="button"
              onClick={() => setContributing(true)}
              className="glass group mb-3 flex w-full max-w-2xl items-start gap-3.5 rounded-[20px] p-4 text-left transition-transform duration-200 hover:-translate-y-0.5"
            >
              <GitPullRequest
                size={22}
                className="mt-0.5 flex-none text-primary transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110"
                aria-hidden="true"
              />
              <span>
                <span className="block font-semibold">Contribute to a repo</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                  Describe a change, check the edits, and BuddyBot opens the pull request
                </span>
              </span>
            </button>
            <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
              {WELCOME_ACTIONS.map(({ id, icon: Icon, title, text }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveAction(id)}
                  className="glass group flex items-start gap-3.5 rounded-[20px] p-4 text-left transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <Icon
                    size={22}
                    className="mt-0.5 flex-none text-primary transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{text}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5 px-1 py-3">
            {messages.map((message) => <MessageBubble key={message.id} message={message} />)}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      <ChatInput
        isLoading={isLoading}
        onStop={stopGeneration}
        onSend={(content, images, useKnowledgeBase, githubUrl, websiteUrl, files) =>
          sendMessage(content, images, model, visionModel, useKnowledgeBase, githubUrl, websiteUrl, files)
        }
      />

      <Sidebar
        isOpen={sidebarOpen}
        onClose={closeSidebar}
        model={model}
        setModel={setModel}
        visionModel={visionModel}
        setVisionModel={setVisionModel}
        username={user.username}
        onSignOut={async () => {
          const failure = await logout();
          if (failure) return failure;
          clearMessages();
          setSidebarOpen(false);
          return null;
        }}
        onContribute={() => {
          setSidebarOpen(false);
          setContributing(true);
        }}
        onQuickAction={(type) => {
          setSidebarOpen(false);
          setActiveAction(type);
        }}
      />

      {contributing && <ContributeModal model={model} onClose={closeContribute} />}

      {activeAction && (
        <QuickActionModal
          action={activeAction}
          onClose={closeAction}
          onSubmit={(prompt, githubUrl, websiteUrl) => {
            stopGeneration();
            sendMessage(prompt, [], model, visionModel, true, githubUrl, websiteUrl);
          }}
        />
      )}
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
