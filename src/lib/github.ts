import { GitHubReviewResult } from '@/types';

const GITHUB_API = 'https://api.github.com';
const GITHUB_RAW = 'https://raw.githubusercontent.com';
const REQUEST_TIMEOUT_MS = 10000;
const MAX_FILES = 20;
// Files are downloaded whole before being cut, so huge ones are skipped.
const MAX_FILE_BYTES = 500_000;
// Branch names may contain slashes; this is how many URL segments to try.
const MAX_BRANCH_SEGMENTS = 4;
export const MAX_TOTAL_CHARS = 20000;
export const FILE_CHAR_LIMIT = 2000;

export const IGNORE_PATTERNS = [
  /(^|\/)(node_modules|dist|build|vendor|\.next|coverage|__pycache__)\//,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|go\.sum|composer\.lock|Gemfile\.lock|uv\.lock)$/,
  /\.lock$/,
  /\.(png|jpe?g|gif|webp|ico|bmp|pdf|zip|gz|tar|woff2?|ttf|eot|mp[34]|wav|exe|dll|so|bin|pyc|wasm|onnx|pt|ipynb|csv|parquet)$/i,
  /\.(snap|d\.ts)$/,
  /(^|\/)(generated|__generated__)\//,
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /Cargo\.lock$/,
  /poetry\.lock$/,
  /\.min\.(js|css)$/,
  /\.map$/,
  /\.svg$/,
];

const PRIORITY_EXTENSIONS = [
  '.md', '.txt', '.rst', '.py', '.js', '.ts', '.java', '.go', '.rs',
  '.cpp', '.c', '.h', '.cs', '.php', '.rb', '.swift', '.kt', '.scala',
  '.yaml', '.yml', '.json', '.toml', '.ini', '.cfg', '.conf', '.xml',
  '.html', '.css', '.scss', '.sql', '.sh', '.bash', '.dockerfile',
];

const PRIORITY_FILENAMES = [
  'readme', 'license', 'security', 'contributing', 'changelog', 'changes',
  'code_of_conduct', 'conduct', 'maintainers', 'authors', 'credits',
  'dockerfile', 'makefile', 'cmakelists', 'build.gradle', 'pom.xml',
  'package.json', 'requirements.txt', 'pyproject.toml', 'cargo.toml',
  'go.mod', 'setup.py', 'setup.cfg', 'tox.ini',
];

const SECRET_PATTERNS = [
  /(api[_-]?key|apikey|secret[_-]?key|access[_-]?token|auth[_-]?token)['"\s:=]+[a-zA-Z0-9_\-]{20,}/gi,
  /(password|passwd|pwd)['"\s:=]+[^\s'"]{8,}/gi,
  /(aws[_-]?access[_-]?key|aws[_-]?secret)[\s:=]+[A-Z0-9]{16,}/gi,
  /(ghp|github_pat)_[a-zA-Z0-9]{36,}/gi,
  /(sk|pk)_(live|test)_[a-zA-Z0-9]{24,}/gi,
  // The whole key, or everything after BEGIN when the END line is missing.
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY[A-Z ]*-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY[A-Z ]*-----|$)/gi,
];

export function redactSecrets(text: string): string {
  let result = text;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, '[REDACTED]');
  }
  return result;
}

function getFilePriority(filepath: string): number {
  const lower = filepath.toLowerCase();
  const name = lower.split('/').pop() || '';

  if (PRIORITY_FILENAMES.some((p) => name.startsWith(p))) return 0;

  const ext = '.' + (name.split('.').pop() || '');
  const priorityIdx = PRIORITY_EXTENSIONS.indexOf(ext);
  if (priorityIdx >= 0) return 1 + priorityIdx;

  return 100;
}

