import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readRegistryArtifact, RegistryArtifactNotFoundError } from './store';
import { fixtureSource, writeFixtureTree } from './test-tree';

let root: string;

beforeEach(() => {
  root = writeFixtureTree();
  process.env.VGPU_REGISTRY_LOCAL_ROOT = root;
});

afterEach(() => {
  delete process.env.VGPU_REGISTRY_LOCAL_ROOT;
  rmSync(root, { recursive: true, force: true });
});

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('readRegistryArtifact', () => {
  it('reads the index, a listed manifest and a listed file', async () => {
    expect(JSON.parse(text(await readRegistryArtifact('index.json'))).items[0].id).toBe('primitive:foam');
    expect(JSON.parse(text(await readRegistryArtifact('primitive/foam/manifest.json'))).id).toBe('primitive:foam');
    expect(text(await readRegistryArtifact('primitive/foam/files/foam.ts.raw'))).toBe(fixtureSource);
    expect(text(await readRegistryArtifact('primitive/foam/files/passes/accumulate.wgsl.raw'))).toBe('// pass\n');
  });

  it.each([
    'primitive/foam/files/secret.ts.raw', // on disk, in no manifest
    'primitive/foam/files/foam.ts', // file paths carry .raw
    'primitive/foam/files/passes/../foam.ts.raw',
    'primitive/foam/files/../manifest.json.raw',
    'primitive/foam/../../package.json',
    '../index.json',
    '/index.json',
    'primitive/foam',
    'primitive/foam/manifest.json/',
    'primitive/other/manifest.json',
    'example/foam/manifest.json',
    'widget/foam/manifest.json',
    'primitive/Foam/manifest.json',
    'primitive\\foam\\manifest.json',
    'primitive/foam/files/foam.ts.raw\0',
    '',
  ])('rejects %j as not found', async (path) => {
    const error = await readRegistryArtifact(path).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(RegistryArtifactNotFoundError);
    expect((error as RegistryArtifactNotFoundError).code).toBe('ENOENT');
  });

  it('fails closed, and not as a 404, when a file no longer matches its manifest', async () => {
    writeFileSync(join(root, 'primitive/foam/files/foam.ts.raw'), 'export const foam = 2;\n');
    const error = await readRegistryArtifact('primitive/foam/files/foam.ts.raw').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RegistryArtifactNotFoundError);
    expect((error as Error).message).toContain('integrity mismatch');
  });

  it('fails closed when a manifest no longer matches the index', async () => {
    writeFileSync(join(root, 'primitive/foam/manifest.json'), '{"schemaVersion":1,"id":"primitive:foam","files":[]}\n');
    await expect(readRegistryArtifact('primitive/foam/manifest.json')).rejects.toThrow('integrity mismatch');
    await expect(readRegistryArtifact('primitive/foam/files/foam.ts.raw')).rejects.toThrow('integrity mismatch');
  });

  it('never follows a symbolic link, even for a listed path', async () => {
    const listed = join(root, 'primitive/foam/files/foam.ts.raw');
    rmSync(listed);
    symlinkSync(join(root, 'primitive/foam/files/secret.ts.raw'), listed);
    await expect(readRegistryArtifact('primitive/foam/files/foam.ts.raw')).rejects.toBeInstanceOf(RegistryArtifactNotFoundError);
  });

  it('honours an aborted signal', async () => {
    const reason = new Error('stop');
    await expect(readRegistryArtifact('index.json', AbortSignal.abort(reason))).rejects.toBe(reason);
  });
});
