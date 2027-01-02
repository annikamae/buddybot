// SERVER-ONLY. Lets BuddyBot act on GitHub as its own bot account, through a
// GitHub App. Setup steps are in the README.
import 'server-only';
import { createPrivateKey } from 'crypto';
import { SignJWT } from 'jose';
import { ContributorError, FileChange, TreeEntry } from '@/lib/edits';

const TIMEOUT_MS = 15000;

function config(): { appId: string; privateKey: string } | null {
  const appId = process.env.GITHUB_APP_ID?.trim();
  // Hosting dashboards often store the key on one line with \n written out.
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  return appId && privateKey ? { appId, privateKey } : null;
}

export function isGitHubAppConfigured(): boolean {
  return config() !== null;
}

async function request(path: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const base = process.env.GITHUB_API_URL || 'https://api.github.com';
  try {
    return await fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'BuddyBot/2.0',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ContributorError('GitHub did not answer in time. Try again.');
  }
}

async function api(path: string, token: string, init?: { method?: string; body?: unknown }): Promise<any> {
  const response = await request(path, token, init);
  if (response.ok) return response.status === 204 ? null : response.json();
  const detail = await response.json().then((d) => d?.message, () => '');
  console.error(`GitHub App request failed: ${init?.method ?? 'GET'} ${path} -> ${response.status} ${detail}`);
  if (response.status === 401) throw new ContributorError('GitHub rejected BuddyBot’s app credentials. Check GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY.');
  if (response.status === 403 || response.status === 429) {
    throw new ContributorError(
      response.headers.get('x-ratelimit-remaining') === '0'
        ? 'GitHub’s rate limit was reached. Try again later.'
        : 'GitHub refused. The app needs read and write access to Contents and Pull requests.'
    );
  }
  throw new ContributorError(`GitHub returned an error (${response.status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}.`);
}

async function appToken(): Promise<string> {
  const settings = config();
  if (!settings) throw new ContributorError('The GitHub App is not set up yet.');
  let key;
  try {
    key = createPrivateKey(settings.privateKey);
  } catch {
    throw new ContributorError('GITHUB_APP_PRIVATE_KEY is not a valid private key.');
  }
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(settings.appId)
    .setIssuedAt(now - 60) // allow for clock differences
    .setExpirationTime(now + 540)
    .sign(key);
}

export interface AppStatus {
  name: string;
  installUrl: string;
  repositories: string[];
}

export async function getAppStatus(): Promise<AppStatus> {
  const jwt = await appToken();
  const [app, installations] = await Promise.all([api('/app', jwt), api('/app/installations?per_page=100', jwt)]);
  const lists = await Promise.all(
    installations
      .filter((i: any) => !i.suspended_at)
      .map(async (i: any) => {
        const { token } = await api(`/app/installations/${i.id}/access_tokens`, jwt, {
          method: 'POST',
          body: { permissions: { metadata: 'read' } },
        });
        const names: string[] = [];
        for (let page = 1; page <= 5; page++) {
          const { repositories } = await api(`/installation/repositories?per_page=100&page=${page}`, token);
          names.push(...repositories.filter((r: any) => !r.archived).map((r: any) => r.full_name));
          if (repositories.length < 100) break;
        }
        return names;
      })
  );
  return {
    name: app.name,
    installUrl: `https://github.com/apps/${app.slug}/installations/new`,
    repositories: lists.flat().sort((a, b) => a.localeCompare(b)),
  };
}

// A connection to one repository, with a one-hour token that works only there.
export class RepoClient {
  private constructor(
    readonly repo: string,
    readonly defaultBranch: string,
    private readonly token: string
  ) {}

  static async connect(repo: string, access: 'read' | 'write'): Promise<RepoClient> {
    if (typeof repo !== 'string' || !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repo) || /\/\.{1,2}$/.test(repo)) {
      throw new ContributorError('Choose a repository first.');
    }
    const jwt = await appToken();
    const found = await request(`/repos/${repo}/installation`, jwt);
    if (found.status === 404) throw new ContributorError(`BuddyBot has not been added to ${repo}.`);
    if (!found.ok) throw new ContributorError(`GitHub returned an error (${found.status}) for ${repo}.`);
    const { id } = await found.json();
    const { token } = await api(`/app/installations/${id}/access_tokens`, jwt, {
      method: 'POST',
      body: {
        repositories: [repo.split('/')[1]],
        permissions: {
          metadata: 'read',
          ...(access === 'write' ? { contents: 'write', pull_requests: 'write' } : { contents: 'read' }),
        },
      },
    });
    const info = await api(`/repos/${repo}`, token);
    return new RepoClient(repo, info.default_branch, token);
  }

  private call(path: string, init?: { method?: string; body?: unknown }) {
    return api(`/repos/${this.repo}${path}`, this.token, init);
  }

  async headSha(): Promise<string> {
    const ref = await this.call(`/git/ref/heads/${this.defaultBranch.split('/').map(encodeURIComponent).join('/')}`);
    return ref.object.sha;
  }

  async tree(commit: string): Promise<{ sha: string; entries: TreeEntry[] }> {
    const { tree } = await this.call(`/git/commits/${commit}`);
    const data = await this.call(`/git/trees/${tree.sha}?recursive=1`);
    if (data.truncated) throw new ContributorError('This repository has too many files for BuddyBot to edit safely.');
    return { sha: tree.sha, entries: data.tree };
  }

  // Null for files that are not valid UTF-8 text, which editing would corrupt.
  async readText(blobSha: string): Promise<string | null> {
    const blob = await this.call(`/git/blobs/${blobSha}`);
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.from(blob.content, 'base64'));
    } catch {
      return null;
    }
  }

  async openPullRequest(options: {
    baseSha: string;
    tree: { sha: string; entries: TreeEntry[] };
    changes: FileChange[];
    branch: string;
    title: string;
    body: string;
  }): Promise<{ number: number; url: string }> {
    const { baseSha, tree, changes, branch, title, body } = options;
    const modes = new Map(tree.entries.map((e) => [e.path, e.mode]));
    const newTree = await this.call('/git/trees', {
      method: 'POST',
      body: {
        base_tree: tree.sha,
        tree: changes.map((c) => ({ path: c.path, mode: modes.get(c.path) ?? '100644', type: 'blob', content: c.after })),
      },
    });
    // With no author given, GitHub credits the app's bot account and signs the commit.
    const commit = await this.call('/git/commits', {
      method: 'POST',
      body: { message: title, tree: newTree.sha, parents: [baseSha] },
    });
    await this.call('/git/refs', { method: 'POST', body: { ref: `refs/heads/${branch}`, sha: commit.sha } });
    try {
      const pr = await this.call('/pulls', { method: 'POST', body: { title, body, head: branch, base: this.defaultBranch } });
      return { number: pr.number, url: pr.html_url };
    } catch (error) {
      // Don't leave a branch behind that no pull request points to.
      await this.call(`/git/refs/heads/${branch}`, { method: 'DELETE' }).catch(() => {});
      throw error;
    }
  }
}
