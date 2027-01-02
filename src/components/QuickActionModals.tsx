'use client';

import { useState, FormEvent } from 'react';
import { Modal } from './Modal';

export type QuickActionType = 'security-md' | 'dependabot' | 'headers' | 'github';

interface QuickAction {
  title: string;
  description: string;
  target: 'github' | 'website';
  prompt: (url: string) => string;
}

const ACTIONS: Record<QuickActionType, QuickAction> = {
  'security-md': {
    title: 'Generate SECURITY.md',
    description: 'Enter the GitHub repository URL to generate a tailored SECURITY.md file.',
    target: 'github',
    prompt: (url) =>
      `Generate a comprehensive SECURITY.md file for the GitHub repository at ${url}. Include sections for: reporting security vulnerabilities, supported versions, security policies, and best practices. Make it tailored to this specific repository.`,
  },
  dependabot: {
    title: 'Add Dependabot config',
    description: 'Enter the GitHub repository URL to generate a dependabot.yml configuration.',
    target: 'github',
    prompt: (url) =>
      `Generate a dependabot.yml configuration file for the GitHub repository at ${url}. Include appropriate update schedules for npm, pip, maven, gradle, github-actions, docker, and any other relevant ecosystems detected in the repository.`,
  },
  github: {
    title: 'Review GitHub repository',
    description: 'Enter a public GitHub repository URL for a read-only sample review.',
    target: 'github',
    prompt: (url) =>
      `Perform a comprehensive security review of the GitHub repository at ${url}. Analyze for: secrets/credentials, insecure dependencies, code injection vulnerabilities, authentication/authorization issues, insecure configurations, and OWASP Top 10 issues. Provide specific findings with file paths and line numbers where possible.`,
  },
  headers: {
    title: 'Check website headers',
    description: 'Enter the website URL to check HTTP security headers.',
    target: 'website',
    prompt: (url) =>
      `Check the security headers for the website at ${url}. Analyze all HTTP security headers and provide a security grade with recommendations for missing or misconfigured headers.`,
  },
};

interface QuickActionModalProps {
  action: QuickActionType;
  onClose: () => void;
  onSubmit: (prompt: string, githubUrl: string, websiteUrl: string) => void;
}

export function QuickActionModal({ action, onClose, onSubmit }: QuickActionModalProps) {
  const [url, setUrl] = useState('');
  const { title, description, target, prompt } = ACTIONS[action];
  const isGithub = target === 'github';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const value = url.trim();
    onSubmit(prompt(value), isGithub ? value : '', isGithub ? '' : value);
    onClose();
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-muted-foreground">{description}</p>
        <div>
          <label htmlFor="quick-action-url" className="field-label">
            {isGithub ? 'Repository URL' : 'Website URL'}
          </label>
          <input
            id="quick-action-url"
            autoFocus
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={isGithub ? 'https://github.com/owner/repo' : 'https://example.com'}
            className="field"
            required
          />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="glass-btn">Cancel</button>
          <button type="submit" className="glass-btn glass-btn-primary">Run</button>
        </div>
      </form>
    </Modal>
  );
}
