import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureSource, writeFixtureTree } from '../../../../../lib/registry-api/test-tree';
import { DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT } from './route';

let root: string;

beforeEach(() => {
  root = writeFixtureTree();
  process.env.VGPU_REGISTRY_LOCAL_ROOT = root;
});

afterEach(() => {
  delete process.env.VGPU_REGISTRY_LOCAL_ROOT;
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const url = 'https://vgpu.sh/api/registry/v1/';
const context = (path: string) => ({ params: Promise.resolve({ artifact: path.split('/') }) });
const get = (path: string, headers?: HeadersInit) => GET(new Request(url + path, { headers }), context(path));

describe('/api/registry/v1/[...artifact]', () => {
  it('serves the index and a manifest as JSON', async () => {
    for (const path of ['index.json', 'primitive/foam/manifest.json']) {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(response.headers.get('cache-control')).toBe('public, max-age=60, must-revalidate');
      expect(response.headers.get('content-length')).toBe(String((await response.clone().arrayBuffer()).byteLength));
      expect((await response.json()).schemaVersion).toBe(1);
    }
  });

  it('serves file bytes as an opaque download, never as script or markup', async () => {
    const response = await get('primitive/foam/files/foam.ts.raw');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe(fixtureSource);
  });

  it('answers HEAD without a body and a matching If-None-Match with 304', async () => {
    const path = 'primitive/foam/files/foam.ts.raw';
    const head = await HEAD(new Request(url + path, { method: 'HEAD' }), context(path));
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(String(fixtureSource.length));
    expect(await head.text()).toBe('');
    const etag = head.headers.get('etag');
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect((await get(path, { 'If-None-Match': etag as string })).status).toBe(304);
  });

  it.each([
    'primitive/foam/files/secret.ts.raw',
    'primitive/foam/files/foam.ts',
    'primitive/foam/files/../manifest.json.raw',
    '../../package.json',
    'primitive/missing/manifest.json',
    'latest.json',
  ])('returns the JSON 404 for %s', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: { code: 'VGPU-REGISTRY-NOT-FOUND', message: 'Registry artifact not found' } });
  });

  it('returns an opaque 500 when stored bytes fail verification', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeFileSync(join(root, 'primitive/foam/files/foam.ts.raw'), 'tampered\n');
    const response = await get('primitive/foam/files/foam.ts.raw');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: 'VGPU-REGISTRY-STORAGE', message: 'Registry storage verification failed' } });
    expect(log).toHaveBeenCalledOnce();
  });

  it('is read-only', async () => {
    for (const handler of [POST, PUT, PATCH, DELETE]) {
      const response = await handler(new Request(`${url}index.json`, { method: 'POST' }), context('index.json'));
      expect(response.status).toBe(405);
      expect(response.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
    }
    expect((await OPTIONS(new Request(`${url}index.json`, { method: 'OPTIONS' }))).status).toBe(204);
  });
});
