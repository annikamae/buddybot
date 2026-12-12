'use client';

import { useState } from 'react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  model: string;
  setModel: (model: string) => void;
  visionModel: string;
  setVisionModel: (model: string) => void;
  models: string[];
}

const MODEL_OPTIONS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama-3.1-70b-versatile',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
];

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

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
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
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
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
                    <option value="llama-3.2-11b-vision-preview">llama-3.2-11b-vision-preview</option>
                    <option value="llama-3.2-90b-vision-preview">llama-3.2-90b-vision-preview</option>
                  </select>
                </div>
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
                    <button className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors">
                      Generate SECURITY.md
                    </button>
                    <button className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors">
                      Add Dependabot config
                    </button>
                    <button className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors">
                      Review repository
                    </button>
                    <button className="w-full text-left p-2 bg-card hover:bg-muted rounded-lg text-sm text-foreground transition-colors">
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
    </>
  );
}
