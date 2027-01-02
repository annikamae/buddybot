import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPairSync, verify } from 'crypto';
import { applyEdits, checkChanges, excerpt, isEditablePath, listPaths, parseReply, FileChange, TreeEntry } from '@/lib/edits';
import { publishChange } from '@/lib/contributor';

vi.mock('server-only', () => ({}));

const blob = (path: string, extra: Partial<TreeEntry> = {}): TreeEntry => ({ path, mode: '100644', type: 'blob', sha: `sha-${path}`, size: 10, ...extra });
const block = (path: string, search: string, replace: string) => `FILE: ${path}\n<<<<<<< SEARCH\n${search}\n=======\n${replace}\n>>>>>>> REPLACE\n`;
const run = (reply: string, files: Record<string, string>, tree = Object.keys(files).map((p) => blob(p))) => {
  const changes = applyEdits(parseReply(reply).edits, new Map(Object.entries(files)), tree);
  checkChanges(changes, tree);
  return changes;
};
const change = (path: string, after: string, before = '', isNew = true): FileChange => ({ path, before, after, isNew });

describe('model edits', () => {
  it('parses the reply and applies several edits to one file', () => {
    const reply = `TITLE: Fix it\nSUMMARY: One.\nTwo.\n${block('a.ts', 'one', 'ONE $& $1')}${block('a.ts', 'three', 'x\n=======\ny')}`;
    expect(parseReply(reply)).toMatchObject({ title: 'Fix it', summary: 'One.\nTwo.' });
    expect(run(reply, { 'a.ts': 'one\ntwo\nthree\n' })).toEqual([
      { path: 'a.ts', before: 'one\ntwo\nthree\n', after: 'ONE $& $1\ntwo\nx\n=======\ny\n', isNew: false },
    ]);
  });

  it('keeps Windows line endings', () => {
    expect(run(block('a.ts', 'one\ntwo', 'one\nnew\ntwo'), { 'a.ts': 'one\r\ntwo\r\n' })[0].after).toBe('one\r\nnew\r\ntwo\r\n');
  });

  it('creates files', () => {
    expect(run(block('docs/new.md', '', 'hi'), { 'a.ts': 'x' })).toEqual([change('docs/new.md', 'hi\n')]);
  });

  it('refuses edits that are cut off, ambiguous, unmatched, unread or empty', () => {
    expect(() => run('FILE: a.ts\n<<<<<<< SEARCH\none\n=======\ntw', { 'a.ts': 'one' })).toThrow(/cut off/);
    expect(() => run(block('a.ts', 'x', 'y'), { 'a.ts': 'x x' })).toThrow(/more than one/);
    expect(() => run(block('a.ts', 'nope', 'y'), { 'a.ts': 'x' })).toThrow(/does not match/);
    expect(() => run(block('a.ts', '', 'y'), { 'a.ts': 'x' })).toThrow(/does not match/);
    expect(() => run(block('b.ts', 'x', 'y'), { 'a.ts': 'x' }, [blob('a.ts'), blob('b.ts')])).toThrow(/without reading/);
    expect(() => run(block('c.ts', 'x', 'y'), { 'a.ts': 'x' })).toThrow(/does not exist/);
    expect(() => run(block('a.ts', 'x', 'x'), { 'a.ts': 'x' })).toThrow(/did not change/);
  });
});

describe('what may be changed', () => {
  it('protects workflows, secrets, git internals and paths outside the repo', () => {
    for (const path of [
      '.github/workflows/ci.yml', '.GitHub/Workflows/ci.yml', '.github/actions/x/action.yml', '.git/config', 'sub/.git/hooks/x', '.gitmodules',
      'CODEOWNERS', '.github/CODEOWNERS', '.env', 'app/.env.local', 'certs/key.pem', '.npmrc', 'package-lock.json',
      '../x', 'a/../b', '/etc/passwd', 'C:/x', 'a\\b', 'a//b', './a', '',
    ]) expect(isEditablePath(path), path).toBe(false);
    for (const path of ['src/a.ts', '.github/ISSUE_TEMPLATE.md', 'README.md', '.gitignore']) expect(isEditablePath(path), path).toBe(true);
  });

  it('refuses symlinks, clashes, credentials and hidden characters', () => {
    const tree = [blob('link', { mode: '120000' }), blob('README.md'), blob('src/a.ts'), blob('src', { type: 'tree', mode: '040000' }), blob('vendored', { type: 'commit', mode: '160000' })];
    const bad = (c: FileChange) => expect(() => checkChanges([c], tree), c.path);
    bad(change('link', 'x', 'y', false)).toThrow(/can’t be edited/);
    bad(change('src', 'x')).toThrow(/clashes/);
    bad(change('readme.md', 'x')).toThrow(/clashes/);
    bad(change('README.md/x', 'x')).toThrow(/clashes/);
    bad(change('vendored/x', 'x')).toThrow(/clashes/);
    bad(change('b.ts', `const t = "ghp_${'a'.repeat(36)}"`)).toThrow(/credential/);
    bad(change('b.ts', '-----BEGIN RSA PRIVATE KEY-----')).toThrow(/credential/);
    bad(change('b.ts', 'if (a\u202E) {')).toThrow(/hidden/);
    bad(change('src/a.ts', ' \n', 'x', false)).toThrow(/empty/);
    expect(() => checkChanges([change('src/b.ts', 'const password = getPassword();')], tree)).not.toThrow();
    expect(() => checkChanges([change('B.ts', 'x'), change('b.ts', 'x')], tree)).toThrow(/twice/);
    expect(() => checkChanges(Array.from({ length: 11 }, (_, i) => change(`n${i}.ts`, 'x')), tree)).toThrow(/more than 10/);
  });
});

