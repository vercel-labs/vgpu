import { afterEach, expect, test, vi } from 'vitest';
import { embedMany } from 'ai';
import { GET, POST } from './route';
import { cases } from './compare';

vi.mock('ai', () => ({ gateway: { embeddingModel: vi.fn() }, embedMany: vi.fn() }));
vi.mock('../../../lib/registry-api/store', () => ({
  readRegistryArtifact: async () =>
    new TextEncoder().encode(
      JSON.stringify({
        items: [
          {
            id: 'primitive:jump-flood',
            slug: 'jump-flood',
            kind: 'primitive',
            title: 'Jump flood',
            summary: 'Distance field',
            aliases: [],
            tags: [],
            uses: [],
            exports: [],
            category: 'math',
          },
        ],
      }),
    ),
}));

afterEach(() => vi.unstubAllEnvs());

test('only an explicit same-origin action embeds a fixed batch, never visitor input', async () => {
  const request = new Request('https://example.org/api/search-preview', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', 'x-search-preview': 'run' },
    body: 'visitor data',
  });
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'astra/registry-search-preview');
  expect((await POST(request)).status).toBe(404);
  expect((await GET()).status).toBe(404);
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect((await POST(new Request(request.url, { method: 'POST' }))).status).toBe(403);
  expect((await (await GET()).json()).rows[0].keywords).toEqual(['primitive:jump-flood']);
  expect(embedMany).not.toHaveBeenCalled();
  vi.mocked(embedMany).mockResolvedValue({
    embeddings: Array(cases.length + 1).fill([1, 0]),
    usage: { tokens: 100 },
    values: [],
    warnings: [],
    responses: [],
    providerMetadata: undefined,
  });
  const [first, second] = await Promise.all([POST(request), POST(request)]);
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual(await second.json());
  expect(embedMany).toHaveBeenCalledTimes(1);
  expect(vi.mocked(embedMany).mock.calls[0][0].values).toEqual([
    'Jump flood. Distance field',
    ...cases.map((c) => c.query),
  ]);
});
