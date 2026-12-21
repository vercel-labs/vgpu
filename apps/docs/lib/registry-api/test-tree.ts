import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export const fixtureSource = 'export const foam = 1;\n';

/**
 * Writes a one-item registry tree for the store and route tests: `primitive:foam` publishing
 * `foam.ts` and `passes/accumulate.wgsl`, plus `secret.ts.raw` on disk that no manifest lists.
 */
export function writeFixtureTree(): string {
  const root = mkdtempSync(join(tmpdir(), 'vgpu-registry-api-'));
  const write = (path: string, content: string) => {
    const bytes = new TextEncoder().encode(content);
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), bytes);
    return bytes;
  };
  const files = [
    ['foam.ts', fixtureSource, 'typescript'],
    ['passes/accumulate.wgsl', '// pass\n', 'pass'],
  ].map(([path, content, role]) => {
    const bytes = write(`primitive/foam/files/${path}.raw`, content);
    return { path, role, size: bytes.byteLength, sha256: sha256(bytes) };
  });
  write('primitive/foam/files/secret.ts.raw', 'unlisted\n');
  const manifest = write('primitive/foam/manifest.json', `${JSON.stringify({
    schemaVersion: 1, id: 'primitive:foam', description: 'Foam.', packages: [], inputs: [], integration: [], notices: [], files,
  })}\n`);
  write('index.json', `${JSON.stringify({
    schemaVersion: 1,
    vgpuVersion: '0.0.0',
    items: [{
      id: 'primitive:foam', kind: 'primitive', slug: 'foam', title: 'Foam', summary: 'Foam.', category: 'water',
      aliases: [], exports: [], uses: [], canPull: true, manifestSha256: sha256(manifest),
    }],
  })}\n`);
  return root;
}
