import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { isValidElement, type ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@vercel/geistdocs/components/button', () => ({
  Button: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/example-actions', () => ({
  ExampleActions: 'example-actions',
}));
vi.mock('@/components/example-preview', () => ({ ExamplePreview: () => null }));
vi.mock('@/components/example-source-viewer', () => ({ ExampleSourceViewer: () => null }));
vi.mock('@/components/catalogue-detail', () => ({ CatalogueDetail: 'catalogue-detail' }));
vi.mock('@/geistdocs', () => ({ translations: { en: {} } }));
vi.mock('@/lib/catalogue', async () => import('./catalogue'));
vi.mock('@/lib/registry-example-pages', async () => import('./registry-example-pages'));
vi.mock('@/lib/example-actions', () => ({
  buildExamplePrompt: () => 'example prompt',
  buildV0OpenUrl: () => 'https://v0.dev/chat',
}));
vi.mock('@/lib/example-readme', () => ({
  buildExampleSourceMarkdown: () => 'example source',
}));
vi.mock('@/lib/catalogue', async () => import('./catalogue'));
vi.mock('@/lib/examples-registry', async () => import('./examples-registry'));
vi.mock('@/lib/site', () => ({
  localizedSitePath: (pathname: string, lang: string) =>
    lang === 'en' ? pathname : `/${lang}${pathname}`,
  pageOpenGraph: ({ path, image }: { path: string; image?: string }) => ({
    url: path,
    images: [image ?? '/og.png'],
  }),
  siteUrl: (pathname: string) => pathname,
}));

import { exampleComponentLoaders } from './example-components';
import type { ExampleRenderer, RenderSize } from './example-renderer';
import { exampleSlugs, isExampleSlug } from './example-slugs';
import { exampleSources } from './examples-source.generated';
import { exampleAddedOn, newestFirst } from './example-added-on';
import {
  exampleMetadataBySlug,
  examplesMetadata,
  examplesNewestFirst,
  getExampleMetadata,
} from './examples-metadata';
import { adaptCanonicalSourceExport } from './examples-api/adapter-v1';
import { generateExampleArtifacts } from './examples-api/artifact-generator';
import { sourceSnapshotIdentity } from './examples-api/hashing';
import ExampleDetailPage from '../app/[lang]/(detail)/examples/[slug]/page';

function sorted(values: readonly string[]) {
  return [...values].sort();
}

const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exampleArtifactSet = generateExampleArtifacts(adaptCanonicalSourceExport(exampleSources, {
  repository: 'https://github.com/vgpu/vgpu',
  gitCommit: sourceSnapshotIdentity('example-foundation-test\n'),
}));

function hasLink(node: ReactNode, href: string, label: string): boolean {
  if (!isValidElement(node)) return false;
  const props = node.props as { children?: ReactNode; href?: unknown };
  if (props.href === href && props.children === label) return true;
  return Array.isArray(props.children)
    ? props.children.some((child) => hasLink(child, href, label))
    : hasLink(props.children, href, label);
}

function hasElementType(node: ReactNode, type: string): boolean {
  if (!isValidElement(node)) return false;
  if (node.type === type) return true;
  const props = node.props as { children?: ReactNode };
  return Array.isArray(props.children)
    ? props.children.some((child) => hasElementType(child, type))
    : hasElementType(props.children, type);
}

test('Three examples publish stable slugs with descriptive titles', () => {
  const summary = (slug: string) => {
    const metadata = getExampleMetadata(slug);
    return metadata && {
      slug: metadata.slug,
      title: metadata.title,
      guide: metadata.guide,
    };
  };

  expect({
    advanced: summary('three-tsl'),
    focused: summary('tsl-exports'),
    retiredBasicSlug: isExampleSlug('three-tsl-basic'),
  }).toEqual({
    advanced: {
      slug: 'three-tsl',
      title: 'Lava material',
      guide: '/docs/guides/threejs',
    },
    focused: {
      slug: 'tsl-exports',
      title: 'Three.js WGSL modules',
      guide: '/docs/guides/threejs',
    },
    retiredBasicSlug: false,
  });
});

test('the three tag includes both Three.js examples in catalog filtering', () => {
  const matches = examplesMetadata
    .filter((example) => example.tags.includes('three'))
    .map((example) => example.slug);

  expect(matches).toEqual(expect.arrayContaining(['three-tsl', 'tsl-exports']));
});

