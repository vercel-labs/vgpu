import { buildPlan, resolveClosure } from './plan.js';
import { assertSafeRelativePath } from '../examples/paths.js';
import { asRegistryError, integrity, notFound, usage } from './errors.js';
import { resolveItem, searchRegistry } from './search.js';

function readOptions({ path, lines, match }) {
  if (typeof path !== 'string' || path.length > 1024) throw usage('Expected a relative file path');
  try {
    assertSafeRelativePath(path);
  } catch {
    throw usage('Expected a relative file path from registry show');
  }
  if (lines !== undefined && match !== undefined) throw usage('Choose --lines or --match, not both');
  if (
    match !== undefined &&
    (typeof match !== 'string' || !match.length || match.length > 200 || /[\r\n]/.test(match))
  )
    throw usage('Expected a literal search term (1–200 characters)');
  if (lines === undefined) return {};
  if (typeof lines !== 'string' || !/^\d{1,8}:\d{1,8}$/.test(lines))
    throw usage('Expected --lines start:end');
  const [start, end] = lines.split(':').map(Number);
  if (start < 1 || end < start) throw usage('Expected a one-based, inclusive line range');
  return { start, end };
}

function excerpt(content, { start, end }, match) {
  if (start === undefined && match === undefined) return { content, truncated: false };
  const lines = content.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  if (start !== undefined) {
    if (start > lines.length) throw usage(`File has ${lines.length} lines`);
    return { content: lines.slice(start - 1, end).join(''), truncated: start > 1 || end < lines.length };
  }
  const selected = new Set();
  let hits = 0;
  for (const [index, line] of lines.entries()) {
    if (!line.includes(match)) continue;
    if (++hits > 5) break;
    for (let i = Math.max(0, index - 3); i <= Math.min(lines.length - 1, index + 3); i++) selected.add(i);
  }
  const text = [...selected].map((i) => `${i + 1}: ${lines[i]}`).join('');
  return { content: text.slice(0, 65536), truncated: hits > 5 || text.length > 65536 };
}

async function show(item, items, source, signal, full) {
  const ids = resolveClosure([item.id], items);
  const manifests = [];
  for (let i = 0; i < ids.length; i += 4) {
    manifests.push(
      ...(await Promise.all(ids.slice(i, i + 4).map((id) => source.manifest(items.get(id), { signal }))))
    );
  }
  const manifest = manifests.find((m) => m.id === item.id);
  const { id, slug, kind, title, summary, category, uses, canPull, blockedReason } = item;
  const consumers = [...items.values()]
    .filter((other) => other.uses.includes(id))
    .map((other) => other.id)
    .sort();
  const files = manifests.flatMap((m) => m.files);
  const next = [];
  if (manifest.files.some((f) => f.path === 'README.md')) next.push(['registry', 'cat', id, 'README.md']);
  if (consumers.length) next.push(['registry', 'search', '--uses', id]);
  if (canPull) next.push(['registry', 'pull', id, '--out', `./${slug}`, '--dry-run']);
  return {
    id,
    kind,
    title,
    summary,
    category,
    canPull,
    blockedReason,
    uses,
    usedBy: full ? consumers : consumers.slice(0, 5),
    usedByCount: consumers.length,
    exports: item.exports,
    inputs: manifest.inputs,
    integration: manifest.integration,
    packages: manifest.packages,
    entrypoints: manifest.files.filter((f) => ['wgsl', 'typescript'].includes(f.role)).map((f) => f.path),
    files: full ? manifest.files : manifest.files.map(({ path, role }) => ({ path, role })),
    notices: manifest.notices,
    estimatedPull: {
      items: ids.length,
      files: files.length,
      bytes: files.reduce((sum, file) => sum + file.size, 0),
    },
    ...(full ? { description: manifest.description, aliases: item.aliases } : {}),
    next,
  };
}

export function createRegistryService({
  source,
  pullRegistry = undefined,
  downloadRoot = undefined,
  platform = process.platform,
}) {
  return {
    async execute(input, { signal } = {}) {
      try {
        const { operation, destination } = input;
        if (!pullRegistry && (operation === 'download' || destination !== undefined))
          throw usage('Registry transport is read-only; use plan without a destination');
        const options = operation === 'read' ? readOptions(input) : undefined;
        if (operation === 'download' && !destination) throw usage('A new output directory is required');
        if (
          ['plan', 'download'].includes(operation) &&
          (!Array.isArray(input.ids) || !input.ids.length || input.ids.length > 50)
        )
          throw usage('Supply 1–50 registry IDs');
        const page = operation === 'search' && source.search ? await source.search(input, { signal }) : undefined;
        const index = page ?? await source.index({ signal });
        const result = { schemaVersion: 1, operation, vgpuVersion: index.vgpuVersion };
        if (source.version && source.version !== index.vgpuVersion)
          result.warning = `Registry built with vgpu ${index.vgpuVersion}; check compatibility with your installed ${source.version} before integrating.`;
        if (page) return { ...result, ...page };
        const items = new Map(index.items.map((item) => [item.id, item]));
        if (operation === 'search') return { ...result, ...searchRegistry(input, items) };
        if (operation === 'show')
          return {
            ...result,
            ...(await show(resolveItem(input.id, items), items, source, signal, input.full)),
          };
        if (operation === 'read') {
          const item = resolveItem(input.id, items);
          const manifest = await source.manifest(item, { signal });
          const file = manifest.files.find((f) => f.path === input.path);
          if (!file)
            throw notFound(`File not found: ${input.path}`, { next: [['registry', 'show', item.id]] });
          const bytes = await source.file(item, file, { signal });
          let content;
          try {
            content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
          } catch {
            throw integrity('Registry cat requires a UTF-8 file');
          }
          return {
            ...result,
            id: item.id,
            path: file.path,
            sha256: file.sha256,
            ...excerpt(content, options, input.match),
          };
        }
        if (operation === 'plan' || operation === 'download') {
          const roots = [...new Set(input.ids.map((id) => resolveItem(id, items).id))];
          if (!pullRegistry) {
            const { plan } = await buildPlan({ roots, items, source, signal });
            return { ...result, ...plan };
          }
          return {
            ...result,
            ...(await pullRegistry({
              roots,
              items,
              source,
              destination,
              dryRun: operation === 'plan',
              downloadRoot,
              platform,
              signal,
            })),
          };
        }
        throw usage('Unknown registry operation');
      } catch (error) {
        signal?.throwIfAborted();
        throw asRegistryError(error);
      }
    },
  };
}
