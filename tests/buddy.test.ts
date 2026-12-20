import { describe, it, expect, vi } from 'vitest';
import { migrateStoredSelection, sanitizeModelId, rankChatModels, DEFAULT_CHAT_MODEL } from '@/lib/model-policy';
import { budgetMessages, isLengthError } from '@/lib/context-budget';
import { selectRepoFiles, MAX_TOTAL_CHARS } from '@/lib/github';
import { streamWithProviders, orderProviders } from '@/lib/providers/router';
import { ChatProvider, ChatMessage, ChatCompletionChunk, ModelInfo } from '@/lib/providers/types';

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