test('example detail keeps its actions and renders a guide CTA only when declared', async () => {
  const three = await ExampleDetailPage({
    params: Promise.resolve({ lang: 'en', slug: 'three-tsl' }),
  });
  const gradient = await ExampleDetailPage({
    params: Promise.resolve({ lang: 'en', slug: 'gradient' }),
  });

  expect(hasLink(three, '/docs/guides/threejs', 'Read guide')).toBe(true);
  expect(hasLink(gradient, '/docs/guides/threejs', 'Read guide')).toBe(false);
  // Fullscreen now belongs to the preview, not the gallery action group.
  expect(hasLink(three, '/preview/three-tsl', 'Open fullscreen')).toBe(false);
  expect(hasElementType(three, 'example-actions')).toBe(true);
  expect(hasElementType(gradient, 'example-actions')).toBe(true);
});

test('a live registry scene opens in the catalogue detail page without offering a gallery download', async () => {
  const scene = await ExampleDetailPage({
    params: Promise.resolve({ lang: 'en', slug: 'curl-smoke' }),
  });
  // The detail page shows the live preview (with its fullscreen link) beside the guide.
  expect(hasElementType(scene, 'catalogue-detail')).toBe(true);
  expect(isValidElement(scene) && (scene.props as { item?: { slug?: string } }).item?.slug).toBe('curl-smoke');
  expect(hasElementType(scene, 'example-actions')).toBe(false);
});

test('example detail keeps the current language in its guide CTA', async () => {
  const three = await ExampleDetailPage({
    params: Promise.resolve({ lang: 'cn', slug: 'three-tsl' }),
  });

  expect(hasLink(three, '/cn/docs/guides/threejs', 'Read guide')).toBe(true);
});

test('Three guide metadata stays internal to the docs site', () => {
  expect(exampleMetadataBySlug['three-tsl'].guide).toBe('/docs/guides/threejs');
  expect(exampleSources['three-tsl']).not.toHaveProperty('guide');

  const graph = adaptCanonicalSourceExport(
    { 'three-tsl': exampleSources['three-tsl'] },
    { repository: 'https://github.com/vgpu/vgpu', gitCommit: 'site-only-guide-test' },
  );
  const manifest = generateExampleArtifacts(graph).artifacts.find((artifact) =>
    artifact.key.endsWith('/examples/three-tsl/manifest.json')
  );
  expect(manifest).toBeDefined();
  expect(JSON.parse(new TextDecoder().decode(manifest!.bytes))).not.toHaveProperty('guide');
});

test('canonical, metadata, generated source, and component registries cover exactly the same slugs', () => {
  const canonical = sorted(exampleSlugs);
  expect(sorted(Object.keys(exampleMetadataBySlug))).toEqual(canonical);
  expect(sorted(Object.keys(exampleSources))).toEqual(canonical);
  expect(sorted(Object.keys(exampleComponentLoaders))).toEqual(canonical);
});

test('the gallery lists every example once, the most recently added first', () => {
  expect(sorted(examplesNewestFirst.map((example) => example.slug))).toEqual(sorted(exampleSlugs));
  for (const date of Object.values(exampleAddedOn)) {
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
  }

  const dates = examplesNewestFirst.map((example) => exampleAddedOn[example.slug]);
  expect(dates).toEqual([...dates].sort().reverse());
  expect(examplesNewestFirst[0]?.slug).toBe('chrome-logo');
  expect(examplesNewestFirst.at(-1)?.slug).toBe('gradient');

  // Added on the same day: the later entry of the canonical tuple leads.
  expect(
    newestFirst([{ slug: 'kinetic-sculpture' }, { slug: 'mechanical-garden' }, { slug: 'marble-machine' }]),
  ).toEqual([{ slug: 'mechanical-garden' }, { slug: 'marble-machine' }, { slug: 'kinetic-sculpture' }]);
});

test('React component loaders resolve the migrated example modules', async () => {
  for (const [slug, load] of Object.entries(exampleComponentLoaders)) {
    const module = await load();
    expect(module.Example, `${slug} loader has no Example export`).toBeTypeOf('function');
  }
});

test('generated metadata and files preserve the canonical and explicit order', () => {
  expect(Object.keys(exampleSources)).toEqual([...exampleSlugs]);
  for (const slug of exampleSlugs) {
    const generated = exampleSources[slug];
    const metadata = exampleMetadataBySlug[slug];
    expect(generated.slug).toBe(slug);
    expect(generated.title).toBe(metadata.title);
    expect(generated.description).toBe(metadata.description);
    expect(generated.tags).toEqual(metadata.tags);
    expect(generated.capabilities).toEqual(metadata.capabilities);
    expect(generated.files.map((file) => file.path)).toEqual(metadata.files);
    for (const file of generated.files) {
      expect(file.content.endsWith('\n')).toBe(true);
      expect(file.content).not.toContain('\r');
    }
  }
});

