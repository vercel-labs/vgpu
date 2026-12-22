import { LIMITS } from '../examples/http.js';
import { assertSafeRelativePath } from '../examples/paths.js';
import { RegistryError } from './errors.js';

const ID = /^(primitive|example):([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const SHA256 = /^[a-f0-9]{64}$/;
// Scenes live under examples/<slug>/, so no primitive may claim that directory.
const RESERVED_PRIMITIVE_SLUGS = new Set(['examples']);
const ENTRY_ROLES = new Set(['wgsl', 'typescript']);
const CONCURRENCY = 4;

const fail = (code, message, exitCode, details) =>
  new RegistryError(`VGPU-REGISTRY-${code}`, message, exitCode, details);
const usage = (message, details) => fail('USAGE', message, 2, details);
const integrity = (message, details) => fail('INTEGRITY', message, 5, details);

function itemDirectory(id) {
  const match = typeof id === 'string' && id.length <= 160 ? ID.exec(id) : null;
  if (!match) throw integrity(`Invalid registry ID: ${String(id)}`, { id });
  const [, kind, slug] = match;
  if (kind === 'example') return `examples/${slug}`;
  if (RESERVED_PRIMITIVE_SLUGS.has(slug))
    throw integrity(`Registry item ${id} uses a reserved directory name`, { id });
  return slug;
}

/**
 * The roots and everything they use, transitively: each ID once, a root before what it uses, in
 * the order of `roots` and of each item's `uses`. Throws on an unknown root, a `uses` entry that
 * is not in the catalogue, or a cycle. It does not look at `canPull`.
 */
export function resolveClosure(roots, items) {
  if (!(items instanceof Map)) throw new TypeError('Expected the registry items as a Map');
  if (!Array.isArray(roots) || roots.length === 0) throw usage('Supply at least one registry ID');
  const resolved = [];
  const state = new Map(); // id -> 'active' | 'done'
  const stack = [];
  const enter = (id, usedBy) => {
    const item = typeof id === 'string' ? items.get(id) : undefined;
    if (!item) {
      if (usedBy)
        throw integrity(`${usedBy} uses ${String(id)}, which is not in the registry`, { id, usedBy });
      if (typeof id !== 'string' || !id) throw usage('Expected a registry ID such as primitive:slug');
      throw fail('NOT-FOUND', `Registry item not found: ${id}`, 3, { id });
    }
    itemDirectory(id);
    if (!Array.isArray(item.uses)) throw integrity(`Registry item ${id} has no dependency list`, { id });
    state.set(id, 'active');
    resolved.push(id);
    stack.push({ id, uses: item.uses, next: 0 });
  };
  for (const root of roots) {
    if (state.has(root)) continue;
    enter(root);
    while (stack.length) {
      const frame = stack.at(-1);
      if (frame.next >= frame.uses.length) {
        state.set(frame.id, 'done');
        stack.pop();
        continue;
      }
      const dependency = frame.uses[frame.next++];
      const seen = state.get(dependency);
      if (seen === 'done') continue;
      if (seen === 'active') {
        const path = stack.map((entry) => entry.id);
        const cycle = [...path.slice(path.indexOf(dependency)), dependency];
        throw integrity(`Registry dependency cycle: ${cycle.join(' -> ')}`, { cycle });
      }
      enter(dependency, frame.id);
    }
  }
  return resolved;
}

export async function mapLimit(values, worker) {
  const results = new Array(values.length);
  let next = 0;
  let failed = false;
  const run = async () => {
    while (!failed && next < values.length) {
      const index = next++;
      try {
        results[index] = await worker(values[index]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, values.length) }, run));
  return results;
}

const strings = (value) => Array.isArray(value) && value.every((entry) => typeof entry === 'string');

function checkManifest(id, manifest) {
  if (!manifest || typeof manifest !== 'object') throw integrity(`Invalid manifest for ${id}`, { id });
  if (manifest.schemaVersion !== 1)
    throw fail(
      'UNSUPPORTED',
      `${id} uses registry manifest version ${String(manifest.schemaVersion)}; this CLI reads version 1`,
      5,
      { id, schemaVersion: manifest.schemaVersion, supported: [1] }
    );
  if (manifest.id !== id) throw integrity(`Manifest does not match ${id}`, { id });
  if (!strings(manifest.packages) || !strings(manifest.notices))
    throw integrity(`Invalid packages or notices in the manifest for ${id}`, { id });
  if (!Array.isArray(manifest.files) || manifest.files.length === 0)
    throw integrity(`Manifest for ${id} lists no files`, { id });
  for (const file of manifest.files) {
    const path = file?.path;
    try {
      assertSafeRelativePath(path);
    } catch {
      throw integrity(`Unsafe file path in ${id}: ${String(path)}`, { id, path });
    }
    if (
      typeof file.role !== 'string' ||
      !file.role ||
      !Number.isSafeInteger(file.size) ||
      file.size < 0 ||
      typeof file.sha256 !== 'string' ||
      !SHA256.test(file.sha256)
    )
      throw integrity(`Invalid file entry in ${id}: ${path}`, { id, path });
  }
}

const fold = (path) => path.normalize('NFC').toLocaleLowerCase('en-US');

/** One tree for every host: no two paths may differ only by case or Unicode form, at any depth. */
function assertNoCollisions(entries) {
  const files = new Map(); // folded path -> owner
  const directories = new Map(); // folded directory -> { exact, owner }
  const collide = (path, id, other) =>
    integrity(`Colliding destination path: ${path} (${[...new Set([other, id])].join(', ')})`, {
      path,
      ids: [...new Set([other, id])],
    });
  for (const { path, id } of entries) {
    const folded = fold(path);
    if (files.has(folded)) throw collide(path, id, files.get(folded));
    if (directories.has(folded)) throw collide(path, id, directories.get(folded).owner);
    files.set(folded, id);
  }
  for (const { path, id } of entries) {
    const parts = path.split('/');
    for (let depth = 1; depth < parts.length; depth++) {
      const exact = parts.slice(0, depth).join('/');
      const folded = fold(exact);
      if (files.has(folded)) throw collide(exact, id, files.get(folded));
      const known = directories.get(folded);
      if (!known) directories.set(folded, { exact, owner: id });
      else if (known.exact !== exact) throw collide(exact, id, known.owner);
    }
  }
}

/** Resolve the entire source tree without touching the local filesystem. */
export async function buildPlan({ roots, items, source, dryRun = true, signal }) {
  signal?.throwIfAborted();
  const resolved = resolveClosure(roots, items);
  const uniqueRoots = [...new Set(roots)];
  const conflicts = [];

  for (const id of resolved) {
    const item = items.get(id);
    if (item.canPull === true) continue;
    const reason = typeof item.blockedReason === 'string' && item.blockedReason ? item.blockedReason : null;
    conflicts.push({
      type: 'blocked',
      id,
      reason,
      message: `${id} cannot be pulled: ${reason ?? 'the registry gives no reason'}`,
    });
  }
  if (!dryRun && conflicts.length)
    throw fail('BLOCKED', conflicts.map((conflict) => conflict.message).join('; '), 5, {
      blocked: conflicts.map(({ id, reason }) => ({ id, reason })),
    });

  const manifests = await mapLimit(resolved, async (id) => {
    const manifest = await source.manifest(items.get(id), { signal });
    signal?.throwIfAborted();
    checkManifest(id, manifest);
    return manifest;
  });

  const rootSet = new Set(uniqueRoots);
  const entries = []; // { id, file: the manifest entry, path: relative to the destination }
  const packages = new Set();
  const notices = new Set();
  const entrypoints = [];
  for (const [index, id] of resolved.entries()) {
    const directory = itemDirectory(id);
    const manifest = manifests[index];
    for (const name of manifest.packages) packages.add(name);
    for (const notice of manifest.notices) notices.add(notice);
    for (const file of manifest.files) {
      const path = `${directory}/${file.path}`;
      entries.push({ id, file, path });
      if (rootSet.has(id) && ENTRY_ROLES.has(file.role)) entrypoints.push(path);
    }
  }
  assertNoCollisions(entries);

  const files = entries.map(({ path, file }) => ({
    path,
    role: file.role,
    size: file.size,
    sha256: file.sha256,
  }));
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  if (bytes > LIMITS.pull) {
    const message = `Registry pull is ${bytes} bytes; the limit is ${LIMITS.pull}`;
    if (!dryRun) throw integrity(message, { bytes, limit: LIMITS.pull });
    conflicts.push({ type: 'size-limit', bytes, limit: LIMITS.pull, message });
  }

  const plan = {
    roots: uniqueRoots,
    resolved,
    files,
    packages: [...packages].sort(),
    entrypoints,
    notices: [...notices],
    requirements: manifests
      .filter((m) => m.inputs?.length || m.integration?.length)
      .map(({ id, inputs, integration }) => ({ id, inputs, integration })),
    conflicts,
    canApply: conflicts.length === 0,
  };
  const totals = { items: resolved.length, files: files.length, bytes };

  return { plan: { ...plan, totals, destinationChecked: false, written: false }, entries };
}
