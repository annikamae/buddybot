import { describe, it, expect, vi } from 'vitest';
import { FreeLLMProvider } from '@/lib/providers/freellm-provider';
import { migrateStoredSelection, sanitizeModelId, rankChatModels, DEFAULT_CHAT_MODEL } from '@/lib/model-policy';
import { budgetMessages, isLengthError } from '@/lib/context-budget';
import { selectRepoFiles, parseGitHubUrl, fetchGitHubRepository, MAX_TOTAL_CHARS } from '@/lib/github';
import { isGlobalIp } from '@/lib/url-validator';
import { searchKnowledgeBase } from '@/lib/rag';
import { parseHistory, serializeHistory } from '@/lib/chat-history';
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
