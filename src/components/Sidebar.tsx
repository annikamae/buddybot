'use client';

import { useState, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { GitPullRequest, LogOut, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { QuickActionType } from './QuickActionModals';
import { sanitizeModelId, isChatEligible } from '@/lib/model-policy';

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
  username: string;
  onSignOut: () => Promise<string | null>;
  onQuickAction: (type: QuickActionType) => void;
  onContribute: () => void;
}

const TABS = [
  { id: 'model', label: 'Models' },
  { id: 'tools', label: 'Tools' },
  { id: 'account', label: 'Account' },
] as const;

const QUICK_ACTIONS: Array<{ id: QuickActionType; label: string }> = [
  { id: 'github', label: 'Review repository' },
  { id: 'headers', label: 'Check website headers' },
  { id: 'security-md', label: 'Generate SECURITY.md' },
  { id: 'dependabot', label: 'Add Dependabot config' },
];

export function Sidebar({
  isOpen,
  onClose,
  model,
  setModel,
  visionModel,
  setVisionModel,
  username,
  onSignOut,
  onQuickAction,
  onContribute,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]['id']>('model');
  const [showModels, setShowModels] = useState(false);
  const [models, setModels] = useState<AvailableModel[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError('');
    const failure = await onSignOut();
    setSigningOut(false);
    if (failure) setSignOutError(failure);
  };

  useEffect(() => {
    const fetchModels = async () => {
      try {
        const res = await fetch('/api/models');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const available: AvailableModel[] = (Array.isArray(data.models) ? data.models : []).filter(
          (m: AvailableModel) => isChatEligible(m.id)
        );
        setModels(available);
        setModel((current) => sanitizeModelId(current, available));
        setVisionModel((current) => sanitizeModelId(current, available, { vision: true }));
        setStatus('ready');
      } catch (error) {
        console.error('Failed to fetch models:', error);
        setStatus('failed');
      }
    };
    fetchModels();
  }, [setModel, setVisionModel]);

  useEffect(() => {
    if (!isOpen || showModels) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, showModels, onClose]);

  const modelSelect = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: AvailableModel[]
  ) => (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <select
        id={id}
        value={options.length ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={options.length === 0}
        className="field disabled:opacity-60"
      >
        {options.length === 0 && (
          <option value="">{status === 'loading' ? 'Loading models…' : 'None available'}</option>
        )}
        {options.map((m) => (
          <option key={m.id} value={m.id}>{m.id} ({m.provider})</option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <div
        className={`fixed inset-0 z-[55] backdrop-blur-[5px] transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{ background: 'var(--scrim)' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        id="buddy-sidebar"
        aria-label="Settings and tools"
        className={`glass fixed bottom-4 right-4 top-4 z-[60] flex w-[min(92vw,380px)] flex-col overflow-hidden rounded-[26px] transition-[transform,visibility] duration-[380ms] ease-out-expo ${
          isOpen ? 'visible translate-x-0' : 'invisible translate-x-[calc(100%+28px)]'
        }`}
      >
        <div className="flex items-center gap-3 border-b border-line/15 px-5 py-4">
          <Avatar size={32} />
          <p className="flex-1 text-[15px] font-semibold">BuddyBot</p>
          <button type="button" onClick={onClose} className="glass-btn h-9 w-9 flex-none p-0" aria-label="Close menu">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2 px-5 pt-4" role="tablist" aria-label="Menu sections">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls="sidebar-panel"
              onClick={() => setActiveTab(tab.id)}
              className={`glass-btn flex-1 ${activeTab === tab.id ? 'glass-btn-primary' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          id="sidebar-panel"
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5"
        >
          {activeTab === 'model' && (
            <>
              {modelSelect('chat-model', 'Chat model', model, setModel, models.filter((m) => !m.supportsVision))}
              {modelSelect('vision-model', 'Vision model', visionModel, setVisionModel, models.filter((m) => m.supportsVision))}
              {status === 'failed' && (
                <p className="text-sm text-destructive">Couldn’t load the model list. Reload the page to try again.</p>
              )}
              <button type="button" onClick={() => setShowModels(true)} className="glass-btn w-full">
                View all models
              </button>
            </>
          )}

          {activeTab === 'tools' && (
            <>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={onContribute} className="glass-btn w-full justify-start py-3">
                  <GitPullRequest size={15} aria-hidden="true" />
                  Contribute to a repository
                </button>
                {QUICK_ACTIONS.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => onQuickAction(action.id)}
                    className="glass-btn w-full justify-start py-3"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
              <p className="panel p-4 text-sm text-muted-foreground">
                Attach text, code or up to 3 images with the paperclip in the chat box. 8MB per file, 20MB in total.
              </p>
            </>
          )}

          {activeTab === 'account' && (
            <>
              <div className="panel p-4">
                <p className="font-medium">{username}</p>
                <p className="text-xs text-muted-foreground">BuddyBot v2.0 · Security pilot</p>
              </div>
              <button type="button" onClick={handleSignOut} disabled={signingOut} className="glass-btn w-full">
                <LogOut size={15} aria-hidden="true" />
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
              {signOutError && <p role="alert" className="text-sm text-destructive">{signOutError}</p>}
              <p className="text-xs text-muted-foreground">
                Your conversation is saved in this browser only. Signing out clears it.
              </p>
            </>
          )}
        </div>
      </aside>

      {showModels && (
        <Modal title="Available models" onClose={() => setShowModels(false)}>
          {models.length > 0 ? (
            <ul className="space-y-2 overflow-y-auto overscroll-contain pr-1">
              {models.map((m) => (
                <li key={m.id} className="panel flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0 break-all font-mono text-[13px]">{m.id}</span>
                  <span className="flex-none text-xs text-muted-foreground">
                    {m.provider}{m.supportsVision ? ' · vision' : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {status === 'loading' ? 'Loading models…' : 'No models found. Check that a provider key is configured.'}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
