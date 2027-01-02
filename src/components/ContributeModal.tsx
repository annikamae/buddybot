'use client';

import { useEffect, useMemo, useState, FormEvent } from 'react';
import { structuredPatch } from 'diff';
import { ExternalLink, GitPullRequest } from 'lucide-react';
import { Modal } from './Modal';
import type { Proposal } from '@/lib/contributor';
import type { FileChange } from '@/lib/edits';

const SETUP_URL = 'https://github.com/annikamae/buddybot#contribute-to-a-repository';

type Status =
  | { state: 'loading' }
  | { state: 'failed'; error: string }
  | { state: 'unconfigured' }
  | { state: 'ready'; installUrl: string; repositories: string[] };

async function call<T>(init?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      '/api/contribute',
      init ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init) } : undefined
    );
  } catch {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data as T;
  if (res.status === 401) throw new Error('Your session has expired. Reload the page and sign in again.');
  if (res.status === 504) throw new Error('This took too long. Try a smaller change or a faster model.');
  throw new Error(data.error || `Something went wrong (HTTP ${res.status}).`);
}

function FileDiff({ change }: { change: FileChange }) {
  const hunks = useMemo(
    () => structuredPatch(change.path, change.path, change.before, change.after, '', '', { context: 3 }).hunks,
    [change]
  );
  return (
    <section className="panel overflow-hidden" aria-label={`Changes to ${change.path}`}>
      <h3 className="flex items-center justify-between gap-3 border-b border-line/15 px-3.5 py-2 text-xs">
        <span className="min-w-0 break-all font-mono">{change.path}</span>
        <span className="flex-none text-muted-foreground">{change.isNew ? 'New file' : 'Edited'}</span>
      </h3>
      <div className="max-h-[38dvh] overflow-auto py-1.5 font-mono text-xs leading-5 tracking-normal">
        <div className="w-max min-w-full">
          {hunks.map((hunk, h) => (
            <div key={h}>
              <div className="px-3.5 text-muted-foreground">Line {hunk.newStart}</div>
              {hunk.lines.map((line, i) => (
                <div key={i} className={`whitespace-pre px-3.5 ${line[0] === '+' ? 'diff-add' : line[0] === '-' ? 'diff-remove' : ''}`}>
                  {line}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ContributeModal({ model, onClose }: { model: string; onClose: () => void }) {
  const [status, setStatus] = useState<Status>({ state: 'loading' });
  const [repo, setRepo] = useState('');
  const [task, setTask] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<{ number: number; url: string } | null>(null);

  useEffect(() => {
    call<{ configured: boolean; installUrl: string; repositories: string[] }>().then(
      (data) => {
        if (!data.configured) return setStatus({ state: 'unconfigured' });
        setStatus({ state: 'ready', installUrl: data.installUrl, repositories: data.repositories });
        setRepo((current) => current || data.repositories[0] || '');
      },
      (e: Error) => setStatus({ state: 'failed', error: e.message })
    );
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const propose = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const result = await call<Proposal>({ action: 'propose', repo, task, model });
      setProposal(result);
      setTitle(result.title);
    });
  };

  const publish = (e: FormEvent) => {
    e.preventDefault();
    if (!proposal) return;
    run(async () => {
      const { baseSha, summary, changes } = proposal;
      setOpened(
        await call({
          action: 'publish', repo: proposal.repo, baseSha, summary, task, title,
          changes: changes.map(({ path, after }) => ({ path, after })),
        })
      );
    });
  };

  const alert = error && <p role="alert" className="whitespace-pre-wrap break-words text-sm text-destructive">{error}</p>;

  return (
    // While there is work to lose, only the buttons close the window.
    <Modal title="Contribute to a repository" onClose={onClose} wide={!!proposal && !opened} locked={busy || (!!proposal && !opened)}>
      {opened ? (
        <div className="space-y-4">
          <p className="text-sm">Pull request #{opened.number} is open. Review and merge it on GitHub when you’re ready.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="glass-btn">Done</button>
            <a href={opened.url} target="_blank" rel="noopener noreferrer" className="glass-btn glass-btn-primary">
              View pull request <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : proposal ? (
        <form onSubmit={publish} className="flex min-h-0 flex-col gap-4">
          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain pr-1">
            <p className="text-sm text-muted-foreground">
              Nothing is on GitHub yet. Check every change before you open the pull request into {proposal.repo} ({proposal.baseBranch}).
            </p>
            <div>
              <label htmlFor="pr-title" className="field-label">Pull request title</label>
              <input id="pr-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required className="field" />
            </div>
            {proposal.summary && <p className="whitespace-pre-wrap break-words text-sm">{proposal.summary}</p>}
            {proposal.notes.map((note) => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
            {proposal.changes.map((change) => <FileDiff key={change.path} change={change} />)}
          </div>
          {alert}
          <div className="flex flex-none flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="glass-btn">Discard</button>
            <button type="button" onClick={() => { setProposal(null); setError(''); }} disabled={busy} className="glass-btn">Change request</button>
            <button type="submit" disabled={busy} className="glass-btn glass-btn-primary">
              <GitPullRequest size={15} aria-hidden="true" />
              {busy ? 'Opening…' : 'Open pull request'}
            </button>
          </div>
        </form>
      ) : status.state === 'loading' ? (
        <p role="status" className="py-6 text-center text-sm text-muted-foreground">Connecting to GitHub…</p>
      ) : status.state === 'failed' ? (
        <p role="alert" className="text-sm text-destructive">{status.error}</p>
      ) : status.state === 'unconfigured' ? (
        <div className="space-y-4 text-sm">
          <p>BuddyBot needs its own GitHub App before it can open pull requests. This is a one-time setup.</p>
          <a href={SETUP_URL} target="_blank" rel="noopener noreferrer" className="glass-btn glass-btn-primary">
            Setup steps <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      ) : status.repositories.length === 0 ? (
        <div className="space-y-4 text-sm">
          <p>BuddyBot hasn’t been added to any repositories yet. Choose which ones it may work on, then open this window again.</p>
          <a href={status.installUrl} target="_blank" rel="noopener noreferrer" className="glass-btn glass-btn-primary">
            Choose repositories <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      ) : (
        <form onSubmit={propose} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Describe one small change. BuddyBot shows you its edits first, and never merges anything.
          </p>
          <div>
            <label htmlFor="contribute-repo" className="field-label">Repository</label>
            <select id="contribute-repo" value={repo} onChange={(e) => setRepo(e.target.value)} disabled={busy} className="field">
              {status.repositories.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <a href={status.installUrl} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-xs text-primary underline underline-offset-2">
              Add or remove repositories
            </a>
          </div>
          <div>
            <label htmlFor="contribute-task" className="field-label">What should change?</label>
            <textarea
              id="contribute-task"
              value={task}
              onChange={(e) => setTask(e.target.value)}
              placeholder="Add a maximum length check to the username field in src/login.ts"
              rows={4}
              maxLength={2000}
              required
              disabled={busy}
              className="field resize-y"
            />
          </div>
          {alert}
          <div className="flex items-center justify-end gap-2">
            <span role="status" className="mr-auto text-xs text-muted-foreground">
              {busy ? 'Reading the code and writing edits. This can take a minute.' : ''}
            </span>
            <button type="button" onClick={onClose} className="glass-btn">Cancel</button>
            <button type="submit" disabled={busy || !task.trim()} className="glass-btn glass-btn-primary">
              {busy ? 'Working…' : 'Propose changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
