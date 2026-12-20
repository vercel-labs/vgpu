import { searchRegistry } from '@vgpu/cli/lib/registry/search.js';
import { createRegistrySource } from '@vgpu/cli/lib/registry/source.js';
import { z } from 'zod';
import { readRegistryArtifact } from '../../../../../lib/registry-api/store';
import { createSemanticSearch, type SearchItem } from '../../../../../lib/registry-api/semantic';

export const runtime = 'nodejs';
export const maxDuration = 15;

const schema = z.strictObject({
  query: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/[a-z0-9]/i),
  kind: z.enum(['example', 'primitive']).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  limit: z.number().int().min(1).max(50).default(12),
  semantic: z.boolean().default(true),
});
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};
export function OPTIONS() {
  return new Response(null, { status: 204, headers });
}
function error(status: number, message: string) {
  return Response.json({ error: { message } }, { status, headers });
}

async function load() {
  const source = createRegistrySource({ read: readRegistryArtifact });
  const { items }: { items: SearchItem[] } = await source.index();
  return { items: new Map(items.map((item) => [item.id, item])), related: createSemanticSearch(items) };
}
let catalogue: ReturnType<typeof load> | undefined;

async function search(input: z.infer<typeof schema>, signal: AbortSignal) {
  catalogue ??= load().catch((cause) => {
    catalogue = undefined;
    throw cause;
  });
  const { items, related } = await catalogue;
  const { semantic, ...options } = input;
  const { results, total } = searchRegistry(options, items);
  const ids: string[] = results.map((row: { id: string }) => row.id);
  let semanticUnavailable = false;
  if (!total && semantic) {
    const eligible = new Set<string>();
    for (const item of items.values()) {
      if (input.kind && item.kind !== input.kind) continue;
      if (input.category && item.category !== input.category) continue;
      eligible.add(item.id);
    }
    if (eligible.size) {
      const suggestions = await related(input.query, eligible, signal).catch(() => null);
      if (suggestions) ids.push(...suggestions.slice(0, input.limit));
      else semanticUnavailable = true;
    }
  }
  return Response.json(
    {
      schemaVersion: 1,
      match: total ? 'keyword' : ids.length ? 'semantic' : 'none',
      ...(semanticUnavailable && { semanticUnavailable }),
      results: ids.map((id) => {
        const { kind, title, category, summary, canPull, blockedReason } = items.get(id)!;
        return { id, kind, title, category, summary, canPull, blockedReason };
      }),
    },
    { headers },
  );
}

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error(415, 'Expected application/json');
  }
  const reader = request.body?.getReader();
  if (!reader) return error(400, 'Missing search input');
  const bytes = new Uint8Array(4096);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        void reader.cancel().catch(() => {});
        return error(413, 'Search input exceeds 4096 bytes');
      }
      bytes.set(value, size);
      size += value.length;
    }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
    const input = schema.safeParse(body);
    if (!input.success) return error(400, 'Invalid query or search options');
    return search(input.data, request.signal).catch(() => error(503, 'Registry unavailable'));
  } catch {
    return error(400, 'Invalid JSON');
  }
}
