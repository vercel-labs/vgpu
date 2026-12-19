import { createHash } from 'node:crypto';
import { readRegistryArtifact, RegistryArtifactNotFoundError } from './store';

export type ReadMethod = 'GET' | 'HEAD';

/**
 * The catalogue changes with each deployment and its URLs carry no revision, so nothing here is
 * immutable: clients revalidate, and verify every body against the digest its parent records.
 */
export const REGISTRY_CACHE_CONTROL = 'public, max-age=60, must-revalidate';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'If-None-Match',
  'Access-Control-Expose-Headers': 'ETag, Content-Length',
  'X-Content-Type-Options': 'nosniff',
} as const;

/**
 * Serves one artifact of /api/registry/v1 from the route's catch-all segments. JSON documents are
 * `application/json`; file bytes are always `application/octet-stream`, whatever they contain, so
 * no published source is ever rendered or executed by a browser.
 */
export async function registryArtifactResponse(
  request: Request,
  method: ReadMethod,
  segments: readonly string[],
): Promise<Response> {
  const path = segments.join('/');
  let bytes: Uint8Array;
  try {
    bytes = await readRegistryArtifact(path);
  } catch (error) {
    if (error instanceof RegistryArtifactNotFoundError) {
      return errorResponse(404, 'VGPU-REGISTRY-NOT-FOUND', 'Registry artifact not found');
    }
    // Fail closed and opaque; the cause is only useful server-side.
    const cause = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`VGPU-REGISTRY-STORAGE ${method} ${new URL(request.url).pathname} — ${cause}`);
    return errorResponse(500, 'VGPU-REGISTRY-STORAGE', 'Registry storage verification failed');
  }

  const etag = `"${createHash('sha256').update(bytes).digest('hex')}"`;
  const headers = new Headers({
    ...CORS_HEADERS,
    'Cache-Control': REGISTRY_CACHE_CONTROL,
    'Content-Type': path.endsWith('.raw') ? 'application/octet-stream' : 'application/json; charset=utf-8',
    'Content-Length': String(bytes.byteLength),
    ETag: etag,
  });
  if (etagMatches(request.headers.get('if-none-match'), etag)) {
    headers.delete('Content-Length');
    return new Response(null, { status: 304, headers });
  }
  return new Response(method === 'HEAD' ? null : Buffer.from(bytes), { status: 200, headers });
}

export function optionsResponse(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function methodNotAllowedResponse(): Response {
  const response = errorResponse(405, 'VGPU-REGISTRY-METHOD-NOT-ALLOWED', 'Only GET, HEAD, and OPTIONS are allowed');
  response.headers.set('Allow', 'GET, HEAD, OPTIONS');
  return response;
}

function errorResponse(status: number, code: string, message: string): Response {
  const body = `${JSON.stringify({ error: { code, message } })}\n`;
  return new Response(body, {
    status,
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(body)),
    },
  });
}

function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((candidate) => {
    const value = candidate.trim();
    return value === '*' || value === etag || value === `W/${etag}`;
  });
}
