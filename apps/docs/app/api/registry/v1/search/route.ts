import { clientAddress, createWindow } from '../../../../../lib/registry-api/search-limits';
import { RegistryError } from '@vgpu/cli/lib/registry/errors.js';
import { resolveItem, searchRegistry } from '@vgpu/cli/lib/registry/search.js';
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
    .regex(/[a-z0-9]/i)
    .optional(),
  uses: z.string().min(1).max(140).optional(),
  cursor: z
    .string()
    .max(4096)
    .regex(/^[\w-]+$/)
    .optional(),
  kind: z.enum(['example', 'primitive']).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  semantic: z.boolean().default(true),
});
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
export function OPTIONS() {
  return new Response(null, { status: 204, headers });
}
function error(status: number, message: string) {
  return Response.json({ error: { message } }, { status, headers });
}

async function load() {
  const source = createRegistrySource({ read: readRegistryArtifact });
  const { items, vgpuVersion }: { items: SearchItem[]; vgpuVersion: string } = await source.index();
  return {
    vgpuVersion,
    items: new Map(items.map((item) => [item.id, item])),
    related: createSemanticSearch(items),
  };
}
let catalogue: ReturnType<typeof load> | undefined;

async function search(input: z.infer<typeof schema>, signal: AbortSignal, address?: string) {
  catalogue ??= load().catch((cause) => {
    catalogue = undefined;
    throw cause;
  });
  const { items, related, vgpuVersion } = await catalogue;
  const { semantic, ...options } = input;
  // A cursor carries its own original limit and filters. Do not inject defaults
  // into continuations or forward cursor contents to the embedding provider.
  if (!options.cursor) options.limit ??= 12;
  const { results, total, nextCursor } = searchRegistry(options, items);
  const base = { schemaVersion: 1, vgpuVersion, total, nextCursor, results };
  if (total || !semantic || !input.query || input.cursor) {
    return Response.json({ ...base, match: total ? 'keyword' : 'none' }, { headers });
  }
  const dependency = input.uses && resolveItem(input.uses, items).id;
  const eligible = new Set<string>();
  for (const item of items.values()) {
    if (input.kind && item.kind !== input.kind) continue;
    if (input.category && item.category !== input.category) continue;
    if (dependency && !item.uses.includes(dependency)) continue;
    eligible.add(item.id);
  }
  const suggestions = eligible.size
    ? await related(input.query, eligible, signal, address).catch(() => null)
    : [];
  const matches = (suggestions ?? []).slice(0, options.limit).map((id) => {
    const { kind, title, category, summary, canPull, blockedReason } = items.get(id)!;
    return { id, kind, title, category, summary, canPull, blockedReason, matchedOn: ['semantic'] };
  });
  return Response.json(
    {
      ...base,
      results: matches,
      total: matches.length,
      match: matches.length ? 'semantic' : 'none',
      ...(suggestions === null && { semanticUnavailable: true }),
    },
    { headers },
  );
}

const take = createWindow(120, 1200);

export async function POST(request: Request) {
  const address = clientAddress(request.headers);
  const retry = take(address);
  if (retry)
    return Response.json(
      { error: { message: 'Too many searches' } },
      {
        status: 429,
        headers: { ...headers, 'Retry-After': String(retry) },
      },
    );
  if (Number(request.headers.get('content-length')) > 4096)
    return error(413, 'Search input exceeds 4096 bytes');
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
    return search(input.data, request.signal, address).catch((cause: unknown) => {
      if (cause instanceof RegistryError) {
        if (cause.exitCode === 2) return error(400, 'Invalid search options or cursor');
        if (cause.exitCode === 3) return error(404, 'Unknown registry dependency');
      }
      return error(503, 'Registry unavailable');
    });
  } catch {
    return error(400, 'Invalid JSON');
  }
}