describe('fitting a repository into the prompt', () => {
  it('prefers related paths and file parts, and stays in budget', () => {
    const paths = Array.from({ length: 500 }, (_, i) => `src/module${i}/index.ts`).concat('src/auth/login.ts');
    const list = listPaths(paths, 'fix the login form', 1000);
    expect(list).toContain('src/auth/login.ts');
    expect(list.length).toBeLessThanOrEqual(1000);
    const text = Array.from({ length: 900 }, (_, i) => (i === 700 ? 'function validateUsername() {}' : `line ${i}`)).join('\n');
    const part = excerpt(text, 'change validateUsername', 1500);
    expect(part).toContain('validateUsername');
    expect(part).toContain('line 0\n');
    expect(part).toContain('left out');
    expect(part.length).toBeLessThan(1600);
  });
});

describe('publishing', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const base = 'a'.repeat(40);
  let calls: Array<{ method: string; path: string; body: any }>;
  let failPulls: boolean;

  beforeEach(() => {
    calls = [];
    failPulls = false;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('GITHUB_APP_ID', '123');
    // GitHub hands out this older key format; dashboards often flatten it.
    vi.stubEnv('GITHUB_APP_PRIVATE_KEY', privateKey.export({ type: 'pkcs1', format: 'pem' }).toString().replace(/\n/g, '\\n'));
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      const path = url.replace('https://api.github.com', '');
      const method = init.method;
      const token = init.headers.Authorization.slice(7);
      calls.push({ method, path, body: init.body && JSON.parse(init.body) });
      if (path.includes('installation')) {
        const [h, p, sig] = token.split('.');
        expect(verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
        expect(JSON.parse(Buffer.from(p, 'base64url').toString()).iss).toBe('123');
      } else expect(token).toBe('repo-token');
      if (path === '/repos/o/r/installation') return Response.json({ id: 7 });
      if (path === '/app/installations/7/access_tokens') return Response.json({ token: 'repo-token' });
      if (path === '/repos/o/r') return Response.json({ default_branch: 'trunk' });
      if (path === `/repos/o/r/git/commits/${base}`) return Response.json({ tree: { sha: 'tree1' } });
      if (path.startsWith('/repos/o/r/git/trees/tree1')) return Response.json({ tree: [blob('run.sh', { mode: '100755' }), blob('.github/workflows/ci.yml')] });
      if (path.startsWith('/repos/o/r/git/blobs/')) return Response.json({ content: Buffer.from('old\n').toString('base64') });
      if (path === '/repos/o/r/pulls') return failPulls ? Response.json({ message: 'no' }, { status: 422 }) : Response.json({ number: 5, html_url: 'https://github.com/o/r/pull/5' });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json({ sha: 'new' });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const input = { repo: 'o/r', baseSha: base, title: 'Fix @someone’s script', summary: 'Hi @team', task: 'do it', changes: [{ path: 'run.sh', after: 'new\n' }] };
  const find = (method: string, path: string) => calls.find((c) => c.method === method && c.path.startsWith(path))?.body;

  it('asks for one repository, keeps file modes, and opens a pull request', async () => {
    const pr = await publishChange(input);
    expect(pr).toMatchObject({ number: 5, url: 'https://github.com/o/r/pull/5' });
    expect(pr.branch).toMatch(/^buddybot\/fix-.*-[0-9a-f]{6}$/);
    expect(find('POST', '/app/installations/7/access_tokens')).toEqual({ repositories: ['r'], permissions: { metadata: 'read', contents: 'write', pull_requests: 'write' } });
    expect(find('POST', '/repos/o/r/git/trees')).toEqual({ base_tree: 'tree1', tree: [{ path: 'run.sh', mode: '100755', type: 'blob', content: 'new\n' }] });
    expect(find('POST', '/repos/o/r/git/commits')).toMatchObject({ parents: [base] });
    const body = find('POST', '/repos/o/r/pulls');
    expect(body).toMatchObject({ base: 'trunk', head: pr.branch });
    expect(body.title + body.body).not.toMatch(/@(someone|team)/);
  });

  it('checks the browser’s copy again before writing anything', async () => {
    for (const changes of [
      [{ path: '.github/workflows/ci.yml', after: 'x' }],
      [{ path: 'a.ts', after: `ghp_${'a'.repeat(36)}` }],
      [],
      'nope',
    ]) await expect(publishChange({ ...input, changes })).rejects.toThrow();
    await expect(publishChange({ ...input, repo: 'o/..' })).rejects.toThrow(/Choose/);
    await expect(publishChange({ ...input, baseSha: '../x' })).rejects.toThrow(/not valid/);
    expect(calls.some((c) => c.path.includes('/git/') && c.method === 'POST')).toBe(false);
  });

  it('removes the branch when the pull request cannot be opened', async () => {
    failPulls = true;
    await expect(publishChange(input)).rejects.toThrow(/422/);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: expect.stringContaining('/git/refs/heads/buddybot/') });
  });
});
