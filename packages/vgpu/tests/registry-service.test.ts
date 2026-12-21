import { describe, expect, it } from 'vitest';
import { sha256 } from '../lib/examples/hashing.js';
import { createRegistrySource } from '../lib/registry/source.js';
import { createRegistryService } from '../lib/registry/service.js';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value));
function fixture() {
  const objects = new Map<string, Buffer>();
  const items = ['primitive:fft-ocean', 'example:fft-ocean', 'primitive:foam', 'example:sea'].map((id) => {
    const [kind, slug] = id.split(':');
    const code = Buffer.from('first\nsecond\nfoam.encode(frame);\nlast\n');
    const prefix = `${kind}/${slug}`;
    objects.set(`${prefix}/files/main.ts.raw`, code);
    const manifest = encode({
      schemaVersion: 1,
      id,
      description: 'Test',
      packages: ['vgpu'],
      inputs: [],
      integration: [],
      notices: [],
      files: [{ path: 'main.ts', role: 'typescript', size: code.length, sha256: sha256(code) }],
    });
    objects.set(`${prefix}/manifest.json`, manifest);
    return {
      id,
      kind,
      slug,
      title: slug,
      summary: 'Water',
      category: 'water',
      canPull: true,
      manifestSha256: sha256(manifest),
      exports: slug === 'foam' ? ['createFoam'] : [],
      aliases: slug === 'foam' ? ['whitecaps'] : [],
      uses: slug === 'sea' ? ['primitive:foam'] : [],
    };
  });
  const index = { schemaVersion: 1, vgpuVersion: '0.6.0', items };
  objects.set('index.json', encode(index));
  const reads: string[] = [];
  const source = createRegistrySource({
    version: '0.6.0',
    read: async (path: string) => {
      reads.push(path);
      return objects.get(path)!;
    },
  });
  return { objects, reads, index, service: createRegistryService({ source }) };
}

describe('registry agent workflow', () => {
  it('discovers by effect, export and reverse edge without downloading source', async () => {
    const { service, reads } = fixture();
    for (const query of ['whitecaps', 'createFoam']) {
      const { results } = await service.execute({ operation: 'search', query, kind: 'primitive' });
      expect(results.map((r: any) => r.id)).toEqual(['primitive:foam']);
    }
    const { results } = await service.execute({ operation: 'search', uses: 'primitive:foam' });
    expect(results.map((r: any) => r.id)).toEqual(['example:sea']);
    expect(reads.every((p) => p === 'index.json')).toBe(true);
  });
  it('paginates stably and rejects cursors after catalogue changes', async () => {
    const { service, index, objects } = fixture();
    const first = await service.execute({ operation: 'search', limit: 2 });
    const next = await service.execute({ operation: 'search', cursor: first.nextCursor });
    expect(new Set([...first.results, ...next.results].map((r) => r.id)).size).toBe(4);
    index.items.pop();
    objects.set('index.json', encode(index));
    await expect(service.execute({ operation: 'search', cursor: first.nextCursor })).rejects.toMatchObject({
      exitCode: 2,
    });
  });
  it('rejects ambiguous IDs and distinguishes consumers from dependencies', async () => {
    const { service } = fixture();
    await expect(service.execute({ operation: 'show', id: 'fft-ocean' })).rejects.toMatchObject({
      exitCode: 2,
      details: { candidates: expect.arrayContaining(['example:fft-ocean', 'primitive:fft-ocean']) },
    });
    expect(await service.execute({ operation: 'show', id: 'foam' })).toMatchObject({
      id: 'primitive:foam',
      uses: [],
      usedBy: ['example:sea'],
    });
  });
  it('reads only declared files with precise ranges and literal context', async () => {
    const { service, reads } = fixture();
    const input = { operation: 'read', id: 'sea', path: 'main.ts' };
    await expect(service.execute({ ...input, path: '../secrets' })).rejects.toMatchObject({ exitCode: 2 });
    expect(reads).toHaveLength(0);
    expect((await service.execute({ ...input, lines: '2:3' })).content).toBe('second\nfoam.encode(frame);\n');
    expect((await service.execute({ ...input, match: 'foam.encode(' })).content).toContain(
      '3: foam.encode(frame);'
    );
    expect((await service.execute({ ...input, match: '.*' })).content).toBe('');
  });
  it('verifies both manifest and source integrity before returning content', async () => {
    for (const key of ['example/sea/manifest.json', 'example/sea/files/main.ts.raw']) {
      const { objects, service } = fixture();
      objects.set(key, Buffer.from('changed'));
      await expect(service.execute({ operation: 'read', id: 'sea', path: 'main.ts' })).rejects.toMatchObject({
        exitCode: 5,
      });
    }
  });
  it('does not probe local paths or allow downloads from read-only transports', async () => {
    const { service, reads } = fixture();
    for (const operation of ['plan', 'download'])
      await expect(
        service.execute({ operation, ids: ['sea'], destination: 'somewhere' })
      ).rejects.toMatchObject({ exitCode: 2 });
    expect(reads).toHaveLength(0);
  });
});
