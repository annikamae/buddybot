import { GitHubReviewResult } from '@/types';

const GITHUB_API = 'https://api.github.com';
const MAX_FILES = 20;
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
  /-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/gi,
];

function redactSecrets(text: string): string {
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

async function fetchWithRetry(url: string, options: RequestInit = {}, retries = 3): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'BuddyBot/1.0',
        ...options.headers,
      },
    });

    if (response.ok || response.status !== 403) {
      return response;
    }

    // Rate limited, wait and retry
    const resetTime = response.headers.get('X-RateLimit-Reset');
    if (resetTime) {
      const waitMs = Math.max(0, (parseInt(resetTime, 10) * 1000) - Date.now()) + 1000;
      await new Promise((r) => setTimeout(r, Math.min(waitMs, 60000)));
    } else {
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw new Error('GitHub API rate limited or unavailable');
}

export function selectRepoFiles(paths: string[]): string[] {
  return paths
    .filter((p) => !IGNORE_PATTERNS.some((re) => re.test(p)))
    .sort((a, b) => getFilePriority(a) - getFilePriority(b))
    .slice(0, MAX_FILES);
}

export async function fetchGitHubRepository(
  url: string
): Promise<GitHubReviewResult> {
  // Parse URL: https://github.com/owner/repo/tree/branch/path
  const match = url.match(/^https?:\/\/github\.com\/([^\/]+)\/([^\/]+)(?:\/tree\/([^\/]+))?(?:\/(.+))?/);
  if (!match) {
    throw new Error('Invalid GitHub repository URL. Use format: https://github.com/owner/repo[/tree/branch[/path]]');
  }

  const [, owner, repo, branch = 'main', path = ''] = match;
  const apiPath = path ? `repos/${owner}/${repo}/contents/${encodeURIComponent(path)}` : `repos/${owner}/${repo}/contents`;
  const branchParam = branch !== 'main' ? `?ref=${encodeURIComponent(branch)}` : '';

  // Get repository tree to find all files
  const treeUrl = `${GITHUB_API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const treeResponse = await fetchWithRetry(treeUrl);

  if (!treeResponse.ok) {
    if (treeResponse.status === 404) {
      throw new Error('Repository not found or not public');
    }
    throw new Error(`GitHub API error: ${treeResponse.status}`);
  }

  const treeData = await treeResponse.json();
  const allFiles = selectRepoFiles(
    treeData.tree.filter((item: any) => item.type === 'blob').map((item: any) => item.path)
  );

  const notes: string[] = [];
  const filesContent: string[] = [];
  let totalChars = 0;

  for (const filePath of allFiles) {
    if (totalChars >= MAX_TOTAL_CHARS) {
      notes.push(`Stopped at ${MAX_TOTAL_CHARS} character limit (${allFiles.length} files available)`);
      break;
    }

    const fileUrl = `${GITHUB_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(filePath)}${branchParam}`;
    try {
      const fileResponse = await fetchWithRetry(fileUrl);
      if (!fileResponse.ok) continue;

      const fileData = await fileResponse.json();
      if (fileData.encoding === 'base64' && fileData.content) {
        const content = Buffer.from(fileData.content, 'base64').toString('utf-8');
        const remaining = MAX_TOTAL_CHARS - totalChars;
        const truncated = content.slice(0, Math.min(FILE_CHAR_LIMIT, remaining));
        const redacted = redactSecrets(truncated);
        filesContent.push(`\n--- ${filePath} ---\n${redacted}`);
        totalChars += redacted.length;
      }
    } catch {
      // Skip files that can't be fetched
    }
  }

  if (filesContent.length === 0) {
    notes.push('No readable files found in repository');
  }

  return {
    owner,
    repository: repo,
    branch,
    files: filesContent,
    notes,
  };
}
