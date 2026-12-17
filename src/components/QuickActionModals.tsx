'use client';

import { useState, useRef, useEffect } from 'react';

export type QuickActionType = 'security-md' | 'dependabot' | 'review' | 'headers' | 'github';

interface QuickActionModalsProps {
  isOpen: boolean;
  action: QuickActionType | null;
  onClose: () => void;
  onSubmit: (prompt: string, githubUrl?: string, websiteUrl?: string, attachments?: any[]) => void;
}

export function QuickActionModals({
  isOpen,
  action,
  onClose,
  onSubmit,
}: QuickActionModalsProps) {
  const [githubUrl, setGithubUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setGithubUrl('');
      setWebsiteUrl('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen || !action) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let prompt = '';
    let context: { githubUrl?: string; websiteUrl?: string } = {};

    switch (action) {
      case 'security-md':
        prompt = `Generate a comprehensive SECURITY.md file for the GitHub repository at ${githubUrl}. Include sections for: reporting security vulnerabilities, supported versions, security policies, and best practices. Make it tailored to this specific repository.`;
        context.githubUrl = githubUrl;
        break;
      case 'dependabot':
        prompt = `Generate a dependabot.yml configuration file for the GitHub repository at ${githubUrl}. Include appropriate update schedules for npm, pip, maven, gradle, github-actions, docker, and any other relevant ecosystems detected in the repository.`;
        context.githubUrl = githubUrl;
        break;
      case 'review':
      case 'github':
        prompt = `Perform a comprehensive security review of the GitHub repository at ${githubUrl}. Analyze for: secrets/credentials, insecure dependencies, code injection vulnerabilities, authentication/authorization issues, insecure configurations, and OWASP Top 10 issues. Provide specific findings with file paths and line numbers where possible.`;
        context.githubUrl = githubUrl;
        break;
      case 'headers':
        prompt = `Check the security headers for the website at ${websiteUrl}. Analyze all HTTP security headers and provide a security grade with recommendations for missing or misconfigured headers.`;
        context.websiteUrl = websiteUrl;
        break;
    }

    onSubmit(prompt, context.githubUrl, context.websiteUrl, []);
    onClose();
  };

  const getTitle = () => {
    switch (action) {
      case 'security-md': return 'Generate SECURITY.md';
      case 'dependabot': return 'Add Dependabot Config';
      case 'review':
      case 'github': return 'Review GitHub Repository';
      case 'headers': return 'Check Website Headers';
    }
  };

  const getDescription = () => {
    switch (action) {
      case 'security-md': return 'Enter the GitHub repository URL to generate a tailored SECURITY.md file.';
      case 'dependabot': return 'Enter the GitHub repository URL to generate a dependabot.yml configuration.';
      case 'review':
      case 'github': return 'Enter the GitHub repository URL to perform a comprehensive security review.';
      case 'headers': return 'Enter the website URL to check HTTP security headers.';
    }
  };

  const isGithub = action !== 'headers';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md bg-card border border-border rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-lg font-semibold text-foreground">{getTitle()}</h3>
          <button
            onClick={onClose}
            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <p className="text-sm text-muted-foreground">{getDescription()}</p>

          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1">
              {isGithub ? 'Repository URL' : 'Website URL'}
            </label>
            <input
              ref={inputRef}
              type="url"
              value={isGithub ? githubUrl : websiteUrl}
              onChange={(e) => isGithub ? setGithubUrl(e.target.value) : setWebsiteUrl(e.target.value)}
              placeholder={isGithub ? 'https://github.com/owner/repo' : 'https://example.com'}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/90 transition-colors"
            >
              Analyze
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
