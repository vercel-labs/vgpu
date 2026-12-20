import { embedMany, gateway } from 'ai';
import { searchRegistry } from '../../../../../packages/vgpu/lib/registry/search.js';
import { readRegistryArtifact } from '../../../lib/registry-api/store';
import { cases, enabled, rankVectors, type Baseline, type Result } from './compare';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Item = { id: string; title: string; summary: string; aliases: string[]; tags: string[] };
async function catalogue(): Promise<Item[]> {
  const bytes = await readRegistryArtifact('index.json');
  return JSON.parse(new TextDecoder().decode(bytes)).items;
}

export async function GET() {
  if (!enabled(process.env)) return new Response(null, { status: 404 });
  const items = await catalogue();
  const index = new Map(items.map((item) => [item.id, item]));
  const rows = cases.map((test) => ({
    ...test,
    keywords: searchRegistry({ query: test.query, limit: 3 }, index).results.map(({ id }) => id),
  }));
  return Response.json({ count: items.length, rows } satisfies Baseline);
}

async function compare(): Promise<Result> {
  const items = await catalogue();
  const values = items.map((i) => [i.title, i.summary, ...i.aliases, ...i.tags].join('. '));
  const start = Date.now();
  const { embeddings, usage } = await embedMany({
    model: gateway.embeddingModel('openai/text-embedding-3-small'),
    values: [...values, ...cases.map((c) => c.query)],
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(20000),
  });
  const ms = Date.now() - start;
  return {
    matches: rankVectors(
      items.map((i) => i.id),
      embeddings,
      cases.length,
    ),
    tokens: usage.tokens,
    ms,
  };
}

// No request text is embedded. Reuse the fixed result across clicks on a warm instance.
let batch: Promise<Result> | undefined;
let retryAfter = 0;
export async function POST(request: Request) {
  if (!enabled(process.env)) return new Response(null, { status: 404 });
  if (
    request.headers.get('sec-fetch-site') !== 'same-origin' ||
    request.headers.get('x-search-preview') !== 'run'
  ) {
    return new Response(null, { status: 403 });
  }
  if (Date.now() < retryAfter) return new Response(null, { status: 429 });
  try {
    batch ??= compare();
    return Response.json(await batch);
  } catch {
    batch = undefined;
    retryAfter = Date.now() + 60000;
    return new Response(null, { status: 503 });
  }
}