async function fetchWithTimeout(url: string, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(url, {
    headers: { 'User-Agent': 'BuddyBot/2.0', ...headers },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export interface RepoTarget {
  owner: string;
  repo: string;
  // "HEAD" means the repository's default branch, whatever it is called.
  ref: string;
  path: string;
}

// Accepts https://github.com/owner/repo[.git][/tree|blob/branch[/path]]
export function parseGitHubUrl(url: string): RepoTarget {
  const match = url
    .trim()
    .replace(/[?#].*$/, '')
    .match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/]+)(?:\/(.+?))?)?\/*$/i);
  if (!match) {
    throw new Error('Invalid GitHub repository URL. Use format: https://github.com/owner/repo[/tree/branch[/path]]');
  }
  const [, owner, repo, ref, path] = match;
  return { owner, repo, ref: ref ? decodeURIComponent(ref) : 'HEAD', path: path ? decodeURIComponent(path) : '' };
}

export function selectRepoFiles(paths: string[]): string[] {
  return paths
    .filter((p) => !IGNORE_PATTERNS.some((re) => re.test(p)))
    .sort((a, b) => getFilePriority(a) - getFilePriority(b))
    .slice(0, MAX_FILES);
}

function fetchTree(owner: string, repo: string, ref: string): Promise<Response> {
  return fetchWithTimeout(
    `${GITHUB_API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    { Accept: 'application/vnd.github.v3+json' }
  );
}

export async function fetchGitHubRepository(
  url: string
): Promise<GitHubReviewResult> {
  const target = parseGitHubUrl(url);
  const { owner, repo } = target;
  let { ref, path } = target;

  // One API call for the file list. File contents come from the raw host, which
  // does not count against the 60 requests/hour unauthenticated API limit.
  let treeResponse = await fetchTree(owner, repo, ref);

  // A URL doesn't say where the branch ends and the folder begins, so for
  // tree/feature/login/src try "feature", then "feature/login", and so on.
  for (let i = 1; treeResponse.status === 404 && path && i < MAX_BRANCH_SEGMENTS; i++) {
    const [segment, ...rest] = path.split('/');
    ref = `${ref}/${segment}`;
    path = rest.join('/');
    treeResponse = await fetchTree(owner, repo, ref);
  }

  if (!treeResponse.ok) {
    if (treeResponse.status === 404) throw new Error('Repository or branch not found, or not public');
    if (treeResponse.status === 409) throw new Error('Repository is empty');
    if (treeResponse.status === 403 || treeResponse.status === 429) {
      throw new Error('GitHub rate limit reached. Try again later.');
    }
    throw new Error(`GitHub API error: ${treeResponse.status}`);
  }

  const treeData = await treeResponse.json();
  const files: Array<{ path: string; size?: number }> = treeData.tree.filter(
    (item: any) => item.type === 'blob' && (!path || item.path === path || item.path.startsWith(`${path}/`))
  );
  const small = files.filter((f) => (f.size ?? 0) <= MAX_FILE_BYTES);
  const selected = selectRepoFiles(small.map((f) => f.path));

  const contents = await Promise.all(
    selected.map(async (filePath) => {
      try {
        const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
        const response = await fetchWithTimeout(`${GITHUB_RAW}/${owner}/${repo}/${encodeURIComponent(ref)}/${encodedPath}`);
        return response.ok ? await response.text() : null;
      } catch {
        return null; // Skip files that can't be fetched
      }
    })
  );

  const notes: string[] = [`Sampled ${selected.length} of ${files.length} files.`];
  if (small.length < files.length) {
    notes.push(`Skipped ${files.length - small.length} files over ${MAX_FILE_BYTES / 1000}KB.`);
  }
  const filesContent: string[] = [];
  let totalChars = 0;

  for (let i = 0; i < selected.length; i++) {
    const content = contents[i];
    if (content === null) continue;
    if (totalChars >= MAX_TOTAL_CHARS) {
      notes.push(`Stopped at ${MAX_TOTAL_CHARS} character limit`);
      break;
    }
    // Redact before truncating so a secret cut in half can't slip past the patterns.
    const text = redactSecrets(content).slice(0, Math.min(FILE_CHAR_LIMIT, MAX_TOTAL_CHARS - totalChars));
    filesContent.push(`\n--- ${selected[i]} ---\n${text}`);
    totalChars += text.length;
  }

  if (filesContent.length === 0) {
    throw new Error('No readable files found in repository');
  }

  return {
    owner,
    repository: repo,
    branch: ref === 'HEAD' ? 'default branch' : ref,
    files: filesContent,
    notes,
  };
}
