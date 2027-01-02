import { describe, it, expect, vi } from 'vitest';
import { FreeLLMProvider } from '@/lib/providers/freellm-provider';
import { migrateStoredSelection, sanitizeModelId, rankChatModels, DEFAULT_CHAT_MODEL } from '@/lib/model-policy';
import { budgetMessages, fairShares, isLengthError, shortenedFiles } from '@/lib/context-budget';
import { selectRepoFiles, parseGitHubUrl, fetchGitHubRepository, MAX_TOTAL_CHARS } from '@/lib/github';
import DOMPurify from 'isomorphic-dompurify';
import { SANITIZE_OPTIONS, markdownToHtml } from '@/lib/markdown';
import { fitImage } from '@/lib/attachments';
import { isGlobalIp } from '@/lib/url-validator';
import { searchKnowledgeBase } from '@/lib/rag';
import { mergeHistory, parseHistory, serializeHistory } from '@/lib/chat-history';
import { streamWithProviders, orderProviders } from '@/lib/providers/router';
import { ChatProvider, ChatMessage, ChatCompletionChunk, ModelInfo } from '@/lib/providers/types';

vi.mock('server-only', () => ({}));

class FakeProvider extends ChatProvider {
  calls: Array<{ model: string; chars: number }> = [];
  constructor(
    readonly name: string,
    readonly models: ModelInfo[],
    private behave: (model: string, chars: number) => { status: number; message: string } | null
  ) {
    super();
  }
  isAvailable() {
    return true;
  }
  async *streamChat(messages: ChatMessage[], model: string): AsyncIterable<ChatCompletionChunk> {
    const chars = messages.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : 0), 0);
    this.calls.push({ model, chars });
    const failure = this.behave(model, chars);
    if (failure) throw Object.assign(new Error(failure.message), { status: failure.status });
    yield { content: 'ok' };
    yield { content: '', done: true };
  }
}

