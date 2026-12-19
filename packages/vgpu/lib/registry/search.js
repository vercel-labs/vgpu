import { z } from 'zod';
import { sha256 } from '../examples/hashing.js';
import { notFound, RegistryError, usage } from './errors.js';

const queryFields = z.object({
  query: z.string().trim().min(1).max(200).optional(),
  kind: z.enum(['primitive', 'example']).optional(),
  category: z.string().min(1).max(80).optional(),
  uses: z.string().min(1).max(140).optional(),
  limit: z.number().int().min(1).max(50).default(8),
});
const page = queryFields.extend({
  offset: z.number().int().min(0).max(4096),
  catalogue: z.string().length(64),
});

export function resolveItem(id, items) {
  if (items.has(id)) return items.get(id);
  const candidates = [...items.values()]
    .filter((i) => i.slug === id)
    .map((i) => i.id)
    .sort();
  if (candidates.length === 1) return items.get(candidates[0]);
  if (candidates.length)
    throw new RegistryError('VGPU-REGISTRY-AMBIGUOUS-ID', `Use ${candidates.join(' or ')}`, 2, {
      candidates,
    });
  throw notFound(`Unknown registry item: ${id}. Use registry search to find its ID.`);
}

// Split exported camelCase names as well as display names and slug separators.
const normalize = (text) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function rank(item, items, query, consumers) {
  if (!query) return { score: 0, matchedOn: [] };
  const needle = normalize(query);
  if (!needle) throw usage('Search requires at least one letter or number');
  if (item.id === query || item.slug === query) return { score: 1000, matchedOn: ['id'] };
  const fields = [
    ['slug', item.slug, 90],
    ['alias', item.aliases.join(' '), 80],
    ['export', item.exports.join(' '), 70],
    ['title', item.title, 60],
    ['tag', item.tags.join(' '), 50],
    ['category', item.category, 40],
    ['summary', item.summary, 25],
    ['uses', item.uses.map((id) => items.get(id).slug).join(' '), 10],
    ['usedBy', consumers.join(' '), 8],
  ].map(([field, value, score]) => ({ field, words: new Set(normalize(value).split(' ')), score }));
  const matches = new Set();
  let total = 0;
  for (const token of new Set(needle.split(' '))) {
    const match = fields.find((f) => f.words.has(token));
    if (!match) return null;
    total += match.score;
    matches.add(match.field);
  }
  return { score: total / needle.split(' ').length, matchedOn: [...matches] };
}

export function searchRegistry(input, items) {
  const catalogue = sha256(JSON.stringify([...items.values()]));
  let parsed;
  if (input.cursor !== undefined) {
    if (typeof input.cursor !== 'string' || input.cursor.length > 4096 || !/^[\w-]+$/.test(input.cursor))
      throw usage('Invalid cursor');
    try {
      parsed = page.safeParse(JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8')));
    } catch {
      throw usage('Invalid cursor');
    }
    if (!parsed.success || parsed.data.catalogue !== catalogue)
      throw usage('Invalid or expired cursor. Restart registry search.');
    for (const key of ['kind', 'query', 'uses', 'category', 'limit']) {
      if (input[key] !== undefined && input[key] !== parsed.data[key])
        throw usage('Do not change search options with a cursor');
    }
  } else parsed = page.safeParse({ ...input, catalogue, offset: 0 });
  if (!parsed.success) throw usage(`Invalid search option: ${parsed.error.issues[0].path.join('.')}`);
  const { query, kind, category, uses, limit, offset } = parsed.data;
  const dependency = uses && resolveItem(uses, items);
  if (dependency && dependency.kind !== 'primitive') throw usage('--uses requires a primitive');
  const consumers = new Map();
  for (const scene of items.values()) {
    if (scene.kind !== 'example') continue;
    for (const id of scene.uses) {
      if (!consumers.has(id)) consumers.set(id, []);
      consumers.get(id).push(scene.slug);
    }
  }
  const hits = [];
  for (const item of items.values()) {
    if (
      (kind && item.kind !== kind) ||
      (category && item.category !== category) ||
      (dependency && !item.uses.includes(dependency.id))
    )
      continue;
    const match = rank(item, items, query, consumers.get(item.id) ?? []);
    if (match) hits.push({ item, ...match });
  }
  hits.sort((a, b) => b.score - a.score || (a.item.id < b.item.id ? -1 : 1));
  const results = hits.slice(offset, offset + limit).map(({ item, matchedOn }) => {
    const { id, kind, title, category, summary, canPull, blockedReason } = item;
    return { id, kind, title, category, summary, matchedOn, canPull, blockedReason };
  });
  const nextCursor =
    offset + limit < hits.length
      ? Buffer.from(JSON.stringify({ ...parsed.data, offset: offset + limit })).toString('base64url')
      : undefined;
  const next = results.slice(0, 3).map(({ id }) => ['registry', 'show', id]);
  if (!results.length) next.push(['registry', 'search']);
  return { results, total: hits.length, nextCursor, next };
}
