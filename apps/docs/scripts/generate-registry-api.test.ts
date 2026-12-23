import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import ts from 'typescript';
import { createRegistrySource } from '@vgpu/cli/lib/registry/source.js';
import { createRegistryService } from '@vgpu/cli/lib/registry/service.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { registryExampleSlugs, registryPrimitiveSlugs } from '../lib/registry-slugs';
import { readRegistryArtifact } from '../lib/registry-api/store';
import {
  buildRegistryApi,
  hasRequiredNotices,
  REGISTRY_LIMITS,
  REGISTRY_ROLES,
  summarize,
  writeRegistryApi,
} from './generate-registry-api.mjs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ItemApi } from '../components/item-api';
import { apiMarkdown } from '../lib/api-markdown';
import type { ApiReference } from '../lib/registry-site';
import { readWgsl } from './registry-reference.mjs';

interface Summary {
  id: string;
  kind: 'primitive' | 'example';
  slug: string;
  title: string;
  summary: string;
  category: string;
  aliases: string[];
  exports: string[];
  uses: string[];
  canPull: boolean;
  blockedReason?: string;
  manifestSha256: string;
}
interface Manifest {
  schemaVersion: 1;
  id: string;
  description: string;
  packages: string[];
  inputs: string[];
  integration: string[];
  notices: string[];
  files: { path: string; role: string; size: number; sha256: string }[];
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

interface ApiEntry { name: string; kind: string; signature: string; description?: string; role?: string; members?: { signature: string; description?: string }[] }
interface SiteData { api: { shaderFirst: boolean; typescript: ApiEntry[]; wgsl: ApiEntry[] }; page?: { files: string[]; packages: string[] } }

let items: Map<string, Summary>;
let artifacts: Map<string, Uint8Array>;
let vgpuVersion: string;
let site: Map<string, SiteData>;

const base = (id: string) => id.replace(':', '/');
const manifest = (id: string): Manifest =>
  JSON.parse(decode(artifacts.get(`${base(id)}/manifest.json`) as Uint8Array));
const paths = (id: string) => manifest(id).files.map((file) => file.path);
const closure = (id: string, seen = new Set<string>()) => {
  for (const dependency of (items.get(id) as Summary).uses) {
    if (!seen.has(dependency)) closure(dependency, seen.add(dependency));
  }
  return seen;
};
// Where a pull puts an item: primitives at <slug>/, scenes at examples/<slug>/.
const destination = (id: string) => (id.startsWith('example:') ? `examples/${id.slice(8)}` : id.slice(10));

beforeAll(async () => {
  const built = await buildRegistryApi();
  items = new Map((built.index.items as Summary[]).map((item) => [item.id, item]));
  artifacts = built.artifacts;
  vgpuVersion = built.index.vgpuVersion;
  site = built.site as Map<string, SiteData>;
});

describe('registry catalogue publication', () => {
  it('retires only the old surface scene, including its published files', () => {
    expect(items.has('example:fft-ocean-surface')).toBe(false);
    expect([...artifacts.keys()].some((key) => key.startsWith('example/fft-ocean-surface/'))).toBe(false);
    expect(items.get('example:realistic-ocean')?.title).toBe('Realistic ocean');
    expect(items.get('example:fft-ocean')?.title).toBe('Particles ocean');
    expect(items.get('primitive:fft-ocean')?.title).toBe('FFT ocean');
  });

  it('documents the right command for each scene, including inspect-only dependencies', () => {
    for (const item of items.values()) {
      if (item.kind !== 'example') continue;
      const readme = decode(artifacts.get(`${base(item.id)}/files/README.md.raw`) as Uint8Array);
      expect(readme.includes(`vgpu registry pull ${item.id} `), item.id).toBe(item.canPull);
      if (!item.canPull) expect(readme).toContain(`vgpu registry show ${item.id}`);
    }
  });

  it('publishes all catalogue items once, under kind:slug, in ID order', () => {
    const all = [...items.values()];
    expect(all.map((item) => item.id)).toEqual(
      [
        ...registryExampleSlugs.map((slug) => `example:${slug}`),
        ...registryPrimitiveSlugs.map((slug) => `primitive:${slug}`),
      ].sort()
    );
    expect(all.map((item) => item.id)).toEqual(all.map((item) => `${item.kind}:${item.slug}`).sort());
    expect(items.has('primitive:fft-ocean') && items.has('example:fft-ocean')).toBe(true);
    expect(vgpuVersion).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('finds curated tags and reverse links, and exposes runtime requirements before pulling', async () => {
    const source = createRegistrySource({ read: async (path: string) => artifacts.get(path)! });
    const service = createRegistryService({ source });
    const glass = await service.execute({ operation: 'search', query: 'frosted-glass', kind: 'example' });
    expect(glass).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ id: 'example:typegpu-liquid-glass', canPull: false }),
      ]),
    });
    const ocean = await service.execute({
      operation: 'search',
      query: 'ocean',
      kind: 'primitive',
      limit: 50,
    });
    expect(ocean).toMatchObject({
      results: expect.arrayContaining([expect.objectContaining({ id: 'primitive:jacobian-foam' })]),
    });
    const plan = await service.execute({ operation: 'plan', ids: ['example:chrome-logo'] });
    expect(plan).toMatchObject({
      requirements: expect.arrayContaining([
        expect.objectContaining({
          id: 'example:chrome-logo',
          inputs: expect.arrayContaining([expect.stringContaining('studio-small-08')]),
        }),
      ]),
    });
  });

  it.each([
    ['iridescent', 'primitive:thin-film-iridescence'],
    ['jump flooding', 'primitive:jump-flood'],
    ['distance field', 'primitive:jump-flood'],
    ['distance transform', 'primitive:jump-flood'],
    ['topographic contour', 'primitive:filtered-stripe-mask'],
    ['contour lines', 'primitive:filtered-stripe-mask'],
    ['ink outlines', 'primitive:flow-xdog-lines'],
    ['edge preserving filter', 'primitive:anisotropic-kuwahara'],
    ['image filter posterize', 'primitive:flow-xdog-lines'],
    ['color quantization', 'primitive:stepped-gradient'],
  ])('surfaces a reusable primitive for %s on the first three results', async (query, id) => {
    const source = createRegistrySource({ read: async (path: string) => artifacts.get(path)! });
    const service = createRegistryService({ source });
    const page = await service.execute({ operation: 'search', query, limit: 3 });
    expect(page).toMatchObject({
      results: expect.arrayContaining([expect.objectContaining({ id, canPull: true })]),
    });
  });

  it('stays inside the limits the registry client enforces', () => {
    expect((artifacts.get('index.json') as Uint8Array).byteLength).toBeLessThanOrEqual(REGISTRY_LIMITS.index);
    for (const item of items.values()) {
      const bytes = artifacts.get(`${base(item.id)}/manifest.json`) as Uint8Array;
      expect(bytes.byteLength, item.id).toBeLessThanOrEqual(REGISTRY_LIMITS.manifest);
      expect(sha256(bytes), item.id).toBe(item.manifestSha256);
      expect(item.summary.length, item.id).toBeLessThanOrEqual(180);
      expect(item.canPull, item.id).toBe(item.blockedReason === undefined);
    }
  });

  it('records every file with the bytes it serves, and serves nothing else', () => {
    const expected = new Set(['index.json']);
    for (const { id } of items.values()) {
      const document = manifest(id);
      expected.add(`${base(id)}/manifest.json`);
      expect(document.id).toBe(id);
      expect(document.notices.length, id).toBeGreaterThan(0);
      expect(new Set(document.files.map((file) => file.path.toLowerCase())).size, id).toBe(
        document.files.length
      );
      for (const file of document.files) {
        const key = `${base(id)}/files/${file.path}.raw`;
        const bytes = artifacts.get(key) as Uint8Array;
        expected.add(key);
        expect(file.path, id).toMatch(/^[a-zA-Z0-9_./-]+$/);
        expect(REGISTRY_ROLES, `${id} ${file.path}`).toContain(file.role);
        expect(bytes.byteLength, key).toBe(file.size);
        expect(file.size, key).toBeLessThanOrEqual(REGISTRY_LIMITS.file);
        expect(sha256(bytes), key).toBe(file.sha256);
        if (file.role !== 'asset') expect(() => decode(bytes), key).not.toThrow();
      }
    }
    expect([...artifacts.keys()].sort()).toEqual([...expected].sort());
  });

  it('ships runtime files only: no site wrapper, demo, test, probe or metadata of a role-based item', () => {
    for (const { id, kind } of items.values()) {
      for (const path of paths(id)) {
        expect(path, id).not.toMatch(/(^|\/)(meta|render-thumbnail)\.ts$|\.test\.ts$|^demo\/|^tools\//);
        if (kind === 'primitive') expect(path, id).not.toBe('page.tsx');
      }
    }
    expect(paths('primitive:gerstner-waves')).not.toContain('parity.wgsl');
    expect(paths('primitive:subpixel-morphological-aa')).not.toContain('fixture.png');
  });

  it('follows the import graph to files without a primary role', () => {
    expect(manifest('primitive:marching-cubes').files).toContainEqual(
      expect.objectContaining({ path: 'cases.ts', role: 'source' })
    );
    expect(paths('primitive:loop-blinn-curves')).toContain('fill.ts');
    expect(manifest('primitive:msdf-text').files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'atlas.json', role: 'asset' }),
        expect.objectContaining({ path: 'OFL.txt', role: 'notice' }),
      ])
    );
    expect(manifest('example:undertow').files).toContainEqual(
      expect.objectContaining({ path: 'reef.gltf.json', role: 'asset' })
    );
  });

  it('leaves every pullable tree closed under its relative imports', () => {
    for (const item of items.values()) {
      if (!item.canPull) continue;
      const pulled = new Set<string>();
      for (const id of [item.id, ...closure(item.id)]) {
        expect((items.get(id) as Summary).canPull, `${item.id} -> ${id}`).toBe(true);
        for (const path of paths(id)) pulled.add(`${destination(id)}/${path}`);
      }
      for (const path of paths(item.id)) {
        if (!/\.(?:tsx?|mts|mjs|js|wgsl)$/.test(path)) continue;
        const source = decode(artifacts.get(`${base(item.id)}/files/${path}.raw`) as Uint8Array);
        for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
          const specifier = fileName.replace(/\?.*$/, '');
          if (!specifier.startsWith('.')) continue;
          const target = posix.join(destination(item.id), posix.dirname(path), specifier);
          const found = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`].some((candidate) =>
            pulled.has(candidate)
          );
          expect(found, `${item.id} ${path} imports ${specifier}`).toBe(true);
        }
      }
    }
  });

  it('publishes Jacobian foam for whitecaps without an ocean simulation', () => {
    const foam = items.get('primitive:jacobian-foam') as Summary;
    expect(foam.aliases).toEqual(expect.arrayContaining(['whitecaps', 'breaking waves', 'sea foam']));
    expect(foam.exports).toEqual(
      expect.arrayContaining(['createJacobianFoam', 'jacobianFoamLaceUniform', 'jacobianFoamSample'])
    );
    expect(foam).toMatchObject({ uses: [], canPull: true, category: 'water' });
    const document = manifest(foam.id);
    expect(document.files.map((file) => `${file.role}:${file.path}`)).toEqual([
      'typescript:jacobian-foam.ts',
      'wgsl:jacobian-foam.wgsl',
      'pass:passes/accumulate.wgsl',
      'readme:README.md',
      'notice:LICENSE',
    ]);
    expect(document.packages).toEqual(['vgpu']);
    expect(document.inputs.join(' ')).toContain('displacement');
    expect(document.integration[1]).toContain('foam.encode(frame, deltaSeconds)');
    // The cited call site is real, published source.
    expect(
      decode(artifacts.get('example/realistic-ocean/files/realistic-ocean.ts.raw') as Uint8Array)
    ).toContain('foam.encode');
  });

  it('resolves the closures of the acceptance gates', () => {
    const ocean = items.get('example:realistic-ocean') as Summary;
    expect(ocean.canPull).toBe(true);
    expect(ocean.uses).toHaveLength(6);
    expect([...closure(ocean.id)].sort()).toEqual([
      'primitive:fft-ocean',
      'primitive:ggx-microfacet-brdf',
      'primitive:jacobian-foam',
      'primitive:microfacet-water',
      'primitive:pyramid-bloom',
      'primitive:raymarched-cloud-layer',
      'primitive:sky-view-lut',
    ]);
    expect((items.get('example:honey-pancakes') as Summary).uses).toHaveLength(4);
    expect(closure('example:honey-pancakes').size).toBe(6);
  });

  it('serves the written tree of foam and the realistic ocean through the store, byte for byte', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'vgpu-registry-tree-'));
    process.env.VGPU_REGISTRY_LOCAL_ROOT = join(parent, 'registry-api');
    try {
      await writeRegistryApi(artifacts, join(parent, 'registry-api'));
      expect(await readRegistryArtifact('index.json')).toEqual(artifacts.get('index.json'));
      let files = 0;
      for (const id of ['example:realistic-ocean', ...closure('example:realistic-ocean')]) {
        expect(await readRegistryArtifact(`${base(id)}/manifest.json`)).toEqual(
          artifacts.get(`${base(id)}/manifest.json`)
        );
        for (const path of paths(id)) {
          const key = `${base(id)}/files/${path}.raw`;
          expect(
            Buffer.from(await readRegistryArtifact(key)).equals(
              Buffer.from(artifacts.get(key) as Uint8Array)
            ),
            key
          ).toBe(true);
          files += 1;
        }
      }
      expect(files).toBeGreaterThan(30);
    } finally {
      delete process.env.VGPU_REGISTRY_LOCAL_ROOT;
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('keeps the ordered file list of a gallery example and reports what it cannot carry', () => {
    const logo = manifest('example:chrome-logo');
    expect(logo.files[0]).toMatchObject({ path: 'index.tsx', role: 'typescript' });
    expect(logo.files.at(-2)).toMatchObject({ path: 'README.md', role: 'readme' });
    expect(logo.packages).toEqual(['lil-gui', 'react', 'vgpu']);
    expect(logo.inputs).toEqual([expect.stringContaining('/examples/chrome-logo/studio-small-08.rgbe.png')]);
    expect(logo.notices[0]).toBe('Item licence: not recorded in its metadata.');
  });

  it('marks an incomplete item inspect-only and says why', () => {
    // renderer.ts imports ./bench on demand, and the frozen v1 file list does not include it.
    expect(items.get('example:atmosphere')).toMatchObject({
      canPull: false,
      blockedReason: expect.stringContaining('./bench'),
    });
    expect(paths('example:atmosphere')).toContain('renderer.ts');
  });

  it('does not replace unrelated content or accept arbitrary output paths', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'registry-output-'));
    const dir = join(parent, 'registry-api');
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, 'keep'), 'mine');
      for (const output of ['', '.', dir])
        await expect(writeRegistryApi(artifacts, output)).rejects.toThrow();
      expect(readFileSync(join(dir, 'keep'), 'utf8')).toBe('mine');
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('allows pulling complete primitives and their dependants without a clearance label', () => {
    for (const id of ['primitive:sph-fluid', 'primitive:boids', 'primitive:blelloch-scan',
      'primitive:marching-cubes', 'primitive:mis-path-tracer', 'example:honey-pancakes']) {
      expect(items.get(id), id).toMatchObject({ canPull: true });
    }
    expect(items.get('example:typegpu-liquid-glass')?.canPull).toBe(false);
    expect(decode(artifacts.get('primitive/jacobian-foam/files/LICENSE.raw')!)).toContain(
      'Permission is hereby granted'
    );
  });

  it('requires the notice in both Sobol headers, not just one', () => {
    const noticeFiles = ['owen-scrambled-sobol.ts', 'owen-scrambled-sobol.wgsl'];
    const credit = { noticeFiles, licence: 'BSD-style', notice: 'Copyright (c) 2008, Frances Y. Kuo and Stephen Joe. All rights reserved.' };
    const read = (path: string) => decode(artifacts.get(`primitive/owen-scrambled-sobol/files/${path}.raw`)!);
    expect(hasRequiredNotices(credit, {}, noticeFiles, read)).toBe(true);
    const missingAuthor = (path: string) =>
      path.endsWith('.wgsl') ? read(path).replace(' and Stephen Joe', '') : read(path);
    expect(hasRequiredNotices(credit, {}, noticeFiles, missingAuthor)).toBe(false);
  });

  it.each(['demo', 'page'])('checks a %s notice without publishing demo assets', (role) => {
    const notice = 'demo/ofl.txt';
    const credit = { notice, licence: 'SIL OFL 1.1', noticeFiles: [notice] };
    const files = { [role]: [notice] };
    expect(hasRequiredNotices(credit, files, [], () => 'Copyright 2023. SIL Open Font License')).toBe(true);
    expect(hasRequiredNotices(credit, files, [], () => undefined)).toBe(false);
    const mit = () => decode(artifacts.get('primitive/jacobian-foam/files/LICENSE.raw')!);
    expect(hasRequiredNotices(credit, files, [], mit)).toBe(false);
    expect(paths('primitive:quadratic-glyph-coverage')).not.toContain(notice);
  });

  it('carries original licence notices without a review verdict', () => {
    expect(manifest('primitive:hosek-wilkie-sky').notices.join('\n')).toContain(
      'Lukas Hosek and Alexander Wilkie'
    );
    expect(manifest('primitive:boids').notices).toHaveLength(2);
    expect(manifest('primitive:owen-scrambled-sobol').notices.join('\n')).toContain('Frances Y. Kuo and Stephen Joe');
    expect(manifest('primitive:quadratic-glyph-coverage').notices.join('\n')).toContain('SIL OFL 1.1');
    expect(paths('primitive:msdf-text')).toContain('OFL.txt');
    expect(paths('example:glowing-type')).toContain('ofl.txt');
  });

  it('summarises with the first sentence', () => {
    expect(summarize('Foam where waves break. It fades.')).toBe('Foam where waves break. It fades.');
    expect(summarize('A long first sentence that keeps going on and on. Then more.')).toBe(
      'A long first sentence that keeps going on and on.'
    );
    expect(summarize('word '.repeat(80)).length).toBeLessThanOrEqual(180);
  });
});

describe('site data', () => {
  const api = (path: string) => (site.get(path) as SiteData).api;

  it('documents exactly the exports the index names, and their types', () => {
    for (const [path, { api: { typescript, wgsl } }] of site) {
      const names = new Set([...typescript, ...wgsl].map(({ name }) => name));
      const { exports } = items.get(path.replace('/', ':')) as Summary;
      // An example's shaders are its own passes, not something to call.
      if (path.startsWith('primitive/')) expect(exports.filter((name) => !names.has(name)), path).toEqual([]);
    }
  });

  it('puts the function a README calls first, then what it returns and what it takes', () => {
    const [create, returned, accepted] = api('primitive/sph-fluid').typescript;

    expect(create).toMatchObject({ name: 'createSphFluid', signature: 'createSphFluid(\n  gpu: Gpu,\n  options: SphFluidOptions,\n): Promise<SphFluid>' });
    expect(returned).toMatchObject({ name: 'SphFluid', role: 'returns' });
    expect(accepted).toMatchObject({ name: 'SphFluidOptions', role: 'accepts' });
    // An interface shows the members it inherits: a reader fills in one object, not two.
    expect(accepted?.members?.map(({ signature }) => signature)).toEqual(
      expect.arrayContaining(['positions: Float32Array', 'gravity?: readonly [number, number, number]'])
    );
    expect(returned?.members).toContainEqual({
      signature: 'densities: StorageBuffer',
      description: 'One f32 per particle at the start of the last step; zero after reset.',
    });
  });

  it('starts with the shader when the README does', () => {
    expect(api('primitive/sph-fluid').shaderFirst).toBe(false);
    expect(api('primitive/ggx-microfacet-brdf').shaderFirst).toBe(true);
  });

  it('spells out an object a scene returns without a name', () => {
    const create = api('example/honey-pancakes').typescript[0];

    expect(create?.signature).toMatch(/Promise<\{ … \}>$/);
    expect(create?.members?.map(({ signature }) => signature)).toContain('reset(): void');
  });

  it('keeps the alternatives of a type instead of merging them into one list', () => {
    const batch = api('primitive/instanced-bvh').typescript.find(({ name }) => name === 'InstancedBvhBatch');

    expect(batch?.members).toBeUndefined();
    expect(batch?.signature).toContain("{ mode?: 'closest'; hits: StorageBuffer; blocked?: never }");
    expect(batch?.signature).toContain("{ mode: 'any'; blocked: StorageBuffer; hits?: never }");
  });

  it('shows every signature on the page and in the Markdown', () => {
    const squash = (text: string) => text.replace(/\s+/g, '');
    const unescape = (html: string) =>
      html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    for (const [path, { api: reference }] of site) {
      const page = squash(unescape(renderToStaticMarkup(createElement(ItemApi, { api: reference as ApiReference }))));
      const markdown = squash(apiMarkdown(reference as ApiReference));
      for (const { signature, members = [] } of [...reference.typescript, ...reference.wgsl]) {
        // The Markdown puts the members of a nameless object where its signature says `…`.
        for (const text of [...signature.split('{ … }'), ...members.map((member) => member.signature)]) {
          expect(page.includes(squash(text)), `${path} page: ${text}`).toBe(true);
          expect(markdown.includes(squash(text)), `${path} Markdown: ${text}`).toBe(true);
        }
      }
    }
  });

  it('prints nothing that only makes sense on the machine that built it', () => {
    for (const [path, { api: { typescript, wgsl } }] of site) {
      for (const { signature, members = [] } of [...typescript, ...wgsl]) {
        for (const text of [signature, ...members.map((member) => member.signature)]) {
          expect(text, path).not.toMatch(/import\(|\/\*|node_modules/);
        }
      }
    }
  });

  it('lists the files a live page runs on, without the metadata of the site', () => {
    const page = (site.get('example/translucent-statues') as SiteData).page;

    expect(page?.files).toContain('registry/examples/translucent-statues/page.tsx');
    // A worker is reached through `new URL`, not an import.
    expect(page?.files).toContain('registry/examples/translucent-statues/demo/prepare.worker.ts');
    expect(page?.files).toContain('registry/pcg-hash/pcg-hash.wgsl');
    for (const [path, data] of site) {
      if (path.startsWith('example/')) expect(data.page?.files.length, path).toBeLessThan(120);
    }
  });
});

describe('readWgsl', () => {
  it('reads functions, structs and constants with the comments above them', () => {
    expect(readWgsl(`// Copyright someone.

// How dark a puff is.
// Between 0 and 1.
export fn puff(@location(0) uv: vec2f, field: texture_2d<f32>) -> @location(0) vec4f {
  return vec4f(uv, 0.0, 1.0);
}
fn hidden() {}
export struct Puff {
  // Metres.
  size: f32,
  @align(16) tint: vec3f, // Linear.
}
export const PUFFS: u32 = 8u; // enough
`)).toEqual([
      { name: 'puff', kind: 'function', description: 'How dark a puff is. Between 0 and 1.', signature: 'puff(uv: vec2f, field: texture_2d<f32>) -> vec4f' },
      { name: 'Puff', kind: 'type', description: undefined, signature: 'Puff', members: [{ signature: 'size: f32', description: 'Metres.' }, { signature: 'tint: vec3f', description: 'Linear.' }] },
      { name: 'PUFFS', kind: 'value', description: undefined, signature: 'PUFFS: u32 = 8u' },
    ]);
  });
});