async function collect(it: AsyncIterable<ChatCompletionChunk>) {
  const out: ChatCompletionChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

const LENGTH = { status: 400, message: 'Please reduce the length of the messages or completion.' };

describe('stale model migration', () => {
  it('replaces persisted allam-2-7b with the default', () => {
    const sel = migrateStoredSelection(JSON.stringify({ model: 'allam-2-7b', visionModel: 'whisper-large-v3' }));
    expect(sel.model).toBe(DEFAULT_CHAT_MODEL);
    expect(sel.visionModel).toMatch(/vision/);
  });
  it('survives corrupt storage and never picks blocked models from discovery', () => {
    expect(migrateStoredSelection('{not json').model).toBe(DEFAULT_CHAT_MODEL);
    const avail = [{ id: 'allam-2-7b' }, { id: 'whisper-large-v3' }, { id: 'openai/gpt-oss-120b' }];
    expect(sanitizeModelId('allam-2-7b', avail)).toBe('openai/gpt-oss-120b');
    expect(rankChatModels(avail).map((m) => m.id)).toEqual(['openai/gpt-oss-120b']);
  });
});

describe('repo payload budget', () => {
  it('skips lockfiles/binaries/generated files and caps count', () => {
    const paths = [
      'package-lock.json', 'logo.png', 'node_modules/x/index.js', 'dist/app.js',
      'src/types.d.ts', 'README.md', 'src/main.py',
      ...Array.from({ length: 100 }, (_, i) => `src/f${i}.ts`),
    ];
    const picked = selectRepoFiles(paths);
    expect(picked.length).toBeLessThanOrEqual(20);
    expect(picked[0]).toBe('README.md');
    for (const bad of ['package-lock.json', 'logo.png', 'node_modules/x/index.js', 'dist/app.js', 'src/types.d.ts']) {
      expect(picked).not.toContain(bad);
    }
    expect(MAX_TOTAL_CHARS).toBeLessThanOrEqual(20000);
  });
  it('truncates oversized history and system context', () => {
    const msgs = [
      { role: 'system', content: 'x'.repeat(200000) },
      { role: 'user', content: 'y'.repeat(200000) },
    ];
    const total = (m: typeof msgs) => m.reduce((n, x) => n + x.content.length, 0);
    expect(total(budgetMessages(msgs))).toBeLessThan(20000);
    expect(total(budgetMessages(msgs, 'aggressive'))).toBeLessThan(6000);
  });
});

describe('length retry and fallback', () => {
  const big: ChatMessage[] = [
    { role: 'system', content: 'S'.repeat(60000) },
    { role: 'user', content: 'review' },
  ];

  it('retries once with trimmed context on a 400 length error', async () => {
    const p = new FakeProvider('groq', [{ id: 'llama-3.3-70b-versatile', provider: 'groq' }], (_m, chars) =>
      chars > 8000 ? LENGTH : null
    );
    const out = await collect(streamWithProviders([p], big, 'llama-3.3-70b-versatile'));
    expect(p.calls).toHaveLength(2);
    expect(p.calls[1].chars).toBeLessThan(p.calls[0].chars);
    const done = out.find((c) => c.done)!;
    expect(done.error).toBeUndefined();
    expect(done.meta?.notices.join(' ')).toMatch(/trimmed/);
  });

  it('never routes to allam-2-7b and falls back to the next provider', async () => {
    const groq = new FakeProvider(
      'groq',
      [{ id: 'allam-2-7b', provider: 'groq' }, { id: 'llama-3.3-70b-versatile', provider: 'groq' }],
      () => ({ status: 429, message: 'rate limited' })
    );
    const gateway = new FakeProvider('freellm', [{ id: 'free-fast', provider: 'freellm' }], () => null);
    const out = await collect(streamWithProviders([groq, gateway], big, 'llama-3.3-70b-versatile'));
    expect(groq.calls.map((c) => c.model)).not.toContain('allam-2-7b');
    expect(gateway.calls).toHaveLength(1);
    expect(out.find((c) => c.done)?.meta).toMatchObject({ provider: 'freellm', model: 'free-fast' });
  });

  it('reports a compact error when everything fails', async () => {
    const p = new FakeProvider('groq', [{ id: 'llama-3.3-70b-versatile', provider: 'groq' }], () => LENGTH);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const out = await collect(streamWithProviders([p], big, 'llama-3.3-70b-versatile'));
    expect(out.at(-1)?.error).toMatch(/No configured LLM provider/);
    expect(out.at(-1)?.error).not.toMatch(/invalid_request_error/);
  });

  it('honours provider ordering', () => {
    const ordered = orderProviders([{ name: 'groq' }, { name: 'freellm' }], 'freellm,groq');
    expect(ordered.map((p) => p.name)).toEqual(['freellm', 'groq']);
  });
});

describe('follow-up after an error turn', () => {
  it('drops stored error blobs so they cannot poison the next request', () => {
    const blob = 'Error: No configured LLM provider could complete this request. groq (allam-2-7b, HTTP 400): ' + 'z'.repeat(30000);
    const out = budgetMessages([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'review https://github.com/a/b' },
      { role: 'assistant', content: blob },
      { role: 'user', content: 'Expound the cause of error' },
    ]);
    expect(out.map((m) => m.role)).toEqual(['system', 'user', 'user']);
    expect(isLengthError(400, 'Please reduce the length of the messages or completion.')).toBe(true);
  });
});

describe('attached file budget', () => {
  it('gives the latest message the room a short system prompt leaves', () => {
    const [, user] = budgetMessages([
      { role: 'system', content: 'short' },
      { role: 'user', content: 'x'.repeat(12000) },
    ]);
    expect(user.content).toHaveLength(12000);
  });
});

