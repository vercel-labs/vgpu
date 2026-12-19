import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { sha256 } from '../examples/hashing.js';
import { assertSafeRelativePath } from '../examples/paths.js';
import { pullExample } from '../examples/pull.js';
import { RegistryError } from './errors.js';
import { buildPlan, mapLimit } from './plan.js';

// The hosts on which the examples staging code can publish a directory atomically.
const WRITABLE_PLATFORMS = new Set(['darwin', 'linux']);

const fail = (code, message, exitCode, details) =>
  new RegistryError(`VGPU-REGISTRY-${code}`, message, exitCode, details);
const usage = (message, details) => fail('USAGE', message, 2, details);
const integrity = (message, details) => fail('INTEGRITY', message, 5, details);
const filesystem = (message, details) => fail('FILESYSTEM', message, 7, details);

function resolveDestination(destination, downloadRoot, dryRun) {
  if (downloadRoot !== undefined && (typeof downloadRoot !== 'string' || !downloadRoot))
    throw new TypeError('Expected the download root as a non-empty path');
  if (destination === undefined || destination === null) {
    if (dryRun) return undefined;
    throw usage('A new output directory is required');
  }
  if (typeof destination !== 'string' || !destination || destination.includes('\0'))
    throw usage('Expected the output directory as a path');
  if (downloadRoot === undefined) return { input: destination, absolute: resolve(destination) };
  // Scoped transport: only a plain relative path that stays under the configured root.
  const outside = () => usage('Download destination must stay inside the configured output directory');
  if (destination === '..' || destination.startsWith('../')) throw outside();
  const unsafe = () => usage('Download destination must be a safe relative path');
  if (/[\p{Cc}\p{Cf}\p{Cs}]/u.test(destination)) throw unsafe();
  try {
    assertSafeRelativePath(destination);
  } catch {
    throw unsafe();
  }
  const root = resolve(downloadRoot);
  const absolute = resolve(root, destination);
  const fromRoot = relative(root, absolute);
  if (!fromRoot || fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot))
    throw outside();
  return { input: destination, absolute };
}

// The staging code resolves these macOS system links itself; every other link is refused.
function visiblePath(path, platform) {
  if (platform !== 'darwin' || process.platform !== 'darwin') return path;
  for (const prefix of ['/tmp', '/var', '/etc'])
    if (path === prefix || path.startsWith(`${prefix}/`)) return `/private${path}`;
  return path;
}

// Staging rechecks each parent. A missing directory is not evidence of ownership:
// never delete an empty parent on failure, as another writer may have created it.
async function inspectDestination(absolute, platform) {
  const target = visiblePath(absolute, platform);
  const root = parse(target).root;
  const parts = relative(root, target).split(sep).filter(Boolean);
  const exists = {
    type: 'destination-exists',
    path: absolute,
    message: `Destination already exists: ${absolute}`,
  };
  if (!parts.length) return exists;
  let cursor = root;
  for (const [index, part] of parts.entries()) {
    cursor = join(cursor, part);
    const last = index === parts.length - 1;
    const unsafe = (message) => ({
      type: 'unsafe-destination',
      path: absolute,
      message,
    });
    let status;
    try {
      status = await lstat(cursor);
    } catch (error) {
      if (error?.code !== 'ENOENT') return unsafe(`Cannot inspect the destination: ${error.message}`);
      return undefined;
    }
    if (last) return exists;
    if (status.isSymbolicLink()) return unsafe(`Destination must not traverse a symbolic link: ${cursor}`);
    if (!status.isDirectory()) return unsafe(`Destination parent is not a directory: ${cursor}`);
  }
  return undefined;
}

function fromStaging(error, destination) {
  if (error instanceof RegistryError) return error;
  if (typeof error?.code === 'string' && error.code.startsWith('VGPU-EXAMPLES-'))
    return new RegistryError(
      error.code.replace('VGPU-EXAMPLES-', 'VGPU-REGISTRY-'),
      error.message,
      error.exitCode,
      error.details ?? { destination }
    );
  return error;
}

/**
 * Plans (`dryRun`) or writes one deduplicated source tree for `roots` and everything they use:
 * primitives at `<slug>/`, scenes at `examples/<slug>/`, files at their authored relative paths.
 *
 * A plan never writes. Without a destination, or on a host the pull cannot write on, it does not
 * touch the filesystem at all and says so with `destinationChecked: false`. A pull only ever
 * creates a new directory: every file is fetched
 * and verified in memory first, then staged beside the destination and published with one rename.
 *
 * `downloadRoot` scopes the destination to a relative path under that directory (scoped MCP).
 * `source.manifest` and `source.file` are expected to return verified content.
 */
export async function pullRegistry({
  roots,
  items,
  source,
  destination,
  dryRun = false,
  downloadRoot,
  platform = process.platform,
  signal,
} = {}) {
  signal?.throwIfAborted();
  const target = resolveDestination(destination, downloadRoot, dryRun);
  const conflicts = [];
  // The path rules below are those of the staging code, so they only describe a host it supports.
  const destinationChecked = target !== undefined && WRITABLE_PLATFORMS.has(platform);
  if (target && !destinationChecked) {
    const message = `Registry pull cannot write safely on ${platform}`;
    if (!dryRun) throw filesystem(message, { platform });
    conflicts.push({ type: 'unsupported-platform', platform, message });
  }
  if (destinationChecked) {
    const conflict = await inspectDestination(target.absolute, platform);
    signal?.throwIfAborted();
    if (conflict) {
      const { type, message } = conflict;
      if (!dryRun) {
        if (type === 'destination-exists')
          throw fail('DESTINATION-EXISTS', message, 6, { destination: target.absolute });
        throw filesystem(message, { destination: target.absolute });
      }
      conflicts.push(conflict);
    }
  }

  const { plan, entries } = await buildPlan({ roots, items, source, dryRun, signal });
  plan.conflicts.push(...conflicts);
  plan.canApply = plan.conflicts.length === 0;
  const { files } = plan;
  if (dryRun) {
    return {
      ...plan,
      ...(target && plan.canApply
        ? { applyArgs: ['registry', 'pull', ...plan.roots, '--out', target.input] }
        : {}),
      ...(target ? { destination: target.absolute } : {}),
      destinationChecked,
      written: false,
    };
  }

  // Fetch everything before touching the filesystem, so a changed or corrupt file writes nothing.
  const content = new Map();
  await mapLimit(entries, async ({ id, file, path }) => {
    signal?.throwIfAborted();
    const data = await source.file(items.get(id), file, { signal });
    signal?.throwIfAborted();
    if (!(data instanceof Uint8Array) || data.byteLength !== file.size || sha256(data) !== file.sha256)
      throw integrity(`${path} does not match its manifest. Nothing was written; repeat the pull.`, {
        id,
        path: file.path,
      });
    content.set(path, data);
  });

  let pulled;
  try {
    pulled = await pullExample(
      { getFile: async (_manifest, file) => content.get(file.path) },
      { files },
      target.absolute,
      { platform, signal }
    );
  } catch (error) {
    throw fromStaging(error, target.absolute);
  }
  return {
    ...plan,
    destination: await realpath(pulled.out),
    destinationChecked: true,
    written: true,
  };
}
