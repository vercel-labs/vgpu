import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readBoundedLocalFile } from '../examples-api/safe-local-path';

/**
 * Reads the registry tree that `scripts/generate-registry-api.mjs` writes before the build and that
 * ships inside the deployment. The HTTP route and the hosted MCP both go through
 * `readRegistryArtifact`, so they serve the same bytes under the same allowlist.
 *
 * A path is never trusted on its shape alone: a manifest is served only for an item the index
 * lists, and a file only when that item's manifest lists it. Every read is checked against the
 * digest its parent document records, so a tree that was modified in place fails closed.
 */

export const REGISTRY_INDEX_MAX_BYTES = 1024 * 1024;
export const REGISTRY_MANIFEST_MAX_BYTES = 256 * 1024;
export const REGISTRY_FILE_MAX_BYTES = 4 * 1024 * 1024;

const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const ARTIFACT = new RegExp(`^(primitive|example)/(${SLUG})/(?:manifest\\.json|files/([a-zA-Z0-9_./-]+)\\.raw)$`);
const SHA256 = /^[a-f0-9]{64}$/;

/** Not in the published catalogue. `code` is `ENOENT`, which registry sources treat as unavailable. */
export class RegistryArtifactNotFoundError extends Error {
  readonly code = 'ENOENT';

  constructor(path: string) {
    super(`Registry artifact not found: ${path}`);
    this.name = 'RegistryArtifactNotFoundError';
  }
}

interface IndexItem {
  readonly id: string;
  readonly manifestSha256: string;
}

interface ManifestFile {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

const LOCAL_ROOT_LAYOUTS = ['generated/registry-api', 'apps/docs/generated/registry-api'] as const;
let cachedLocalRoot: string | undefined;

/**
 * Locates the generated tree. Traced files sit relative to the file-tracing root, which is the app
 * directory for a standalone build and the workspace root for a monorepo build, so both layouts are
 * probed from `process.cwd()` and the index decides which one is real. A miss is never cached.
 */
async function localRoot(): Promise<string> {
  const configured = process.env.VGPU_REGISTRY_LOCAL_ROOT;
  if (configured) return resolve(configured);
  if (cachedLocalRoot) return cachedLocalRoot;
  for (const layout of LOCAL_ROOT_LAYOUTS) {
    const candidate = resolve(process.cwd(), layout);
    try {
      await access(resolve(candidate, 'index.json'));
      cachedLocalRoot = candidate;
      return candidate;
    } catch {
      // Wrong layout for this runtime; try the next one.
    }
  }
  return resolve(process.cwd(), LOCAL_ROOT_LAYOUTS[0]);
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function parseJson(bytes: Uint8Array, label: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error(`Stored registry ${label} is invalid JSON`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Stored registry ${label} is invalid`);
  return value as Record<string, unknown>;
}

const isMissing = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error &&
  ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(String((error as NodeJS.ErrnoException).code));

/**
 * Reads a regular file below `root`, refusing a symbolic link at any level. The generated tree holds
 * none, so a link means it was tampered with, and following one could leave the tree. Every caller
 * passes a path the catalogue lists; the segment check is a second line, not the allowlist.
 */
async function readTreeFile(root: string, path: string, limit: number): Promise<Uint8Array | undefined> {
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[\\\0]/.test(part))) return undefined;
  let current = root;
  try {
    for (const [index, part] of parts.entries()) {
      current = join(current, part);
      const stat = await lstat(current);
      if (stat.isSymbolicLink() || (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile())) return undefined;
    }
    const handle = await open(current, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return await readBoundedLocalFile(handle, limit, path);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

async function read(root: string, path: string, limit: number, signal?: AbortSignal): Promise<Uint8Array> {
  signal?.throwIfAborted();
  const bytes = await readTreeFile(root, path, limit);
  signal?.throwIfAborted();
  if (!bytes) throw new RegistryArtifactNotFoundError(path);
  return bytes;
}

/**
 * The bytes of one published artifact.
 *
 * `path` is relative to generated/registry-api and slash-separated: `index.json`,
 * `<kind>/<slug>/manifest.json` or `<kind>/<slug>/files/<item path>.raw`. Anything else, and any
 * path the catalogue does not list, rejects with `RegistryArtifactNotFoundError`. Bytes that do not
 * match the recorded digest reject with a plain `Error`.
 */
export async function readRegistryArtifact(path: string, signal?: AbortSignal): Promise<Uint8Array> {
  signal?.throwIfAborted();
  if (typeof path !== 'string' || path.length > 2048) throw new RegistryArtifactNotFoundError(String(path).slice(0, 80));
  const root = await localRoot();
  if (path === 'index.json') return read(root, path, REGISTRY_INDEX_MAX_BYTES, signal);

  const match = ARTIFACT.exec(path);
  if (!match) throw new RegistryArtifactNotFoundError(path);
  const [, kind, slug, filePath] = match;
  const base = `${kind}/${slug}`;

  const index = parseJson(await read(root, 'index.json', REGISTRY_INDEX_MAX_BYTES, signal), 'index');
  const items = Array.isArray(index.items) ? (index.items as IndexItem[]) : [];
  const item = items.find((candidate) => candidate?.id === `${kind}:${slug}`);
  if (!item) throw new RegistryArtifactNotFoundError(path);
  if (typeof item.manifestSha256 !== 'string' || !SHA256.test(item.manifestSha256)) throw new Error('Stored registry index is invalid');

  const manifestBytes = await read(root, `${base}/manifest.json`, REGISTRY_MANIFEST_MAX_BYTES, signal);
  if (sha256(manifestBytes) !== item.manifestSha256) throw new Error(`Stored registry integrity mismatch: ${base}/manifest.json`);
  if (filePath === undefined) return manifestBytes;

  const manifest = parseJson(manifestBytes, 'manifest');
  const files = Array.isArray(manifest.files) ? (manifest.files as ManifestFile[]) : [];
  const file = files.find((candidate) => candidate?.path === filePath);
  if (!file || filePath.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new RegistryArtifactNotFoundError(path);
  }
  if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > REGISTRY_FILE_MAX_BYTES ||
      typeof file.sha256 !== 'string' || !SHA256.test(file.sha256)) {
    throw new Error(`Stored registry manifest is invalid: ${base}`);
  }
  const bytes = await read(root, path, REGISTRY_FILE_MAX_BYTES, signal);
  if (bytes.byteLength !== file.size || sha256(bytes) !== file.sha256) {
    throw new Error(`Stored registry integrity mismatch: ${path}`);
  }
  return bytes;
}