describe('github repository fetch', () => {
  it('parses repo, .git, tree and blob URLs, defaulting to the default branch', () => {
    expect(parseGitHubUrl('https://github.com/o/r')).toEqual({ owner: 'o', repo: 'r', ref: 'HEAD', path: '' });
    expect(parseGitHubUrl('https://github.com/o/my.repo.git/')).toMatchObject({ repo: 'my.repo', ref: 'HEAD' });
    expect(parseGitHubUrl('https://github.com/o/r/tree/dev/src/lib?x=1')).toMatchObject({ ref: 'dev', path: 'src/lib' });
    expect(() => parseGitHubUrl('https://evil.com/github.com/o/r')).toThrow(/Invalid GitHub/);
  });

  it('uses one API call, honours the path, and redacts secrets', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      if (url.startsWith('https://api.github.com')) {
        return Response.json({ tree: ['src/a b.ts', 'src/c.ts', 'other.ts'].map((path) => ({ type: 'blob', path })) });
      }
      return new Response(`api_key = "${'a'.repeat(30)}"`);
    });
    try {
      const result = await fetchGitHubRepository('https://github.com/o/r/tree/master/src');
      expect(urls.filter((u) => u.includes('api.github.com'))).toHaveLength(1);
      expect(urls).toContain('https://raw.githubusercontent.com/o/r/master/src/a%20b.ts');
      expect(result.files).toHaveLength(2);
      expect(result.files.join()).not.toContain('aaaa');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fails fast when GitHub rate-limits', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 403 }));
    try {
      await expect(fetchGitHubRepository('https://github.com/o/r')).rejects.toThrow(/rate limit/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('url validation', () => {
  it('treats private, shared and multicast ranges as non-public', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '100.64.0.1', '198.18.0.1', '224.0.0.1']) {
      expect(isGlobalIp(ip), ip).toBe(false);
    }
    expect(isGlobalIp('93.184.216.34')).toBe(true);
  });
});

describe('knowledge base search', () => {
  it('ignores small talk and finds the topic in a question', () => {
    expect(searchKnowledgeBase('hey how are you')).toEqual([]);
    expect(searchKnowledgeBase('How do I prevent SQL injection?').some((c) => /injection/i.test(c.source))).toBe(true);
  });
});

describe('chat history', () => {
  it('round-trips messages without image data and survives corrupt storage', () => {
    const message = { id: '1', role: 'user' as const, content: 'hi', timestamp: 1, images: [{ name: 'a', mime: 'image/png', data: 'AAAA' }] };
    const raw = serializeHistory([message, { id: '2', role: 'assistant', content: '', timestamp: 2 }]);
    expect(raw).not.toContain('AAAA');
    expect(parseHistory(raw)).toEqual([{ id: '1', role: 'user', content: 'hi', timestamp: 1 }]);
    expect(parseHistory('{bad')).toEqual([]);
    expect(parseHistory('[{"id":1}]')).toEqual([]);
  });
});

describe('FreeLLM model discovery', () => {
  it('skips models the gateway cannot serve and falls back to its auto router', async () => {
    vi.stubEnv('FREELLM_BASE_URL', 'http://gateway.test/v1');
    vi.stubEnv('FREELLM_API_KEY', 'test');
    vi.stubGlobal('fetch', async () =>
      Response.json({
        data: [
          { id: 'llama-3.3-70b-instruct', available: false },
          { id: 'gpt-oss-120b', available: true },
          { id: 'auto', available: true },
        ],
      })
    );
    try {
      const models = await new FreeLLMProvider().listModels();
      expect(models.map((m) => m.id)).toEqual(['auto', 'gpt-oss-120b']);
      expect(sanitizeModelId('llama-3.3-70b-instruct', models)).toBe('auto');
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});

describe('reply sanitizing', () => {
  const render = (md: string) => DOMPurify.sanitize(markdownToHtml(md), SANITIZE_OPTIONS);

  it('drops everything that could load a remote file', () => {
    for (const html of [
      '![x](https://e.test/a)',
      '<video src="https://e.test/v" poster="https://e.test/p" autoplay></video>',
      '<audio src="https://e.test/a"></audio>',
      '<table background="https://e.test/b"><tr><td background="https://e.test/b">x</td></tr></table>',
      '<svg><image href="https://e.test/i"/></svg>',
      '<input type="image" src="https://e.test/n">',
      '<p style="background:url(https://e.test/s)">x</p>',
      '<iframe src="https://e.test/f"></iframe><link rel="stylesheet" href="https://e.test/c">',
    ]) {
      expect(render(html), html).not.toContain('e.test');
    }
  });

  it('keeps normal Markdown', () => {
    const html = render('# T\n\n[l](https://a.test) **b** `c`\n\n- [x] done\n\n|a|\n|:-:|\n|1|\n\n```js\nx\n```');
    for (const part of ['<h1>', 'href="https://a.test"', '<strong>', '<code>', 'type="checkbox"', '<td align="center">', '<pre>']) {
      expect(html).toContain(part);
    }
  });
});

describe('several attached files', () => {
  const files = ['A', 'B', 'C'].map((n) => ({ name: `${n}.ts`, text: n.repeat(12000) }));

  it('gives every file a share, stays in budget and names the shortened ones', () => {
    for (const level of ['normal', 'aggressive'] as const) {
      const input = [
        { role: 'system', content: 's'.repeat(5700) },
        { role: 'user', content: 'review', files: [...files, { name: 'small.ts', text: 'tiny file' }] },
      ];
      const out = budgetMessages(input, level);
      const text = out[1].content as string;
      const counts = ['A', 'B', 'C'].map((n) => text.split(n).length);
      expect(Math.min(...counts)).toBeGreaterThan(level === 'normal' ? 3000 : 250);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThan(10);
      expect(text).toContain('tiny file');
      expect(text.length + (out[0].content as string).length).toBeLessThan(level === 'normal' ? 18100 : 4300);
      expect(out[1]).not.toHaveProperty('files');
      expect(shortenedFiles(input, out)).toEqual(['A.ts', 'B.ts', 'C.ts']);
    }
  });

  it('keeps images next to the files', () => {
    const image = { type: 'image_url', image_url: { url: 'data:x' } };
    const [m] = budgetMessages([{ role: 'user', content: [{ type: 'text', text: 'hi' }, image], files: [{ name: 'a', text: 'body' }] }]);
    expect(m.content).toEqual([{ type: 'text', text: 'hi\n\n--- Attached file: a ---\nbody' }, image]);
  });

  it('shares space fairly', () => {
    expect(fairShares([10, 1000, 1000], 210)).toEqual([10, 100, 100]);
    expect(fairShares([5, 5], 100)).toEqual([5, 5]);
    expect(fairShares([5, 5], -1)).toEqual([0, 0]);
  });
});

describe('image sizing', () => {
  it('keeps tall screenshots readable and leaves small images alone', () => {
    expect(fitImage(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitImage(1280, 6000).width).toBeGreaterThan(900);
    const huge = fitImage(10, 100000);
    expect(huge.height).toBeLessThanOrEqual(8000);
    expect(huge.width).toBeGreaterThanOrEqual(1);
  });
});

describe('github edge cases', () => {
  const stub = (tree: unknown[], body: string, branch: string) => {
    const raw: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('https://api.github.com')) {
        return url.includes(`/trees/${encodeURIComponent(branch)}?`) ? Response.json({ tree }) : new Response('', { status: 404 });
      }
      raw.push(url);
      return new Response(body);
    });
    return raw;
  };

  it('finds branches with slashes, with or without a folder', async () => {
    try {
      stub([{ type: 'blob', path: 'src/a.ts' }, { type: 'blob', path: 'b.ts' }], 'x', 'chore/next-16');
      const whole = await fetchGitHubRepository('https://github.com/o/r/tree/chore/next-16');
      expect([whole.branch, whole.files.length]).toEqual(['chore/next-16', 2]);
      expect((await fetchGitHubRepository('https://github.com/o/r/tree/chore/next-16/src')).files).toHaveLength(1);
      await expect(fetchGitHubRepository('https://github.com/o/r/tree/nope/a/b/c/d/e')).rejects.toThrow(/not found/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('skips huge files without downloading them', async () => {
    try {
      const raw = stub([{ type: 'blob', path: 'big.json', size: 90_000_000 }, { type: 'blob', path: 'a.ts', size: 10 }], 'x', 'HEAD');
      const result = await fetchGitHubRepository('https://github.com/o/r');
      expect(raw).toHaveLength(1);
      expect(result.notes.join()).toContain('Skipped 1 files');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('redacts whole private keys, even without an END line', async () => {
    try {
      for (const kind of ['RSA ', '', 'ENCRYPTED ']) {
        stub([{ type: 'blob', path: 'k.txt' }], `before\n-----BEGIN ${kind}PRIVATE KEY-----\nMIIbody\n-----END ${kind}PRIVATE KEY-----\nafter`, 'HEAD');
        const text = (await fetchGitHubRepository('https://github.com/o/r')).files.join();
        expect(text).not.toContain('MIIbody');
        expect(text).toMatch(/before[\s\S]*after/);
      }
      stub([{ type: 'blob', path: 'k.txt' }], '-----BEGIN PGP PRIVATE KEY BLOCK-----\nMIIbody', 'HEAD');
      expect((await fetchGitHubRepository('https://github.com/o/r')).files.join()).not.toContain('MIIbody');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('two open tabs', () => {
  const msg = (id: string, timestamp: number) => ({ id, role: 'user' as const, content: id, timestamp });

  it('merges new messages in order and settles when nothing is new', () => {
    const a = [msg('1', 1), msg('3', 3)];
    const merged = mergeHistory(a, [msg('2', 2), msg('3', 3)]);
    expect(merged.map((m) => m.id)).toEqual(['1', '2', '3']);
    expect(mergeHistory(merged, a)).toBe(merged);
  });
});
