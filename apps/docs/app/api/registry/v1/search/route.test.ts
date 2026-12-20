import { expect, test, vi, beforeEach } from 'vitest';
import { POST, OPTIONS } from './route';
import { embed, embedMany } from 'ai';

vi.mock('ai', () => ({ embed: vi.fn(), embedMany: vi.fn(), gateway: { embeddingModel: () => 'model' } }));
vi.mock('../../../../../lib/registry-api/store', () => ({
  readRegistryArtifact: async () => {
    const items = ['example:sea', 'primitive:foam', 'primitive:wave'].map((id) => ({
      id,
      kind: id.split(':')[0],
      slug: id.split(':')[1],
      title: id.split(':')[1],
      category: 'water',
      summary: id,
      tags: [],
      aliases: id.endsWith('foam') ? ['whitecaps'] : [],
      exports: [],
      uses: id === 'example:sea' ? ['primitive:foam'] : [],
      canPull: false,
      manifestSha256: 'a'.repeat(64),
    }));
    return new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, vgpuVersion: '1', items }));
  },
}));
const request = (body: unknown, type = 'application/json') =>
  POST(
    new Request('https://vgpu.sh/api/registry/v1/search', {
      method: 'POST',
      headers: { 'content-type': type },
      body: JSON.stringify(body),
    }),
  );
const run = async (body: unknown) => (await request(body)).json();
beforeEach(() => vi.clearAllMocks());

test('bounds untrusted requests and handles CORS preflight without inference', async () => {
  expect(OPTIONS().headers.get('access-control-allow-methods')).toContain('POST');
  for (const input of [
    { cursor: 'invalid' },
    { query: ' ' },
    { query: 'a'.repeat(201) },
    { query: 'x', limit: 0 },
    { query: 'x', kind: 'any' },
    { query: 'x', model: 'other' },
  ]) {
    expect((await request(input)).status).toBe(400);
  }
  expect((await request('a'.repeat(5000))).status).toBe(413);
  expect((await request({}, 'text/plain')).status).toBe(415);
  expect(embed).not.toHaveBeenCalled();
});

test('keeps CLI alias hits, keyword-only misses and empty filter sets off Gateway', async () => {
  const response = await request({ query: 'whitecaps' });
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toMatchObject({
    match: 'keyword',
    results: [{ id: 'primitive:foam', canPull: false }],
  });
  expect((await run({ query: 'sky', semantic: false })).results).toEqual([]);
  expect((await run({ query: 'sky', category: 'absent' })).results).toEqual([]);
  expect(embedMany).not.toHaveBeenCalled();
  expect(embed).not.toHaveBeenCalled();
});

test('shares the catalogue, respects filters, rejects weak matches and degrades on failure', async () => {
  vi.mocked(embedMany).mockResolvedValue({
    embeddings: [
      [1, 0],
      [3, 1],
      [0, 1],
    ],
  } as Awaited<ReturnType<typeof embedMany>>);
  vi.mocked(embed).mockResolvedValue({ embedding: [1, 0] } as Awaited<ReturnType<typeof embed>>);
  const [all, filtered] = await Promise.all([
    run({ query: 'surf', limit: 1 }),
    run({ query: 'crest', kind: 'primitive' }),
  ]);
  expect(all).toMatchObject({ match: 'semantic', results: [{ id: 'example:sea' }] });
  expect(filtered).toMatchObject({ match: 'semantic', results: [{ id: 'primitive:foam' }] });
  expect(await run({ query: 'crest', uses: 'primitive:foam' })).toMatchObject({
    results: [{ id: 'example:sea' }],
  });
  expect(embedMany).toHaveBeenCalledTimes(1);
  vi.mocked(embed).mockResolvedValueOnce({ embedding: [-1, 0] } as Awaited<ReturnType<typeof embed>>);
  expect(await run({ query: 'unrelated' })).toMatchObject({ match: 'none', results: [] });
  vi.mocked(embed).mockRejectedValueOnce(new Error('private provider details'));
  expect(await run({ query: 'something else' })).toMatchObject({
    match: 'none',
    results: [],
    semanticUnavailable: true,
  });
});

test('the deployment switch stops inference without disabling keyword results', async () => {
  vi.stubEnv('VGPU_REGISTRY_SEMANTIC', 'off');
  try {
    expect((await run({ query: 'surf' })).semanticUnavailable).toBe(true);
    expect((await run({ query: 'whitecaps' })).match).toBe('keyword');
    expect(embed).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

test('browses and pages with CLI defaults, filters and version metadata', async () => {
  const first = await run({ limit: 1 });
  expect(first).toMatchObject({
    vgpuVersion: '1',
    total: 3,
    results: [{ id: 'example:sea', matchedOn: [] }],
  });
  const second = await run({ cursor: first.nextCursor });
  expect(second.results.map((r: { id: string }) => r.id)).toEqual(['primitive:foam']);
  expect((await request({ cursor: first.nextCursor, limit: 2 })).status).toBe(400);
  expect(await run({ uses: 'foam' })).toMatchObject({ total: 1, results: [{ id: 'example:sea' }] });
  expect((await request({ uses: 'primitive:missing' })).status).toBe(404);
  expect((await request({ uses: 'example:sea' })).status).toBe(400);
  expect(embed).not.toHaveBeenCalled();
});
