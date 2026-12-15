'use client';

import { useState, useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';

interface AvailableModel {
  id: string;
  provider: string;
  supportsVision?: boolean;
}

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  model: string;
  setModel: Dispatch<SetStateAction<string>>;
  visionModel: string;
  setVisionModel: Dispatch<SetStateAction<string>>;
  models: string[];
}

export function Sidebar({
  isOpen,
  onClose,
  model,
  setModel,
  visionModel,
  setVisionModel,
  models,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'model' | 'tools' | 'account'>('model');
  const [showModelModal, setShowModelModal] = useState(false);
  const [showSecurityMdModal, setShowSecurityMdModal] = useState(false);
  const [showDependabotModal, setShowDependabotModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showHeadersModal, setShowHeadersModal] = useState(false);
  const [modalGithubUrl, setModalGithubUrl] = useState('');
  const [modalWebsiteUrl, setModalWebsiteUrl] = useState('');
  const [modalLoading, setModalLoading] = useState(false);
  const [modalResult, setModalResult] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<AvailableModel[]>([]);
  const [discoveringModels, setDiscoveringModels] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch available models from providers on mount
  useEffect(() => {
    const fetchModels = async () => {
      setDiscoveringModels(true);
      try {
        const res = await fetch('/api/models');
        if (res.ok) {
          const data = await res.json();
          const availableModels: AvailableModel[] = Array.isArray(data.models) ? data.models : [];
          setDiscoveredModels(availableModels);
          const chatModel = availableModels.find((availableModel) => !availableModel.supportsVision);
          const availableVisionModel = availableModels.find((availableModel) => availableModel.supportsVision);
          if (chatModel) {
            setModel((current) =>
              availableModels.some((availableModel) => availableModel.id === current)
                ? current
                : chatModel.id
            );
          }
          if (availableVisionModel) {
            setVisionModel((current) =>
              availableModels.some((availableModel) => availableModel.id === current && availableModel.supportsVision)
                ? current
                : availableVisionModel.id
            );
          }
        }
      } catch (error) {
        console.error('Failed to fetch models:', error);
      } finally {
        setDiscoveringModels(false);
      }
    };
    fetchModels();
  }, [setModel, setVisionModel]);

  // Focus input when modal opens
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, [showSecurityMdModal, showDependabotModal, showReviewModal, showHeadersModal]);

  const handleQuickAction = async (action: string) => {
    setModalResult(null);
    setModalError(null);
    setModalLoading(true);

    try {
      let response: Response;
      let prompt = '';

      switch (action) {
        case 'security-md':
          prompt = `Generate a comprehensive SECURITY.md file for the GitHub repository at ${modalGithubUrl}. Include sections for: reporting security vulnerabilities, supported versions, security policies, and best practices. Make it tailored to this specific repository.`;
          response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [{ role: 'user', content: prompt }],
              model,
              visionModel,
              useKnowledgeBase: true,
              githubUrl: modalGithubUrl,
              websiteUrl: '',
            }),
          });
          break;

        case 'dependabot':
          prompt = `Generate a dependabot.yml configuration file for the GitHub repository at ${modalGithubUrl}. Include appropriate update schedules for npm, pip, maven, gradle, github-actions, docker, and any other relevant ecosystems detected in the repository.`;
          response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [{ role: 'user', content: prompt }],
              model,
              visionModel,
              useKnowledgeBase: true,
              githubUrl: modalGithubUrl,
              websiteUrl: '',
            }),
          });
          break;

        case 'review':
          prompt = `Perform a comprehensive security review of the GitHub repository at ${modalGithubUrl}. Analyze for: secrets/credentials, insecure dependencies, code injection vulnerabilities, authentication/authorization issues, insecure configurations, and OWASP Top 10 issues. Provide specific findings with file paths and line numbers where possible.`;
          response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [{ role: 'user', content: prompt }],
              model,
              visionModel,
              useKnowledgeBase: true,
              githubUrl: modalGithubUrl,
              websiteUrl: '',
            }),
          });
          break;

        case 'headers':
          prompt = `Check the security headers for the website at ${modalWebsiteUrl}. Analyze all HTTP security headers and provide a security grade with recommendations for missing or misconfigured headers.`;
          response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [{ role: 'user', content: prompt }],
              model,
              visionModel,
              useKnowledgeBase: true,
              githubUrl: '',
              websiteUrl: modalWebsiteUrl,
            }),
          });
          break;

        default:
          return;
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      // Stream the response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullContent = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.content) {
                  fullContent += data.content;
                  setModalResult(fullContent);
                }
                if (data.error) {
                  throw new Error(data.error);
                }
              } catch (e) {
                // Ignore parse errors
              }
            }
          }
        }
      }
    } catch (error) {
      setModalError(error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setModalLoading(false);
    }
  };

  const openModal = (action: string) => {
    setModalGithubUrl('');
    setModalWebsiteUrl('');
    setModalResult(null);
    setModalError(null);
    switch (action) {
      case 'security-md':
        setShowSecurityMdModal(true);
        break;
      case 'dependabot':
        setShowDependabotModal(true);
        break;
      case 'review':
        setShowReviewModal(true);
        break;
      case 'headers':
        setShowHeadersModal(true);
        break;
      case 'models':
        setShowModelModal(true);
        break;
    }
  };

  const closeModals = () => {
    setShowModelModal(false);
    setShowSecurityMdModal(false);
    setShowDependabotModal(false);
    setShowReviewModal(false);
    setShowHeadersModal(false);
  };

  const renderModal = (isOpen: boolean, title: string, children: React.ReactNode, showResult = false) => {
    if (!isOpen) return null;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
        onClick={closeModals}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div
          ref={modalRef}
          className="w-full max-w-2xl max-h-[80vh] bg-card border border-border rounded-xl overflow-hidden flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 id="modal-title" className="text-lg font-semibold text-foreground">{title}</h3>
            <button
              onClick={closeModals}
              className="p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Close"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            {children}
            {showResult && modalResult && (
              <div className="mt-4 p-4 bg-muted/50 border border-border rounded-lg max-h-96 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-medium text-foreground">Result</h4>
                  <button
                    onClick={() => navigator.clipboard.writeText(modalResult || '')}
                    className="text-xs text-primary hover:text-primary/80"
                  >
                    Copy
                  </button>
                </div>
                <pre className="whitespace-pre-wrap text-sm text-foreground font-mono">{modalResult}</pre>
              </div>
            )}
            {modalError && (
              <div className="mt-4 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive/400 text-sm">
                {modalError}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-border flex items-center justify-end gap-2">
            <button
              onClick={closeModals}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/50 rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (!isOpen) return null;

  // Combine static and discovered models
  const allModels = discoveredModels.length
    ? discoveredModels.map((availableModel) => availableModel.id)
    : models;
  const visionModels = discoveredModels.some((availableModel) => availableModel.supportsVision)
    ? discoveredModels.filter((availableModel) => availableModel.supportsVision)
    : null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        id="buddy-sidebar"
        className={`fixed lg:relative inset-y-0 left-0 z-50 w-72 bg-card border-r border-border transform transition-transform duration-300 flex flex-col ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center gap-3">
          <img
            src="/buddy-logo.png"
            alt="Buddy logo"
            width={32}
            height={32}
            className="rounded-lg"
            draggable={false}
          />
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-semibold text-foreground truncate">Buddy</h1>
            <p className="text-xs text-muted-foreground">Security Assistant</p>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Close sidebar"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex border-b border-border px-2 py-1" role="tablist">
          {[
            { id: 'model', label: 'Models', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            )},
            { id: 'tools', label: 'Tools', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            )},
            { id: 'account', label: 'Account', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            )},
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-label={tab.label}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Tab Panels */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Models Tab */}
          {activeTab === 'model' && (
            <div role="tabpanel" id="model-panel">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                    Chat Model
                  </label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent appearance-none"
                  >
                    {allModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                        {discoveredModels.find(d => d.id === m) && (
                          <>
                            {' '}({discoveredModels.find(d => d.id === m)?.provider})
                          </>
                        )}
                      </option>
                    ))}
                  </select>
                  {discoveringModels && (
                    <p className="text-xs text-primary mt-1">Discovering models...</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                    Vision Model
                  </label>
                  <select
                    value={visionModel}
                    onChange={(e) => setVisionModel(e.target.value)}
                    className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent appearance-none"
                  >
                    {(visionModels || [
                      { id: 'llama-3.2-11b-vision-preview', provider: 'groq' },
                      { id: 'llama-3.2-90b-vision-preview', provider: 'groq' },
                    ]).map((availableModel) => (
                      <option key={availableModel.id} value={availableModel.id}>
                        {availableModel.id}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => openModal('models')}
                  className="w-full py-2 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 rounded-lg text-sm font-medium transition-colors"
                >
                  Discover All Models
                </button>
              </div>
            </div>
          )}

          {/* Tools Tab */}
          {activeTab === 'tools' && (
            <div role="tabpanel" id="tools-panel">
              <div className="space-y-4">
                <div className="p-3 bg-muted/20 border border-border rounded-lg">
                  <p className="text-sm text-muted-foreground mb-3">
                    Attach files (text, code, images up to 8MB each, 20MB total) using the paperclip icon in the chat input.
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <span>📄 Text/Code</span>
                    <span>🖼️ Images</span>
                    <span>📁 Max 8MB/file</span>
                    <span>📦 Max 20MB total</span>
                  </div>
                </div>

                <div className="p-3 bg-muted/20 border border-border rounded-lg">
                  <h4 className="text-sm font-medium text-foreground mb-2">Quick Actions</h4>
                  <div className="space-y-2">
                    <button
                      onClick={() => openModal('security-md')}
                      className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors"
                    >
                      Generate SECURITY.md
                    </button>
                    <button
                      onClick={() => openModal('dependabot')}
                      className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors"
                    >
                      Add Dependabot config
                    </button>
                    <button
                      onClick={() => openModal('review')}
                      className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors"
                    >
                      Review repository
                    </button>
                    <button
                      onClick={() => openModal('headers')}
                      className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors"
                    >
                      Check website headers
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Account Tab */}
          {activeTab === 'account' && (
            <div role="tabpanel" id="account-panel">
              <div className="space-y-4">
                <div className="p-3 bg-muted/20 border border-border rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0">
                      <img
                        src="/buddy-logo.png"
                        alt="Buddy"
                        width={32}
                        height={32}
                        className="rounded-lg"
                        draggable={false}
                      />
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Pilot tester</p>
                      <p className="text-xs text-muted-foreground">BuddyBot v1.0 — Security Pilot</p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-border">
                  <p className="text-xs text-muted-foreground text-center">
                    BuddyBot v1.0 — Security Pilot
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Modals */}
      {renderModal(
        showSecurityMdModal,
        'Generate SECURITY.md',
        (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter the GitHub repository URL to generate a tailored SECURITY.md file.
            </p>
            <label className="block">
              <span className="block text-sm font-medium text-muted-foreground mb-1">Repository URL</span>
              <input
                ref={inputRef}
                type="url"
                value={modalGithubUrl}
                onChange={(e) => setModalGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
                required
              />
            </label>
            <button
              onClick={() => handleQuickAction('security-md')}
              disabled={modalLoading || !modalGithubUrl.trim()}
              className="w-full py-2 bg-primary text-primary-foreground font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {modalLoading ? 'Generating...' : 'Generate SECURITY.md'}
            </button>
          </div>
        ),
        true
      )}

      {renderModal(
        showDependabotModal,
        'Add Dependabot Config',
        (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter the GitHub repository URL to generate a dependabot.yml configuration.
            </p>
            <label className="block">
              <span className="block text-sm font-medium text-muted-foreground mb-1">Repository URL</span>
              <input
                ref={inputRef}
                type="url"
                value={modalGithubUrl}
                onChange={(e) => setModalGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
                required
              />
            </label>
            <button
              onClick={() => handleQuickAction('dependabot')}
              disabled={modalLoading || !modalGithubUrl.trim()}
              className="w-full py-2 bg-primary text-primary-foreground font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {modalLoading ? 'Generating...' : 'Generate dependabot.yml'}
            </button>
          </div>
        ),
        true
      )}

      {renderModal(
        showReviewModal,
        'Review Repository',
        (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter the GitHub repository URL to perform a security review.
            </p>
            <label className="block">
              <span className="block text-sm font-medium text-muted-foreground mb-1">Repository URL</span>
              <input
                ref={inputRef}
                type="url"
                value={modalGithubUrl}
                onChange={(e) => setModalGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
                required
              />
            </label>
            <button
              onClick={() => handleQuickAction('review')}
              disabled={modalLoading || !modalGithubUrl.trim()}
              className="w-full py-2 bg-primary text-primary-foreground font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {modalLoading ? 'Reviewing...' : 'Start Security Review'}
            </button>
          </div>
        ),
        true
      )}

      {renderModal(
        showHeadersModal,
        'Check Website Headers',
        (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter the website URL to check security headers.
            </p>
            <label className="block">
              <span className="block text-sm font-medium text-muted-foreground mb-1">Website URL</span>
              <input
                ref={inputRef}
                type="url"
                value={modalWebsiteUrl}
                onChange={(e) => setModalWebsiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 bg-card border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent"
                required
              />
            </label>
            <button
              onClick={() => handleQuickAction('headers')}
              disabled={modalLoading || !modalWebsiteUrl.trim()}
              className="w-full py-2 bg-primary text-primary-foreground font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {modalLoading ? 'Checking...' : 'Check Headers'}
            </button>
          </div>
        ),
        true
      )}

      {renderModal(
        showModelModal,
        'Discovered Models',
        (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Models discovered from configured providers (Groq + FreeLLM).
            </p>
            {discoveringModels ? (
              <div className="flex items-center justify-center py-8">
                <svg className="animate-spin h-6 w-6 text-primary" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              </div>
            ) : discoveredModels.length > 0 ? (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {discoveredModels.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 bg-card border border-border rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <p className="font-mono text-sm text-foreground">{m.id}</p>
                      <p className="text-xs text-muted-foreground capitalize">{m.provider}</p>
                    </div>
                    <span className="px-2 py-0.5 text-xs bg-primary/10 text-primary rounded-full">
                      {m.provider}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No models discovered</p>
            )}
          </div>
        )
      )}
    </>
  );
}