test('all thumbnail entries satisfy the internal contract and stay out of public source', async () => {
  expect(exampleSlugs).toHaveLength(41);

  for (const slug of exampleSlugs) {
    const directory = path.join(docsDir, 'registry', 'examples', slug);
    const [entrySource, rendererSource] = await Promise.all([
      readFile(path.join(directory, 'render-thumbnail.ts'), 'utf8'),
      readFile(path.join(directory, 'renderer.ts'), 'utf8'),
    ]);
    const sourceFile = ts.createSourceFile(
      `${slug}/render-thumbnail.ts`,
      entrySource,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    );
    const declaration = sourceFile.statements.find(
      (statement): statement is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === 'renderThumbnail'
    );
    const modifierKinds = declaration?.modifiers?.map(({ kind }) => kind) ?? [];
    expect(declaration, `${slug} has no named renderThumbnail function`).toBeDefined();
    expect(modifierKinds, `${slug} renderThumbnail is not exported`).toContain(
      ts.SyntaxKind.ExportKeyword
    );
    expect(modifierKinds, `${slug} renderThumbnail is not async`).toContain(
      ts.SyntaxKind.AsyncKeyword
    );
    expect(rendererSource, `${slug}/renderer.ts retains renderThumbnail`).not.toMatch(
      /\brenderThumbnail\b/
    );
    expect(exampleMetadataBySlug[slug].files).not.toContain('render-thumbnail.ts');
    expect(exampleSources[slug].files.map(({ path: file }) => file)).not.toContain(
      'render-thumbnail.ts'
    );
    const manifestArtifact = exampleArtifactSet.artifacts.find(({ key }) =>
      key.endsWith(`/examples/${slug}/manifest.json`)
    );
    expect(manifestArtifact, `${slug} has no generated API manifest`).toBeDefined();
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact!.bytes)) as {
      files: Array<{ path: string }>;
    };
    expect(manifest.files.map(({ path: file }) => file)).not.toContain(
      'render-thumbnail.ts'
    );
  }
});

interface MockStats {
  initialized: number;
  disposed: number;
  frames: number;
  listeners: number;
  observers: number;
  resizeCalls: RenderSize[];
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function createMockRenderer(init: Promise<void>, stats: MockStats): ExampleRenderer {
  let disposed = false;
  let raf = 0;
  let resizeRaf = 0;
  let pendingSize: RenderSize | undefined;

  const ready = (async () => {
    await init;
    if (disposed) return;
    stats.initialized++;
    stats.listeners++;
    stats.observers++;
    raf = requestAnimationFrame(() => { if (!disposed) stats.frames++; });
  })();

  return {
    ready,
    invalidate() {},
    resize(size) {
      if (disposed || size.width <= 0 || size.height <= 0) return;
      pendingSize = size;
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!disposed && pendingSize) stats.resizeCalls.push(pendingSize);
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      stats.listeners = 0;
      stats.observers = 0;
      stats.disposed++;
    },
  };
}

let callbacks = new Map<number, FrameRequestCallback>();
let nextFrame = 0;

function flushFrames() {
  const current = [...callbacks.values()];
  callbacks.clear();
  current.forEach((callback) => callback(16));
}

afterEach(() => vi.unstubAllGlobals());

test('StrictMode late init cancellation leaves only the remount alive and dispose is idempotent', async () => {
  callbacks = new Map();
  nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callbacks.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));

  const stats: MockStats = { initialized: 0, disposed: 0, frames: 0, listeners: 0, observers: 0, resizeCalls: [] };
  const firstInit = deferred();
  const first = createMockRenderer(firstInit.promise, stats);
  first.dispose();
  first.dispose();
  firstInit.resolve();
  await first.ready;

  const secondInit = deferred();
  const second = createMockRenderer(secondInit.promise, stats);
  secondInit.resolve();
  await second.ready;
  flushFrames();

  expect(stats).toMatchObject({ initialized: 1, disposed: 1, frames: 1, listeners: 1, observers: 1 });
  second.dispose();
  expect(stats).toMatchObject({ disposed: 2, listeners: 0, observers: 0 });
  expect(callbacks.size).toBe(0);
});

test('resize ignores zero size, coalesces bursts, and cancels pending work on dispose', async () => {
  callbacks = new Map();
  nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callbacks.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
  const stats: MockStats = { initialized: 0, disposed: 0, frames: 0, listeners: 0, observers: 0, resizeCalls: [] };
  const renderer = createMockRenderer(Promise.resolve(), stats);
  await renderer.ready;
  renderer.resize({ width: 0, height: 90, dpr: 1 });
  renderer.resize({ width: 100, height: 90, dpr: 1 });
  renderer.resize({ width: 200, height: 100, dpr: 2 });
  flushFrames();
  expect(stats.resizeCalls).toEqual([{ width: 200, height: 100, dpr: 2 }]);
  renderer.resize({ width: 300, height: 200, dpr: 2 });
  renderer.dispose();
  flushFrames();
  expect(stats.resizeCalls).toHaveLength(1);
});
